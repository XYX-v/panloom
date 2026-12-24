"""Write web/public/api/regions.json and failures.json from SV JSON + walks.json.

Numbers are copied from those files. Walks are not invented. SAMPLE names
are not invented. Top-level node_count is the GBZ count when a walks slice
exists, else the SV / GAF count.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "web" / "public"
API = PUBLIC / "api"
RESULTS = ROOT / "results"
HUMAN_IDS = ["c4", "mhc-ii", "amy1", "lpa", "kir", "cfh"]
FAIL_MAX = 80

WALKS_MAP = {
    "obtained": "inline",
    "inline": "inline",
    "deferred": "deferred",
    "occupancy_only": "occupancy_only",
    "dropped_over_size": "dropped_over_size",
}


def _load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _dump(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def walks_kind(raw: object) -> str:
    if not raw:
        return "none"
    return WALKS_MAP.get(str(raw), "none")


def slim_record(row: dict) -> dict:
    out: dict[str, object] = {
        "pos": row.get("pos"),
        "category": row.get("category"),
        "ref": row.get("ref"),
        "alt": row.get("alt"),
    }
    if row.get("reason") is not None:
        out["reason"] = row.get("reason")
    if row.get("strain") is not None:
        out["strain"] = row.get("strain")
    if row.get("error") is not None:
        out["error"] = row.get("error")
    return out


def human_region(rid: str) -> dict:
    sv_path = PUBLIC / "regions" / f"{rid}.json"
    walks_path = PUBLIC / "regions" / f"{rid}.walks.json"
    sv = _load(sv_path) if sv_path.is_file() else {}
    gbz = _load(walks_path) if walks_path.is_file() else {}
    sv_block = {
        "node_count": sv.get("node_count"),
        "edge_count": sv.get("edge_count"),
        "path_count": sv.get("path_count") if sv.get("path_count") is not None else 0,
    }
    if gbz:
        gbz_block = {
            "node_count": gbz.get("node_count"),
            "path_count": gbz.get("path_count") if gbz.get("path_count") is not None else 0,
            "named_sample_paths": int(gbz.get("named_sample_paths") or 0),
            "walks": walks_kind(gbz.get("walks")),
        }
        top_nodes = gbz_block["node_count"]
        top_paths = gbz_block["path_count"]
        top_edges = gbz.get("edge_count")
    else:
        gbz_block = {
            "node_count": 0,
            "path_count": 0,
            "named_sample_paths": 0,
            "walks": "none",
        }
        top_nodes = sv_block["node_count"]
        top_paths = sv_block["path_count"]
        top_edges = sv_block["edge_count"]
    return {
        "id": rid,
        "reference": sv.get("reference") or gbz.get("reference"),
        "start": sv.get("start") if sv.get("start") is not None else gbz.get("start"),
        "end": sv.get("end") if sv.get("end") is not None else gbz.get("end"),
        "node_count": top_nodes,
        "edge_count": top_edges,
        "backbone_count": sv.get("backbone_count"),
        "path_count": top_paths,
        "sv": sv_block,
        "gbz": gbz_block,
    }


def ecoli_region() -> dict:
    summary = _load(PUBLIC / "regions" / "ecoli.json")
    graph = summary.get("graph") or {}
    node_count = graph.get("node_count")
    edge_count = graph.get("edge_count")
    path_count = graph.get("path_count")
    sv_block = {
        "node_count": node_count,
        "edge_count": edge_count,
        "path_count": path_count,
    }
    return {
        "id": "ecoli",
        "reference": "NC_000913.3",
        "node_count": node_count,
        "edge_count": edge_count,
        "n_strains": len(summary.get("strains") or []),
        "named_gene_count": summary.get("named_gene_count"),
        "sv": sv_block,
        "gbz": {
            "node_count": 0,
            "path_count": 0,
            "named_sample_paths": 0,
            "walks": "none",
        },
    }


def build_regions() -> dict:
    sources = [f"web/public/regions/{rid}.json" for rid in HUMAN_IDS]
    sources += [f"web/public/regions/{rid}.walks.json" for rid in HUMAN_IDS]
    sources += ["web/public/regions/ecoli.json", "web/public/regions/ecoli.graph.json"]
    items = [human_region(rid) for rid in HUMAN_IDS]
    items.append(ecoli_region())
    return {
        "generated_from": sources,
        "note": (
            "Top-level node_count/path_count are GBZ when a walks slice exists, "
            "else SV/GAF. sv and gbz are separate. interpolated layout so is not "
            "an rGFA SO. named_sample_paths are copied, not invented."
        ),
        "regions": items,
    }


def human_failures(rid: str) -> dict:
    path = PUBLIC / "regions" / f"{rid}.reconcile.json"
    if not path.is_file():
        return {"source": str(path.relative_to(ROOT)).replace("\\", "/"), "records": []}
    doc = _load(path)
    records = [slim_record(row) for row in (doc.get("records") or []) if row.get("category") != "match"]
    return {
        "source": str(path.relative_to(ROOT)).replace("\\", "/"),
        "records": records[:FAIL_MAX],
    }


def ecoli_failures() -> dict:
    rec_path = RESULTS / "models" / "reconcile_failures.json"
    m1_path = RESULTS / "models" / "m1_failures.json"
    rec = _load(rec_path) if rec_path.is_file() else {}
    m1 = _load(m1_path) if m1_path.is_file() else {}
    return {
        "source": "results/models/reconcile_failures.json",
        "m1_source": "results/models/m1_failures.json",
        "records": [slim_record(row) for row in (rec.get("examples") or [])],
        "m1": [slim_record(row) for row in (m1.get("examples") or [])],
    }


def build_failures() -> dict:
    regions = {rid: human_failures(rid) for rid in HUMAN_IDS}
    regions["ecoli"] = ecoli_failures()
    return {
        "generated_from": [
            "web/public/regions/*.reconcile.json",
            "results/models/reconcile_failures.json",
            "results/models/m1_failures.json",
        ],
        "note": "Human rows are non-match reconcile records (first 80). E. coli rows are scripted examples with reason. No invented alleles.",
        "regions": regions,
    }


def write_regions(dest: Path | None = None) -> Path:
    path = dest or (API / "regions.json")
    _dump(path, build_regions())
    return path


def write_failures(dest: Path | None = None) -> Path:
    path = dest or (API / "failures.json")
    _dump(path, build_failures())
    return path


def export_api(out: Path | None = None) -> dict:
    dest = out or API
    dest.mkdir(parents=True, exist_ok=True)
    regions_path = write_regions(dest / "regions.json")
    failures_path = write_failures(dest / "failures.json")
    def rel(path: Path) -> str:
        try:
            return str(path.relative_to(ROOT)).replace("\\", "/")
        except ValueError:
            return str(path)
    return {
        "regions": rel(regions_path),
        "failures": rel(failures_path),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=None, help="destination directory (default web/public/api)")
    args = parser.parse_args(argv)
    out = Path(args.out) if args.out else None
    print(json.dumps(export_api(out), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
