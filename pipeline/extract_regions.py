"""Cut the remaining public windows from the local SV rGFA.

C4 is already in results/c4. This pass does not rewrite it. The gzip is
scanned once for the four leftover windows. The SHA-256 is copied from the
C4 manifest of the same file.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from extract_window import layout
from rgfa_cut import cut_many

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(r"E:\生物信息学\overnight_raw\hprc\hprc-v2.1-mc-grch38.sv.gfa.gz")
REGIONS = ROOT / "config" / "regions.yaml"


def main() -> None:
    regions = parse_regions(REGIONS.read_text(encoding="utf-8"))
    pending = [region for region in regions if region["status"] != "extracted"]
    if not pending:
        print("{}")
        return
    source_sha256 = json.loads((ROOT / "results" / "c4" / "manifest.json").read_text(encoding="utf-8"))["source_sha256"]
    windows = [
        {
            "id": region["id"],
            "reference": f"GRCh38#0#{region['chrom']}",
            "start": region["start"],
            "end": region["end"],
        }
        for region in pending
    ]
    graphs = cut_many(str(SOURCE), windows)
    written = []
    for region in pending:
        graph = graphs[region["id"]]
        payload = write_region(region, graph, source_sha256)
        written.append(
            {
                "id": region["id"],
                "node_count": payload["node_count"],
                "edge_count": payload["edge_count"],
                "backbone_count": payload["backbone_count"],
                "alt_count": payload["alt_count"],
            }
        )
        mark_extracted(region["id"])
    print(json.dumps(written, ensure_ascii=False, indent=2))


def write_region(region: dict, graph: dict, source_sha256: str) -> dict:
    for node in graph["nodes"]:
        sequence = node.get("sequence") or ""
        if node["length"] is None:
            raise SystemExit(f"{region['id']} segment {node['id']} has no length")
        if len(sequence) != node["length"]:
            raise SystemExit(f"{region['id']} segment {node['id']} length {node['length']} does not match sequence {len(sequence)}")
    placed = layout(graph)
    payload = {
        "format": "panloom.rgfa-window",
        "format_version": 1,
        "region_id": region["id"],
        "reference": graph["reference"],
        "start": region["start"],
        "end": region["end"],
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
            raise SystemExit(f"{region['id']} backbone gap between {left['id']} and {right['id']}")
    out_dir = ROOT / "results" / region["id"]
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "graph.json").write_text(json.dumps(payload), encoding="utf-8")
    manifest = {
        "region_id": region["id"],
        "source": str(SOURCE),
        "source_bytes": SOURCE.stat().st_size,
        "source_sha256": source_sha256,
        "reference": graph["reference"],
        "start": region["start"],
        "end": region["end"],
        "node_count": len(payload["nodes"]),
        "edge_count": len(payload["edges"]),
        "backbone_count": len(payload["backbone"]),
        "alt_count": len(payload["nodes"]) - len(payload["backbone"]),
        "path_count": 0,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "D:\\Anaconda\\python.exe pipeline\\extract_regions.py",
        "method": "streaming rGFA window cut (pipeline/rgfa_cut.py). Rank-0 segments outside the window are not crossed.",
        "odgi": None,
        "vg": None,
        "tool_note": "odgi extract and vg chunk index the whole graph before a window cut. Docker Desktop reports about 8 GB RAM. This cut uses the rGFA SN/SO/SR tags instead. odgi and vg versions are filled when those images have been run.",
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    view = {
        "region_id": region["id"],
        "reference": graph["reference"],
        "start": region["start"],
        "end": region["end"],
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
    (public / f"{region['id']}.json").write_text(json.dumps(view), encoding="utf-8")
    return manifest


def parse_regions(text: str) -> list[dict]:
    found: list[dict] = []
    current: dict | None = None
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("- id:"):
            if current:
                found.append(current)
            current = {"id": stripped.split(":", 1)[1].strip()}
        elif current is not None and ":" in stripped and not stripped.startswith("#"):
            key, value = stripped.split(":", 1)
            current[key.strip()] = value.strip()
    if current:
        found.append(current)
    for region in found:
        region["start"] = int(region["start"])
        region["end"] = int(region["end"])
    return found


def mark_extracted(region_id: str) -> None:
    text = REGIONS.read_text(encoding="utf-8")
    parts = text.split("\n")
    inside = False
    for index, line in enumerate(parts):
        if line.strip() == f"- id: {region_id}":
            inside = True
        elif inside and line.strip().startswith("- id:"):
            inside = False
        elif inside and line.strip().startswith("status:"):
            parts[index] = line.replace("not_extracted", "extracted")
            inside = False
    REGIONS.write_text("\n".join(parts), encoding="utf-8")


if __name__ == "__main__":
    main()
