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
PUBLIC_REGIONS = ROOT / "web" / "public" / "regions"
MAX_OUTPUT_BYTES = 20 * 1024 * 1024
WEB_SLICE_MAX_BYTES = 4 * 1024 * 1024
PREVIEW_BP = 48
METHODS_NAME = "{window}.methods.json"
GRAPH_NAME = "{window}.graph.json"
PROBE_TIMEOUT_SEC = 720
HELP_FLAGS = {
    "paths": ["--list", "--list-names", "--metadata", "--haplotype-paths", "--extract-gam", "--extract-gaf", "--paths-by", "-L", "-M", "-H", "-X", "-A", "-Q"],
    "gbwt": ["--list-names", "--path-names", "--samples", "--contigs", "--list", "-L", "-T", "-S", "-C", "-Z", "-x", "-M"],
    "chunk": ["--gbwt-name", "--trace", "-T", "-G", "-e", "-x"],
    "find": ["--paths-by", "--node", "--path", "--list-paths", "--paths-named", "-n", "-p", "-I", "-Q", "-P"],
}
CONVERT_COMMANDS = (
    "vg convert -f {vg} > {gfa}",
    "vg convert --gfa-out {vg} > {gfa}",
    "vg view -g {vg} > {gfa}",
)
GRAPH_NOTE = (
    "Node walks come from vg GFA P or W lines on the window subgraph. "
    "thread_i names stay thread_i. Sample is copied only from vg paths --metadata SAMPLE. "
    "Empty SAMPLE stays unnamed. Sequences are preview-only, never full."
)


def methods_path(window_id: str) -> Path:
    WALKS.mkdir(parents=True, exist_ok=True)
    return WALKS / METHODS_NAME.format(window=window_id)


def load_region(window_id: str) -> dict:
    regions = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
    for region in regions:
        if region["id"] == window_id:
            return region
    raise SystemExit(f"unknown window {window_id}")


def graph_path(window_id: str) -> Path:
    WALKS.mkdir(parents=True, exist_ok=True)
    return WALKS / GRAPH_NAME.format(window=window_id)


def compact_json(payload: dict) -> str:
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=True) + "\n"


def parse_gfa_tags(fields: list[str]) -> dict[str, str]:
    tags: dict[str, str] = {}
    for item in fields:
        parts = item.split(":", 2)
        if len(parts) == 3 and parts[0]:
            tags[parts[0]] = parts[2]
    return tags


def oriented_node_ids(walk: str) -> list[str]:
    """Parse a GFA P-line or W-line walk into node ids. Drop +/- and ><. Do not invent ids."""
    if not walk or walk == "*":
        return []
    nodes: list[str] = []
    if ">" in walk or "<" in walk:
        token: list[str] = []
        for char in walk:
            if char in "><":
                if token:
                    node = "".join(token)
                    if node and node != "*":
                        nodes.append(node)
                    token = []
                continue
            token.append(char)
        if token:
            node = "".join(token)
            if node and node != "*":
                nodes.append(node)
        return nodes
    for token_text in walk.replace(",", " ").split():
        node = token_text[:-1] if token_text.endswith("+") or token_text.endswith("-") else token_text
        if node and node != "*":
            nodes.append(node)
    return nodes


def metadata_name_to_sample(text: str) -> dict[str, str]:
    """Map path NAME to SAMPLE from vg paths --metadata. Empty SAMPLE is omitted."""
    mapping: dict[str, str] = {}
    header: list[str] | None = None
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            header = stripped.lstrip("#").split("\t")
            continue
        if not header or "SAMPLE" not in header:
            continue
        parts = stripped.split("\t")
        name = parts[0].strip()
        idx = header.index("SAMPLE")
        sample = parts[idx].strip() if len(parts) > idx else ""
        if not name or not sample:
            continue
        if sample in {"NO_SAMPLE_NAME", ".", "*"} or sample.startswith("thread_") or sample in gbz_walks.REF_SAMPLES:
            continue
        mapping[name] = sample
    return mapping


def sample_map_from_methods(payload: dict) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for row in (payload.get("methods") or {}).values():
        if not isinstance(row, dict):
            continue
        for pair in row.get("thread_sample_preview") or []:
            thread = (pair or {}).get("thread")
            sample = (pair or {}).get("sample")
            if thread and sample:
                mapping[str(thread)] = str(sample)
    return mapping


def parse_window_gfa(text: str, sample_by_name: dict[str, str] | None = None) -> dict:
    """Parse S/L and P or W lines. Never invent walks or sample names."""
    samples = sample_by_name or {}
    nodes: list[dict] = []
    seen_nodes: set[str] = set()
    edges: list[dict] = []
    seen_edges: set[tuple[str, str]] = set()
    paths: list[dict] = []
    saw_path_line = False
    for line in text.splitlines():
        if not line or line[0] in "#H":
            continue
        if line.startswith("S\t"):
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3 or not parts[1] or parts[1] in seen_nodes:
                continue
            node_id = parts[1]
            sequence = parts[2]
            tags = parse_gfa_tags(parts[3:])
            length = None
            if sequence and sequence != "*":
                length = len(sequence)
            elif tags.get("LN", "").isdigit():
                length = int(tags["LN"])
            else:
                length = 0
            node: dict = {"id": node_id, "length": length}
            so = tags.get("SO")
            if so is not None and so != "" and so.lstrip("-").isdigit():
                node["so"] = int(so)
            if sequence and sequence != "*":
                node["preview"] = sequence[:PREVIEW_BP]
            nodes.append(node)
            seen_nodes.add(node_id)
            continue
        if line.startswith("L\t"):
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 5 or not parts[1] or not parts[3]:
                continue
            key = (parts[1], parts[3])
            if key in seen_edges:
                continue
            seen_edges.add(key)
            edges.append({"from": parts[1], "to": parts[3]})
            continue
        if line.startswith("P\t"):
            saw_path_line = True
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3 or not parts[1]:
                continue
            walk_nodes = oriented_node_ids(parts[2])
            if not walk_nodes:
                continue
            path: dict = {"name": parts[1], "nodes": walk_nodes}
            sample = samples.get(parts[1])
            if sample:
                path["sample"] = sample
            paths.append(path)
            continue
        if line.startswith("W\t"):
            saw_path_line = True
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 7:
                continue
            walk_nodes = oriented_node_ids(parts[6])
            if not walk_nodes:
                continue
            name = "#".join(part for part in parts[1:4] if part)
            if parts[4] not in {"", "*"} or parts[5] not in {"", "*"}:
                name = f"{name}:{parts[4]}-{parts[5]}"
            if not name:
                continue
            path = {"name": name, "nodes": walk_nodes}
            sample = samples.get(name) or samples.get(parts[1])
            if sample:
                path["sample"] = sample
            paths.append(path)
    named_sample_paths = sum(1 for path in paths if path.get("sample"))
    path_status = "obtained" if paths else "not_obtained"
    status = "obtained" if nodes or edges else "not_obtained"
    payload = {
        "nodes": nodes,
        "edges": edges,
        "paths": paths,
        "node_count": len(nodes),
        "edge_count": len(edges),
        "path_count": len(paths),
        "named_sample_paths": named_sample_paths,
        "path_status": path_status,
        "status": status,
    }
    if saw_path_line and not paths:
        payload["path_error"] = "GFA P/W lines had no node walks"
    elif not saw_path_line:
        payload["path_error"] = "GFA had no P or W lines"
    return payload


def drop_node_previews(payload: dict) -> bool:
    changed = False
    for node in payload.get("nodes") or []:
        if isinstance(node, dict) and "preview" in node:
            node.pop("preview")
            changed = True
    return changed


def encoded_graph_bytes(payload: dict) -> int:
    return len(compact_json(payload).encode("utf-8"))


def _path_nodes_as_ints(path: dict) -> bool:
    nodes = path.get("nodes")
    if not isinstance(nodes, list) or not nodes:
        return False
    ints: list[int] = []
    for node in nodes:
        text = str(node)
        if not text.lstrip("-").isdigit():
            return False
        ints.append(int(text))
    path["nodes"] = ints
    return True


def shrink_graph_payload(payload: dict, limit: int = MAX_OUTPUT_BYTES) -> dict:
    """Keep walks if they fit. Drop sequences first, then walk lists. Never invent walks."""
    if encoded_graph_bytes(payload) <= limit:
        return payload
    if drop_node_previews(payload):
        payload["sequences"] = "dropped_over_size"
        if encoded_graph_bytes(payload) <= limit:
            return payload
    compacted = False
    for path in payload.get("paths") or []:
        if isinstance(path, dict) and _path_nodes_as_ints(path):
            compacted = True
    if compacted:
        payload["path_node_ids"] = "int"
        if encoded_graph_bytes(payload) <= limit:
            return payload
    slim = []
    had_walks = False
    for path in payload.get("paths") or []:
        if not isinstance(path, dict):
            continue
        if path.get("nodes"):
            had_walks = True
        row = {"name": path.get("name")}
        if path.get("sample"):
            row["sample"] = path["sample"]
        slim.append(row)
    payload["paths"] = slim
    if had_walks:
        payload["walks"] = "dropped_over_size"
        payload["walks_note"] = "Path node lists exceeded 20 MB after dropping sequences. Names kept. Walks were not invented."
    if encoded_graph_bytes(payload) <= limit:
        return payload
    payload["nodes"] = []
    payload["edges"] = []
    payload["graph_detail"] = "dropped_over_size"
    return payload


def graph_summary(payload: dict) -> dict:
    return {
        "status": payload.get("status"),
        "path_status": payload.get("path_status"),
        "node_count": payload.get("node_count") or 0,
        "edge_count": payload.get("edge_count") or 0,
        "path_count": payload.get("path_count") or 0,
        "named_sample_paths": payload.get("named_sample_paths") or 0,
        "slice": f"results/human/walks/{payload.get('window')}.graph.json" if payload.get("window") else None,
        "error": payload.get("error"),
    }


def empty_graph(region: dict, reason: str) -> dict:
    return {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/gbz_walk_extract.py",
        "window": region["id"],
        "chrom": region.get("chrom"),
        "start": region.get("start"),
        "end": region.get("end"),
        "status": "not_obtained",
        "path_status": "not_obtained",
        "nodes": [],
        "edges": [],
        "paths": [],
        "node_count": 0,
        "edge_count": 0,
        "path_count": 0,
        "named_sample_paths": 0,
        "error": reason,
        "note": GRAPH_NOTE,
    }


def attach_graph_slice(compact: dict, graph: dict, max_bytes: int = WEB_SLICE_MAX_BYTES) -> dict:
    """Copy a size-safe graph slice onto existing public GBZ metadata. Do not drop occupancy fields."""
    compact["node_count"] = graph.get("node_count") or 0
    compact["edge_count"] = graph.get("edge_count") or 0
    compact["named_sample_paths"] = graph.get("named_sample_paths") or 0
    compact["path_status"] = graph.get("path_status")
    compact["graph_status"] = graph.get("status")
    nodes = [dict(node) for node in (graph.get("nodes") or [])]
    edges = [dict(edge) for edge in (graph.get("edges") or [])]
    paths = [dict(path) for path in (graph.get("paths") or [])]
    candidate = dict(compact)
    candidate["nodes"] = nodes
    candidate["edges"] = edges
    candidate["paths"] = paths
    encoded = compact_json(candidate).encode("utf-8")
    if len(encoded) > max_bytes:
        drop_node_previews(candidate)
        encoded = compact_json(candidate).encode("utf-8")
    if len(encoded) <= max_bytes:
        compact["nodes"] = candidate["nodes"]
        compact["edges"] = candidate["edges"]
        compact["paths"] = candidate["paths"]
        compact.pop("graph_slice", None)
        return compact
    compact["graph_slice"] = "not_copied_over_size"
    compact.pop("nodes", None)
    compact.pop("edges", None)
    compact.pop("paths", None)
    return compact


def publish_graph_slice(graph: dict) -> None:
    window_id = graph.get("window")
    if not window_id:
        return
    PUBLIC_REGIONS.mkdir(parents=True, exist_ok=True)
    dest = PUBLIC_REGIONS / f"{window_id}.gbz.json"
    compact = json.loads(dest.read_text(encoding="utf-8")) if dest.is_file() and dest.stat().st_size > 0 else {"region_id": window_id}
    attach_graph_slice(compact, graph)
    if compact.get("nodes") is not None:
        dest.write_text(compact_json(compact), encoding="utf-8")
    else:
        dest.write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")


def write_packed_walks(payload: dict) -> dict | None:
    """Pack browser walks while path node lists still exist. Never invents walks.

    graph.json may later drop those lists under the 20 MB cap. Re-packing from
    the shrunk file would zero occupancy; this write must happen first.
    """
    window = str(payload.get("window") or "")
    if not window:
        return None
    if not payload.get("nodes") and not payload.get("paths"):
        return None
    import pack_walks

    packed, deferred = pack_walks.pack_graph(payload)
    PUBLIC_REGIONS.mkdir(parents=True, exist_ok=True)
    dest = PUBLIC_REGIONS / f"{window}.walks.json"
    dest.write_text(pack_walks.compact_json(packed) + "\n", encoding="utf-8")
    paths_dest = PUBLIC_REGIONS / f"{window}.walks.paths.json"
    if deferred:
        paths_dest.write_text(pack_walks.compact_json(deferred) + "\n", encoding="utf-8")
    elif paths_dest.is_file():
        paths_dest.unlink()
    return packed


def write_graph_payload(payload: dict) -> dict:
    dest = graph_path(str(payload["window"]))
    if dest.is_file() and payload.get("status") != "obtained":
        try:
            prev = json.loads(dest.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            prev = {}
        if prev.get("status") == "obtained" and (prev.get("node_count") or 0) > 0:
            return prev
    write_packed_walks(payload)
    shrink_graph_payload(payload, MAX_OUTPUT_BYTES)
    dest.write_text(compact_json(payload), encoding="utf-8")
    if dest.stat().st_size > MAX_OUTPUT_BYTES:
        shrink_graph_payload(payload, MAX_OUTPUT_BYTES)
        dest.write_text(compact_json(payload), encoding="utf-8")
    publish_graph_slice(payload)
    return payload


def write_graph_from_gfa(region: dict, gfa_text: str, sample_by_name: dict[str, str] | None = None, extra: dict | None = None) -> dict:
    parsed = parse_window_gfa(gfa_text or "", sample_by_name)
    payload = empty_graph(region, (extra or {}).get("error") or parsed.get("path_error") or "GFA was empty")
    payload.update(parsed)
    if extra:
        for key, value in extra.items():
            if value is not None:
                payload[key] = value
    if payload.get("node_count") or payload.get("edge_count"):
        payload["status"] = "obtained"
        payload.pop("error", None)
    elif not payload.get("error"):
        payload["status"] = "not_obtained"
        payload["error"] = "vg wrote no GFA nodes"
    if payload.get("path_count"):
        payload.pop("path_error", None)
    return write_graph_payload(payload)


def gfa_has_graph_lines(text: str) -> bool:
    return bool(text) and any(line.startswith(("S\t", "L\t", "P\t", "W\t")) for line in text.splitlines())


def convert_vg_to_gfa(work: Path, vg_name: str, container: str | None) -> dict:
    gfa = work / "win.graph.gfa"
    vg_in = f"/data/chunks/{work.name}/{vg_name}"
    gfa_in = f"/data/chunks/{work.name}/{gfa.name}"
    last = {"code": None, "stdout": "", "stderr": "no convert command ran", "command": None}
    for template in CONVERT_COMMANDS:
        command = template.format(vg=vg_in, gfa=gfa_in)
        result = gbz_walks.docker_run(["sh", "-c", command], container=container, timeout=PROBE_TIMEOUT_SEC)
        last = {"code": result["code"], "stdout": result.get("stdout") or "", "stderr": result.get("stderr") or "", "command": command}
        if result["code"] == 137 and not last["stderr"]:
            last["stderr"] = "exit 137 SIGKILL (typically the runner OOM-killed vg convert)"
        if gfa.is_file() and gfa.stat().st_size > 0:
            last["gfa"] = gfa
            last["gfa_bytes"] = gfa.stat().st_size
            return last
        stdout = result.get("stdout") or ""
        if result["code"] in {0, None} and gfa_has_graph_lines(stdout):
            gfa.write_text(stdout, encoding="utf-8")
            last["gfa"] = gfa
            last["gfa_bytes"] = gfa.stat().st_size
            last["note"] = "wrote GFA from vg stdout because the redirect file was empty"
            return last
    last["gfa"] = gfa if gfa.is_file() else None
    last["gfa_bytes"] = gfa.stat().st_size if gfa.is_file() else 0
    return last


def find_chunk_vg(window_id: str) -> tuple[Path | None, list[Path]]:
    for suffix in (f"{window_id}_t", f"{window_id}_paths", window_id, f"{window_id}_find"):
        work = gbz_walks.RAW / "chunks" / suffix
        if not work.is_dir():
            continue
        vg_files = sorted(path for path in work.glob("*.vg") if path.stat().st_size > 0)
        if vg_files:
            return work, vg_files
    return None, []


def extract_window_graph(region: dict, listed: list[str], container: str | None, sample_by_name: dict[str, str] | None = None) -> dict:
    work, vg_files = find_chunk_vg(region["id"])
    extra: dict = {}
    if not vg_files:
        packed = _chunk_work(region, listed, container, with_t=True)
        extra["chunk_code"] = packed["result"]["code"]
        if packed["result"].get("stderr"):
            extra["chunk_stderr"] = packed["result"]["stderr"][-1000:]
        work = packed["work"]
        vg_files = sorted(path for path in work.glob("*.vg") if path.stat().st_size > 0)
    if not vg_files or work is None:
        reason = extra.get("chunk_stderr") or "vg chunk wrote no .vg to convert to GFA"
        return write_graph_payload(empty_graph(region, reason))
    converted = convert_vg_to_gfa(work, vg_files[0].name, container)
    extra["convert_command"] = converted.get("command")
    extra["convert_code"] = converted.get("code")
    if converted.get("stderr"):
        extra["convert_stderr"] = converted["stderr"][-1000:]
    extra["gfa_bytes"] = converted.get("gfa_bytes")
    meta = gbz_walks.docker_run(
        ["vg", "paths", "--metadata", "-x", f"/data/chunks/{work.name}/{vg_files[0].name}"],
        container=container,
        timeout=PROBE_TIMEOUT_SEC,
    )
    extra["metadata_code"] = meta["code"]
    mapping = dict(sample_by_name or {})
    mapping.update(metadata_name_to_sample(meta.get("stdout") or ""))
    gfa_path = converted.get("gfa")
    gfa_text = ""
    if gfa_path and Path(gfa_path).is_file() and Path(gfa_path).stat().st_size > 0:
        gfa_text = Path(gfa_path).read_text(encoding="utf-8", errors="replace")
    if not gfa_text:
        extra["error"] = extra.get("convert_stderr") or "vg convert/view wrote no GFA"
        return write_graph_from_gfa(region, "", mapping, extra)
    return write_graph_from_gfa(region, gfa_text, mapping, extra)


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
        graph = write_graph_payload(empty_graph(region, reason))
        payload["graph"] = graph_summary(graph)
        dest = methods_path(window_id)
        dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        return payload
    payload["gbz_bytes"] = gbz_walks.GBZ.stat().st_size
    container = gbz_walks.start_vg_container()
    graph_only = os.environ.get("PANLOOM_WALK_GRAPH_ONLY") == "1"
    try:
        if graph_only:
            listed = gbz_walks.list_reference_paths(container)
            graph = extract_window_graph(region, listed, container)
            payload["graph"] = graph_summary(graph)
            payload["status"] = "obtained" if graph.get("status") == "obtained" else "not_obtained"
            payload["note"] = (payload.get("note") or "") + " PANLOOM_WALK_GRAPH_ONLY=1 skipped SAMPLE probes."
        else:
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
            graph = extract_window_graph(region, listed, container, sample_map_from_methods(payload))
            payload["graph"] = graph_summary(graph)
    except Exception as exc:
        payload["status"] = "error"
        payload["reason"] = str(exc)
        for method_id in gbz_walk_methods.method_ids():
            payload["methods"].setdefault(method_id, empty_method(method_id, str(exc)))
        if "graph" not in payload:
            graph = write_graph_payload(empty_graph(region, str(exc)))
            payload["graph"] = graph_summary(graph)
    finally:
        gbz_walks.stop_vg_container(container)
    dest = methods_path(window_id)
    dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def drop_oversize_graph_previews(root: Path) -> None:
    if not root.exists():
        return
    for path in root.rglob("*.graph.json"):
        if not path.is_file() or path.stat().st_size <= MAX_OUTPUT_BYTES:
            continue
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        shrink_graph_payload(payload, MAX_OUTPUT_BYTES)
        path.write_text(compact_json(payload), encoding="utf-8")
    for path in (ROOT / "web" / "public" / "regions").glob("*.gbz.json"):
        if not path.is_file() or path.stat().st_size <= WEB_SLICE_MAX_BYTES:
            continue
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        shrink_graph_payload(payload, WEB_SLICE_MAX_BYTES)
        if payload.get("nodes") is not None:
            path.write_text(compact_json(payload), encoding="utf-8")
        else:
            path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def guard_output_size() -> list[dict]:
    human = ROOT / "results" / "human"
    drop_oversize_graph_previews(human)
    bad = oversized_outputs(human)
    if bad:
        raise SystemExit(json.dumps({"event": "size_guard", "limit_bytes": MAX_OUTPUT_BYTES, "oversized": bad}))
    return bad


def main() -> None:
    window = os.environ.get("PANLOOM_WALK_WINDOW") or "c4"
    if window == "all":
        payload = extract_window_methods("c4")
        print(json.dumps({"event": "c4_methods", "status": payload.get("status"), "methods": {k: v.get("status") for k, v in payload.get("methods", {}).items()}, "graph": payload.get("graph")}, indent=2), flush=True)
        gbz_walks.main()
    else:
        payload = extract_window_methods(window)
        print(
            json.dumps(
                {
                    "window": window,
                    "status": payload.get("status"),
                    "methods": {key: {"status": row.get("status"), "thread_count": row.get("thread_count"), "n_samples": len(row.get("sample_names") or [])} for key, row in (payload.get("methods") or {}).items()},
                    "graph": payload.get("graph"),
                },
                indent=2,
            ),
            flush=True,
        )
    guard_output_size()


if __name__ == "__main__":
    main()
