"""Run GBZ walk methods on one window (C4 first), including sample-name probes.

Walks and sample names are never invented. Sample IDs are recorded only
when a vg command printed them. Large GBZ files stay off this machine;
GitHub Actions may download into PANLOOM_HPRC.
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

import yaml

import gbz_walks
import gbz_walk_methods

ROOT = Path(__file__).resolve().parents[1]
WALKS = ROOT / "results" / "human" / "walks"
MAX_OUTPUT_BYTES = 20 * 1024 * 1024
METHODS_NAME = "{window}.methods.json"
PROBE_TIMEOUT_SEC = 720
HELP_FLAGS = {
    "paths": ["--list", "--list-names", "--metadata", "--haplotype-paths", "--extract-gam", "--extract-gaf", "--paths-by", "-L", "-M", "-H", "-X", "-A", "-Q"],
    "gbwt": ["--list-names", "--path-names", "--samples", "--contigs", "--list", "-L", "-T", "-S", "-C", "-Z", "-x", "-M"],
    "chunk": ["--gbwt-name", "--trace", "-T", "-G", "-e", "-x"],
    "find": ["--paths-by", "--node", "--path", "--list-paths", "--paths-named", "-n", "-p", "-I", "-Q", "-P"],
}


def methods_path(window_id: str) -> Path:
    WALKS.mkdir(parents=True, exist_ok=True)
    return WALKS / METHODS_NAME.format(window=window_id)


def load_region(window_id: str) -> dict:
    regions = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
    for region in regions:
        if region["id"] == window_id:
            return region
    raise SystemExit(f"unknown window {window_id}")


def empty_method(method_id: str, reason: str) -> dict:
    return {
        "id": method_id,
        "status": "not_obtained",
        "error": reason,
        "thread_count": None,
        "sample_names": [],
        "note": next((item["note"] for item in gbz_walk_methods.METHODS if item["id"] == method_id), ""),
    }


def flag_in_help(help_text: str, flag: str) -> bool:
    if flag.startswith("--"):
        return bool(re.search(rf"{re.escape(flag)}(?![A-Za-z0-9-])", help_text))
    return bool(re.search(rf"(?:^|[\s,]){re.escape(flag)}(?![A-Za-z0-9-])", help_text, re.M))


def present_flags(help_text: str, wanted: list[str]) -> list[str]:
    return [flag for flag in wanted if flag_in_help(help_text, flag)]


def vg_help(container: str | None, subcommand: str) -> str:
    result = gbz_walks.docker_run(["vg", subcommand, "--help"], container=container, timeout=60)
    return ((result.get("stdout") or "") + "\n" + (result.get("stderr") or "")).strip()


def chrom_token(chrom: str) -> str:
    text = str(chrom)
    return text if text.startswith("chr") else f"chr{text}"


def line_hits_chrom(line: str, chrom: str) -> bool:
    return chrom_token(chrom) in line


def parse_thread_samples(text: str, chrom: str | None = None, require_chrom: bool = True) -> dict:
    """Build thread -> sample from vg name lists or metadata TSV. Never invent."""
    mapping: list[dict] = []
    seen: set[str] = set()
    header: list[str] | None = None
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            header = stripped.lstrip("#").split("\t")
            continue
        if chrom and require_chrom and not line_hits_chrom(stripped, chrom):
            continue
        parts = stripped.split("\t")
        thread = parts[0].strip()
        if not thread:
            continue
        sample = None
        if header and "SAMPLE" in header:
            idx = header.index("SAMPLE")
            if len(parts) > idx:
                raw = parts[idx].strip()
                if raw and raw not in {"NO_SAMPLE_NAME", ".", "*"} and not raw.startswith("thread_"):
                    sample = raw
        if not sample:
            parsed = gbz_walks.sample_id_from_path(thread)
            if parsed and "#" in thread:
                sample = parsed
        if sample in gbz_walks.REF_SAMPLES:
            sample = None
        if not sample:
            continue
        key = f"{thread}\t{sample}"
        if key in seen:
            continue
        seen.add(key)
        mapping.append({"thread": thread, "sample": sample})
    samples = sorted({row["sample"] for row in mapping})
    return {
        "n_mapped": len(mapping),
        "n_samples": len(samples),
        "preview": mapping[:24],
        "sample_names": samples[:24],
    }


def apply_mapping(method: dict, parsed: dict, source: str, window_scope: str) -> dict:
    method["sample_source"] = source
    method["window_scope"] = window_scope
    method["n_mapped"] = parsed.get("n_mapped") or 0
    method["n_samples"] = parsed.get("n_samples") or 0
    method["thread_sample_preview"] = parsed.get("preview") or []
    method["sample_names"] = list(parsed.get("sample_names") or [])
    if method["n_mapped"]:
        method["status"] = "obtained"
        method.pop("error", None)
    else:
        method["status"] = "not_obtained"
        method.setdefault("error", f"{source} printed no thread-to-sample names")
    return method


def probe_vg(container: str | None) -> dict:
    version = gbz_walks.docker_run(["vg", "version"], container=container, timeout=60)
    version_line = (version.get("stdout") or "").splitlines()[0] if version.get("stdout") else None
    payload = {
        "version": version_line,
        "version_code": version.get("code"),
        "flags": {},
        "help_text": {},
    }
    print(json.dumps({"event": "vg_version", "version": version_line, "code": version.get("code")}, indent=2), flush=True)
    for subcommand, wanted in HELP_FLAGS.items():
        text = vg_help(container, subcommand)
        flags = present_flags(text, wanted)
        payload["flags"][subcommand] = flags
        payload["help_text"][subcommand] = text
        print(json.dumps({"event": "vg_help", "subcommand": subcommand, "flags": flags}, indent=2), flush=True)
        print(text[:2500], flush=True)
    return payload


def oversized_outputs(*roots: Path) -> list[dict]:
    bad = []
    for root in roots:
        if not root.exists():
            continue
        paths = [root] if root.is_file() else [p for p in root.rglob("*") if p.is_file()]
        for path in paths:
            size = path.stat().st_size
            if size > MAX_OUTPUT_BYTES:
                bad.append({"path": str(path.relative_to(ROOT)).replace("\\", "/"), "bytes": size})
    return bad


def _chunk_work(region: dict, listed: list[str], container: str | None, with_t: bool) -> dict:
    chrom = str(region["chrom"])
    start = int(region["start"])
    end = int(region["end"])
    start0, end0 = gbz_walks.bed_interval(start, end)
    path_name = gbz_walks.pick_reference_path(chrom, listed)
    work = gbz_walks.RAW / "chunks" / f"{region['id']}_{'t' if with_t else 'paths'}"
    if work.exists():
        for old in work.iterdir():
            if old.is_file():
                old.unlink()
    work.mkdir(parents=True, exist_ok=True)
    bed = work / "region.bed"
    bed.write_text(f"{path_name}\t{start0}\t{end0}\n", encoding="utf-8")
    args = [
        "vg",
        "chunk",
        "-x",
        gbz_walks.GBZ_IN_CONTAINER,
        "-e",
        f"/data/chunks/{work.name}/region.bed",
        "-c",
        "0",
        "-t",
        "1",
        "-b",
        f"/data/chunks/{work.name}/win",
    ]
    if with_t:
        args.insert(args.index("-c"), "-T")
    result = gbz_walks.docker_run(args, container=container)
    return {"work": work, "result": result, "path_name": path_name}


def run_chunk_t(region: dict, listed: list[str], container: str | None) -> dict:
    method = empty_method("chunk_t", "")
    method.pop("error", None)
    packed = _chunk_work(region, listed, container, with_t=True)
    result = packed["result"]
    work = packed["work"]
    method["code"] = result["code"]
    if result["stderr"]:
        method["stderr"] = result["stderr"][-1000:]
    if result["code"] not in {0, None}:
        method["status"] = result["stderr"][-500:] if result["stderr"] else f"vg chunk -T exit {result['code']}"
        method["error"] = method["status"]
        return method
    rows = []
    for annot in sorted(work.glob("*.annotate.txt")):
        rows.extend(gbz_walks.annotate_rows(annot.read_text(encoding="utf-8", errors="replace")))
    names = [row["name"] for row in rows]
    frequencies = {row["name"]: row["frequency"] for row in rows if row["frequency"] is not None}
    summary = gbz_walks.summarize_paths(names, frequencies)
    samples = gbz_walks.sample_map_from_paths(names)
    method["thread_count"] = summary["thread_count"]
    method["path_count"] = len(names)
    method["haplotype_sum"] = summary["haplotype_sum"]
    if samples.get("status") == "compared" and samples.get("preview"):
        method["sample_names"] = list(samples["preview"])
    else:
        method["sample_names"] = []
    method["status"] = "obtained" if summary["thread_count"] or names else "not_obtained"
    if method["status"] == "not_obtained":
        method["error"] = result["stderr"][-500:] if result["stderr"] else "vg chunk -T wrote no haplotype names"
    return method


def run_chunk_paths(region: dict, listed: list[str], container: str | None) -> dict:
    method = empty_method("chunk_paths", "")
    method.pop("error", None)
    packed = _chunk_work(region, listed, container, with_t=False)
    result = packed["result"]
    work = packed["work"]
    method["code"] = result["code"]
    if result["stderr"]:
        method["stderr"] = result["stderr"][-1000:]
    if result["code"] not in {0, None}:
        method["status"] = result["stderr"][-500:] if result["stderr"] else f"vg chunk exit {result['code']}"
        method["error"] = method["status"]
        return method
    vg_files = sorted(work.glob("*.vg"))
    if not vg_files:
        annotate = []
        for annot in sorted(work.glob("*.annotate.txt")):
            annotate.extend(gbz_walks.annotate_rows(annot.read_text(encoding="utf-8", errors="replace")))
        names = [row["name"] for row in annotate]
        summary = gbz_walks.summarize_paths(names)
        method["thread_count"] = summary["thread_count"]
        method["path_count"] = len(names)
        method["sample_names"] = []
        method["status"] = "not_obtained"
        method["error"] = "vg chunk without -T wrote no .vg for vg paths -M"
        return method
    meta = gbz_walks.docker_run(
        ["vg", "paths", "--metadata", "-x", f"/data/chunks/{work.name}/{vg_files[0].name}"],
        container=container,
    )
    parsed = gbz_walks.parse_path_metadata(meta["stdout"])
    method["metadata_code"] = meta["code"]
    method["thread_count"] = None
    names = []
    samples = []
    if parsed.get("status") == "compared" and parsed.get("preview"):
        samples = list(parsed["preview"])
    method["sample_names"] = samples
    if samples:
        method["status"] = "obtained"
        method["n_samples"] = parsed.get("n")
        method["sample_source"] = parsed.get("source")
    else:
        method["status"] = "not_obtained"
        method["error"] = meta["stderr"][-500:] if meta.get("stderr") else "vg paths --metadata SAMPLE column empty"
    if names:
        method["path_count"] = len(names)
    return method


def run_gbwt_samples(container: str | None) -> dict:
    method = empty_method("gbwt_samples", "")
    method.pop("error", None)
    mapping = gbz_walks.probe_gbz_samples(container)
    method["code"] = mapping.get("code")
    if mapping.get("stderr"):
        method["stderr"] = mapping["stderr"]
    if mapping.get("status") == "compared" and mapping.get("preview"):
        method["status"] = "obtained"
        method["sample_names"] = list(mapping["preview"])
        method["n_samples"] = mapping.get("n")
        method["sample_source"] = mapping.get("source")
        method["thread_count"] = None
    else:
        method["status"] = "not_obtained"
        method["sample_names"] = []
        method["thread_count"] = None
        method["error"] = mapping.get("reason") or mapping.get("stderr") or "vg gbwt listed no sample names"
    return method


def run_paths_list_metadata(region: dict, listed: list[str], container: str | None, help_paths: str) -> dict:
    method = empty_method("paths_list_metadata", "")
    method.pop("error", None)
    if not (flag_in_help(help_paths, "--metadata") or flag_in_help(help_paths, "-M")):
        method["error"] = "vg paths --help has no --metadata/-M"
        return method
    args = ["vg", "paths", "-x", gbz_walks.GBZ_IN_CONTAINER, "--metadata"]
    if flag_in_help(help_paths, "--haplotype-paths") or flag_in_help(help_paths, "-H"):
        args.append("--haplotype-paths")
    method["command"] = " ".join(args)
    if flag_in_help(help_paths, "--list") and flag_in_help(help_paths, "--metadata"):
        method["note_list"] = "vg paths --help treats --list and --metadata as separate output formats; ran --metadata only"
    result = gbz_walks.docker_run(args, container=container, timeout=PROBE_TIMEOUT_SEC)
    method["code"] = result["code"]
    if result["stderr"]:
        method["stderr"] = result["stderr"][-1000:]
    if result["code"] not in {0, None}:
        method["error"] = result["stderr"][-500:] if result["stderr"] else f"vg paths --metadata exit {result['code']}"
        return method
    parsed = parse_thread_samples(result["stdout"], str(region["chrom"]))
    return apply_mapping(method, parsed, "vg paths --metadata --haplotype-paths", "contig")


def run_gbwt_path_names(region: dict, container: str | None, help_gbwt: str) -> dict:
    method = empty_method("gbwt_path_names", "")
    method.pop("error", None)
    if flag_in_help(help_gbwt, "--path-names") or flag_in_help(help_gbwt, "-T"):
        args = ["vg", "gbwt", "-T", "-Z", gbz_walks.GBZ_IN_CONTAINER]
        source = "vg gbwt -T -Z"
    elif flag_in_help(help_gbwt, "--list-names") or flag_in_help(help_gbwt, "-L"):
        args = ["vg", "gbwt", "-L", "-Z", gbz_walks.GBZ_IN_CONTAINER]
        source = "vg gbwt -L -Z"
        method["error"] = "vg gbwt --help --list-names lists contig/sample names with -C or -S, not window threads"
    else:
        method["error"] = "vg gbwt --help has neither --path-names/-T nor --list-names/-L"
        return method
    method["command"] = " ".join(args)
    result = gbz_walks.docker_run(args, container=container, timeout=PROBE_TIMEOUT_SEC)
    method["code"] = result["code"]
    if result["stderr"]:
        method["stderr"] = result["stderr"][-1000:]
    if result["code"] not in {0, None}:
        method["error"] = result["stderr"][-500:] if result["stderr"] else f"{source} exit {result['code']}"
        return method
    parsed = parse_thread_samples(result["stdout"], str(region["chrom"]))
    if source.startswith("vg gbwt -L") and not parsed["n_mapped"]:
        method["error"] = "vg gbwt -L listed no haplotype path names for this window"
        return apply_mapping(method, parsed, source, "contig")
    return apply_mapping(method, parsed, source, "contig")


def run_chunk_gbwt_name(region: dict, listed: list[str], container: str | None, help_chunk: str, help_paths: str) -> dict:
    method = empty_method("chunk_gbwt_name", "")
    method.pop("error", None)
    if flag_in_help(help_chunk, "--gbwt-name"):
        method["gbwt_name_role"] = "vg chunk --help: --gbwt-name FILE is an input GBWT for -T, not an output of path names"
    work = gbz_walks.RAW / "chunks" / f"{region['id']}_paths"
    vg_files = sorted(work.glob("*.vg")) if work.exists() else []
    if not vg_files:
        packed = _chunk_work(region, listed, container, with_t=False)
        method["chunk_code"] = packed["result"]["code"]
        if packed["result"]["stderr"]:
            method["stderr"] = packed["result"]["stderr"][-1000:]
        work = packed["work"]
        vg_files = sorted(work.glob("*.vg"))
    if not vg_files:
        method["error"] = "vg chunk without -T wrote no .vg to read haplotype path names"
        return method
    args = ["vg", "paths", "--metadata", "-x", f"/data/chunks/{work.name}/{vg_files[0].name}"]
    if flag_in_help(help_paths, "--haplotype-paths") or flag_in_help(help_paths, "-H"):
        args.append("--haplotype-paths")
    method["command"] = " ".join(args)
    result = gbz_walks.docker_run(args, container=container, timeout=PROBE_TIMEOUT_SEC)
    method["code"] = result["code"]
    if result["stderr"]:
        method["stderr"] = result["stderr"][-1000:]
    if result["code"] not in {0, None}:
        method["error"] = result["stderr"][-500:] if result["stderr"] else f"vg paths on chunk .vg exit {result['code']}"
        return method
    parsed = parse_thread_samples(result["stdout"], str(region["chrom"]), require_chrom=False)
    return apply_mapping(method, parsed, "vg chunk without -T; vg paths --metadata --haplotype-paths", "window")


def _first_gfa_node(work: Path, vg_name: str, container: str | None) -> str | None:
    gfa = work / "node_probe.gfa"
    convert = gbz_walks.docker_run(
        ["sh", "-c", f"vg convert -f /data/chunks/{work.name}/{vg_name} > /data/chunks/{work.name}/{gfa.name}"],
        container=container,
        timeout=PROBE_TIMEOUT_SEC,
    )
    if convert["code"] not in {0, None} or not gfa.is_file():
        return None
    for line in gfa.read_text(encoding="utf-8", errors="replace").splitlines():
        if line.startswith("S\t"):
            parts = line.split("\t")
            if len(parts) >= 2 and parts[1]:
                return parts[1]
    return None


def run_find_paths_by(region: dict, listed: list[str], container: str | None, help_find: str, help_paths: str) -> dict:
    method = empty_method("find_paths_by", "")
    method.pop("error", None)
    if flag_in_help(help_find, "--paths-by"):
        method["find_paths_by"] = "present in vg find --help"
    else:
        method["find_paths_by"] = "vg find --help has no --paths-by; using -p subgraph then vg paths"
    chrom = str(region["chrom"])
    start0, end0 = gbz_walks.bed_interval(int(region["start"]), int(region["end"]))
    path_name = gbz_walks.pick_reference_path(chrom, listed)
    work = gbz_walks.RAW / "chunks" / f"{region['id']}_find"
    if work.exists():
        for old in work.iterdir():
            if old.is_file():
                old.unlink()
    work.mkdir(parents=True, exist_ok=True)
    target = f"{path_name}:{start0}-{end0}"
    find_args = ["vg", "find", "-x", gbz_walks.GBZ_IN_CONTAINER, "-p", target]
    method["find_command"] = " ".join(find_args)
    find = gbz_walks.docker_run(
        ["sh", "-c", f"vg find -x {gbz_walks.GBZ_IN_CONTAINER} -p '{target}' > /data/chunks/{work.name}/win.vg"],
        container=container,
        timeout=PROBE_TIMEOUT_SEC,
    )
    method["find_code"] = find["code"]
    if find["stderr"]:
        method["stderr"] = find["stderr"][-1000:]
    vg_path = work / "win.vg"
    texts: list[tuple[str, str]] = []
    if vg_path.is_file() and vg_path.stat().st_size > 0:
        meta_args = ["vg", "paths", "--metadata", "-x", f"/data/chunks/{work.name}/win.vg"]
        if flag_in_help(help_paths, "--haplotype-paths") or flag_in_help(help_paths, "-H"):
            meta_args.append("--haplotype-paths")
        meta = gbz_walks.docker_run(meta_args, container=container, timeout=PROBE_TIMEOUT_SEC)
        method["metadata_code"] = meta["code"]
        texts.append(("vg find -p; vg paths --metadata --haplotype-paths", meta["stdout"]))
        if not parse_thread_samples(meta["stdout"], chrom, require_chrom=False)["n_mapped"] and (
            flag_in_help(help_paths, "--extract-gaf") or flag_in_help(help_paths, "-A")
        ):
            gaf_args = ["vg", "paths", "--extract-gaf", "-x", f"/data/chunks/{work.name}/win.vg"]
            if flag_in_help(help_paths, "--haplotype-paths") or flag_in_help(help_paths, "-H"):
                gaf_args.append("--haplotype-paths")
            gaf = gbz_walks.docker_run(gaf_args, container=container, timeout=PROBE_TIMEOUT_SEC)
            method["gaf_code"] = gaf["code"]
            names = "\n".join(line.split("\t", 1)[0] for line in (gaf["stdout"] or "").splitlines() if line.strip() and not line.startswith("#"))
            texts.append(("vg paths --extract-gaf --haplotype-paths", names))
        node = _first_gfa_node(work, "win.vg", container)
        if node and (flag_in_help(help_find, "--node") or flag_in_help(help_find, "-n")):
            method["node"] = node
            node_args = ["vg", "find", "-x", gbz_walks.GBZ_IN_CONTAINER, "-n", node]
            node_find = gbz_walks.docker_run(
                ["sh", "-c", f"vg find -x {gbz_walks.GBZ_IN_CONTAINER} -n {node} > /data/chunks/{work.name}/node.vg"],
                container=container,
                timeout=PROBE_TIMEOUT_SEC,
            )
            method["node_find_code"] = node_find["code"]
            node_vg = work / "node.vg"
            if node_vg.is_file() and node_vg.stat().st_size > 0:
                node_meta = gbz_walks.docker_run(
                    ["vg", "paths", "--metadata", "-x", f"/data/chunks/{work.name}/node.vg"],
                    container=container,
                    timeout=PROBE_TIMEOUT_SEC,
                )
                texts.append((f"vg find -n {node}; vg paths --metadata", node_meta["stdout"]))
    if not texts:
        method["error"] = find["stderr"][-500:] if find.get("stderr") else "vg find -p wrote no window subgraph"
        return method
    parsed = {"n_mapped": 0, "n_samples": 0, "preview": [], "sample_names": []}
    source = texts[0][0]
    for label, text in texts:
        candidate = parse_thread_samples(text, chrom, require_chrom=False)
        if candidate["n_mapped"] > parsed["n_mapped"]:
            parsed = candidate
            source = label
    if not parsed["n_mapped"]:
        method["error"] = "vg find window subgraph had no haplotype SAMPLE names; vg find has no --paths-by"
    return apply_mapping(method, parsed, source, "window")


def extract_window_methods(window_id: str) -> dict:
    region = load_region(window_id)
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/gbz_walk_extract.py",
        "window": window_id,
        "chrom": region["chrom"],
        "start": region["start"],
        "end": region["end"],
        "panloom_hprc": str(gbz_walks.RAW),
        "methods": {},
        "note": (
            "Sample names are recorded only when a vg command printed them. "
            "thread_i is not a sample. PANLOOM_HPRC is an env path, not a Secret."
        ),
    }
    if not gbz_walks.GBZ.is_file():
        reason = "GBZ is not on disk. Download is allowed in GitHub Actions into PANLOOM_HPRC."
        payload["gbz_bytes"] = None
        payload["status"] = "not_obtained"
        payload["reason"] = reason
        for method_id in gbz_walk_methods.method_ids():
            payload["methods"][method_id] = empty_method(method_id, reason)
        dest = methods_path(window_id)
        dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        return payload
    payload["gbz_bytes"] = gbz_walks.GBZ.stat().st_size
    container = gbz_walks.start_vg_container()
    try:
        probe = probe_vg(container)
        payload["vg"] = {"version": probe.get("version"), "flags": probe.get("flags")}
        listed = gbz_walks.list_reference_paths(container)
        help_paths = probe.get("help_text", {}).get("paths") or ""
        help_gbwt = probe.get("help_text", {}).get("gbwt") or ""
        help_chunk = probe.get("help_text", {}).get("chunk") or ""
        help_find = probe.get("help_text", {}).get("find") or ""
        payload["methods"]["chunk_t"] = run_chunk_t(region, listed, container)
        payload["methods"]["chunk_paths"] = run_chunk_paths(region, listed, container)
        payload["methods"]["gbwt_samples"] = run_gbwt_samples(container)
        payload["methods"]["paths_list_metadata"] = run_paths_list_metadata(region, listed, container, help_paths)
        payload["methods"]["gbwt_path_names"] = run_gbwt_path_names(region, container, help_gbwt)
        payload["methods"]["chunk_gbwt_name"] = run_chunk_gbwt_name(region, listed, container, help_chunk, help_paths)
        payload["methods"]["find_paths_by"] = run_find_paths_by(region, listed, container, help_find, help_paths)
        obtained = any(row.get("status") == "obtained" for row in payload["methods"].values())
        payload["status"] = "obtained" if obtained else "not_obtained"
    except Exception as exc:
        payload["status"] = "error"
        payload["reason"] = str(exc)
        for method_id in gbz_walk_methods.method_ids():
            payload["methods"].setdefault(method_id, empty_method(method_id, str(exc)))
    finally:
        gbz_walks.stop_vg_container(container)
    dest = methods_path(window_id)
    dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def guard_output_size() -> list[dict]:
    bad = oversized_outputs(WALKS, ROOT / "results" / "human" / "gbz_walks.json", ROOT / "results" / "human" / "gbz_samples.json")
    if bad:
        raise SystemExit(json.dumps({"event": "size_guard", "limit_bytes": MAX_OUTPUT_BYTES, "oversized": bad}))
    return bad


def main() -> None:
    window = os.environ.get("PANLOOM_WALK_WINDOW") or "c4"
    if window == "all":
        payload = extract_window_methods("c4")
        print(json.dumps({"event": "c4_methods", "status": payload.get("status"), "methods": {k: v.get("status") for k, v in payload.get("methods", {}).items()}}, indent=2), flush=True)
        gbz_walks.main()
    else:
        payload = extract_window_methods(window)
        print(
            json.dumps(
                {
                    "window": window,
                    "status": payload.get("status"),
                    "methods": {key: {"status": row.get("status"), "thread_count": row.get("thread_count"), "n_samples": len(row.get("sample_names") or [])} for key, row in (payload.get("methods") or {}).items()},
                },
                indent=2,
            ),
            flush=True,
        )
    guard_output_size()


if __name__ == "__main__":
    main()
