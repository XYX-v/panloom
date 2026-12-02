"""Run the three GBZ walk methods on one window (C4 first).

Walks and sample names are never invented. Sample IDs are recorded only
when a vg command printed them. Large GBZ files stay off this machine;
GitHub Actions may download into PANLOOM_HPRC.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

import yaml

import gbz_walks
import gbz_walk_methods

ROOT = Path(__file__).resolve().parents[1]
WALKS = ROOT / "results" / "human" / "walks"
MAX_OUTPUT_BYTES = 20 * 1024 * 1024
METHODS_NAME = "{window}.methods.json"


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
        listed = gbz_walks.list_reference_paths(container)
        payload["methods"]["chunk_t"] = run_chunk_t(region, listed, container)
        payload["methods"]["chunk_paths"] = run_chunk_paths(region, listed, container)
        payload["methods"]["gbwt_samples"] = run_gbwt_samples(container)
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
