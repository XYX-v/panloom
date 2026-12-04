"""Attach ordered GAF node lists to the shipped E. coli web graph.

Occupancy stays the construction-set counts already in graph.json. This
script only replaces paths[].nodes with the walk order from GAF records
concatenated by query coordinate. It does not sorted(set) and does not
rebuild layout.
"""

from __future__ import annotations

import json
from pathlib import Path

from ecoli_download import fasta_name, parse_assemblies
from ecoli_gaf import gaf_records, ordered_walk_from_gaf
from ecoli_graph import FASTA, ROOT, WORK

PUBLIC = ROOT / "web" / "public" / "regions" / "ecoli.graph.json"
RESULTS = ROOT / "results" / "ecoli" / "graph.json"


def gaf_file(item: dict) -> Path:
    name = FASTA.get(item["accession"]) or fasta_name(item)
    return WORK / f"{name}.gaf"


def ordered_paths() -> list[dict]:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    graph = json.loads(RESULTS.read_text(encoding="utf-8"))
    lengths = {node["id"]: node["length"] for node in graph["nodes"]}
    paths = []
    for item in assemblies:
        path = gaf_file(item)
        if not path.is_file():
            raise SystemExit(f"missing construction GAF {path}")
        records = gaf_records(path)
        nodes = ordered_walk_from_gaf(records, lengths)
        if not nodes:
            raise SystemExit(f"empty ordered GAF walk for {item['accession']} from {path}")
        paths.append({"name": item["strain"], "accession": item["accession"], "nodes": nodes})
    if len(paths) != 18:
        raise SystemExit(f"expected 18 construction walks, got {len(paths)}")
    return paths


def patch_graph(doc: dict, paths: list[dict], include_nodes: bool) -> dict:
    by_acc = {path["accession"]: path for path in paths}
    next_paths = []
    for path in doc.get("paths") or []:
        walk = by_acc.get(path["accession"])
        if walk is None:
            raise SystemExit(f"graph path {path} has no construction GAF walk")
        row = {"name": path.get("name") or walk["name"], "accession": path["accession"]}
        if include_nodes:
            row["nodes"] = walk["nodes"]
        next_paths.append(row)
    if len(next_paths) != 18:
        raise SystemExit(f"graph path_count {len(next_paths)} != 18")
    doc["paths"] = next_paths
    doc["path_count"] = len(next_paths)
    return doc


def main() -> None:
    paths = ordered_paths()
    results = json.loads(RESULTS.read_text(encoding="utf-8"))
    public = json.loads(PUBLIC.read_text(encoding="utf-8"))
    RESULTS.write_text(json.dumps(patch_graph(results, paths, True)), encoding="utf-8")
    PUBLIC.write_text(json.dumps(patch_graph(public, paths, True)), encoding="utf-8")
    lengths = [len(path["nodes"]) for path in paths]
    print(json.dumps({
        "path_count": len(paths),
        "mean_nodes": round(sum(lengths) / len(lengths), 2),
        "min_nodes": min(lengths),
        "max_nodes": max(lengths),
        "public_bytes": PUBLIC.stat().st_size,
        "results_bytes": RESULTS.stat().st_size,
    }))


if __name__ == "__main__":
    main()
