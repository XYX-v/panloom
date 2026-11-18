"""Cut the C4 window from the local HPRC SV rGFA and write results/c4.

The graph is an rGFA: rank-0 segments carry SN/SO. There are no P or W lines.
odgi extract would index the whole graph first. This machine's Docker VM has
about 8 GB, so the cut walks the rGFA tags instead and records that choice.
"""

from __future__ import annotations

import hashlib
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from rgfa_cut import cut_gzip, fill_missing

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(r"E:\生物信息学\overnight_raw\hprc\hprc-v2.1-mc-grch38.sv.gfa.gz")
REFERENCE = "GRCh38#0#chr6"
START = 31980000
END = 32050000
def main() -> None:
    graph = cut_gzip(str(SOURCE), reference=REFERENCE, start=START, end=END)
    fill_missing(str(SOURCE), graph)
    for node in graph["nodes"]:
        sequence = node.get("sequence") or ""
        if node["length"] is None:
            raise SystemExit(f"segment {node['id']} has no length")
        if len(sequence) != node["length"]:
            raise SystemExit(f"segment {node['id']} length {node['length']} does not match sequence {len(sequence)}")
    placed = layout(graph)
    out_dir = ROOT / "results" / "c4"
    out_dir.mkdir(parents=True, exist_ok=True)
    payload = {
        "format": "panloom.rgfa-window",
        "format_version": 1,
        "region_id": "c4",
        "reference": REFERENCE,
        "start": START,
        "end": END,
        "coordinate": "config start/end are 1-based inclusive; rGFA SO is 0-based; overlap is [start-1, end)",
        "layout": "reference-anchored. Rank-0 x is SO. Other x is the mean of placed neighbors. y is hop distance from the backbone. This is not an odgi layout.",
        "paths": [],
        "path_note": "The SV rGFA has no P or W lines, so this window has no haplotype walks.",
        "nodes": [
            {
                "id": node["id"],
                "length": node["length"],
                "sn": node["sn"],
                "so": node["so"],
                "sr": node["sr"],
                "sequence": node["sequence"],
                "x": placed[node["id"]][0],
                "y": placed[node["id"]][1],
                "backbone": node["id"] in set(graph["backbone"]),
            }
            for node in graph["nodes"]
        ],
        "edges": graph["edges"],
        "backbone": graph["backbone"],
    }
    backbone = [node for node in payload["nodes"] if node["backbone"]]
    backbone.sort(key=lambda node: (node["so"], node["id"]))
    for left, right in zip(backbone, backbone[1:]):
        if left["so"] + left["length"] != right["so"]:
            raise SystemExit(f"backbone gap between {left['id']} and {right['id']}")
    (out_dir / "graph.json").write_text(json.dumps(payload), encoding="utf-8")
    manifest = {
        "region_id": "c4",
        "source": str(SOURCE),
        "source_bytes": SOURCE.stat().st_size,
        "source_sha256": sha256(SOURCE),
        "reference": REFERENCE,
        "start": START,
        "end": END,
        "node_count": len(payload["nodes"]),
        "edge_count": len(payload["edges"]),
        "backbone_count": len(payload["backbone"]),
        "alt_count": len(payload["nodes"]) - len(payload["backbone"]),
        "path_count": 0,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "D:\\Anaconda\\python.exe pipeline\\extract_window.py",
        "method": "streaming rGFA window cut (pipeline/rgfa_cut.py). Rank-0 segments outside the window are not crossed.",
        "odgi": None,
        "vg": None,
        "tool_note": "odgi extract and vg chunk index the whole graph before a window cut. Docker Desktop reports about 8 GB RAM. This cut uses the rGFA SN/SO/SR tags instead. odgi and vg versions are filled when those images have been run.",
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    view = {
        "region_id": "c4",
        "reference": REFERENCE,
        "start": START,
        "end": END,
        "node_count": manifest["node_count"],
        "edge_count": manifest["edge_count"],
        "backbone_count": manifest["backbone_count"],
        "path_count": 0,
        "nodes": [
            {
                "id": node["id"],
                "length": node["length"],
                "so": node["so"],
                "sr": node["sr"],
                "x": node["x"],
                "y": node["y"],
                "backbone": node["backbone"],
                "preview": (node["sequence"] or "")[:48],
            }
            for node in payload["nodes"]
        ],
        "edges": [{"from": edge["from"], "to": edge["to"]} for edge in payload["edges"]],
        "backbone": payload["backbone"],
    }
    public = ROOT / "web" / "public" / "regions"
    public.mkdir(parents=True, exist_ok=True)
    (public / "c4.json").write_text(json.dumps(view), encoding="utf-8")
    print(json.dumps({key: manifest[key] for key in ("node_count", "edge_count", "backbone_count", "alt_count", "source_bytes")}, indent=2))


def layout(graph: dict) -> dict[str, tuple[float, float]]:
    backbone = set(graph["backbone"])
    placed: dict[str, tuple[float, float]] = {}
    order = {node_id: index for index, node_id in enumerate(graph["backbone"])}
    for node in graph["nodes"]:
        if node["id"] in backbone and node["so"] is not None:
            placed[node["id"]] = (float(node["so"]), 0.0)
    adj: dict[str, list[str]] = defaultdict(list)
    for edge in graph["edges"]:
        adj[edge["from"]].append(edge["to"])
        adj[edge["to"]].append(edge["from"])
    frontier = list(backbone)
    depth = {node_id: 0 for node_id in backbone}
    seen = set(backbone)
    while frontier:
        current = frontier.pop(0)
        for nxt in adj[current]:
            if nxt in seen:
                continue
            seen.add(nxt)
            depth[nxt] = depth[current] + 1
            frontier.append(nxt)
    for _ in range(8):
        for node in graph["nodes"]:
            if node["id"] in backbone:
                continue
            neighbors = [placed[item][0] for item in adj[node["id"]] if item in placed]
            if not neighbors:
                continue
            placed[node["id"]] = (sum(neighbors) / len(neighbors), float(depth.get(node["id"], 1)))
    fallback = float(graph["start"] - 1)
    for node in graph["nodes"]:
        placed.setdefault(node["id"], (fallback, float(depth.get(node["id"], 1))))
    del order
    return placed


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(8 << 20)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


if __name__ == "__main__":
    main()
