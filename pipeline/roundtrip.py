"""Sample 100_000 public-window bases and round-trip through the backbone.

Public windows are 1-based inclusive. locate/position use rGFA SO. Positions
that miss the reconstructed rank-0 backbone are unmapped, not mismatches.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import yaml

from coordinates import locate, position

ROOT = Path(__file__).resolve().parents[1]
N = 100_000
SEED = 0
REGIONS = ("c4", "mhc-ii", "amy1", "lpa", "kir")
OUT = ROOT / "results" / "coordinates_roundtrip.json"


def run_roundtrip(n: int = N, seed: int = SEED) -> dict:
    rng = np.random.default_rng(seed)
    catalog = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
    by_id = {row["id"]: row for row in catalog}
    spans = []
    graphs = {}
    for region_id in REGIONS:
        graph = json.loads((ROOT / "results" / region_id / "graph.json").read_text(encoding="utf-8"))
        graphs[region_id] = graph
        start = int(by_id[region_id]["start"])
        end = int(by_id[region_id]["end"])
        spans.append((region_id, start, end, end - start + 1))
    total_bp = sum(item[3] for item in spans)
    leftover = n
    n_mapped = 0
    n_unmapped = 0
    mismatches: list[dict] = []
    unmapped_examples: list[dict] = []
    for index, (region_id, start, end, length) in enumerate(spans):
        take = leftover if index == len(spans) - 1 else max(1, int(round(n * length / total_bp)))
        take = min(take, leftover)
        leftover -= take
        positions = rng.integers(start, end + 1, size=take)
        nodes = graphs[region_id]["nodes"]
        for pos in (int(value) for value in positions):
            hit = locate(nodes, pos)
            if hit is None:
                n_unmapped += 1
                if len(unmapped_examples) < 20:
                    unmapped_examples.append({"region_id": region_id, "pos": pos})
                continue
            back = position(nodes, hit[0], hit[1])
            n_mapped += 1
            if back != pos:
                mismatches.append(
                    {
                        "region_id": region_id,
                        "pos": pos,
                        "node": hit[0],
                        "offset": hit[1],
                        "back": back,
                    }
                )
    if leftover > 0:
        raise RuntimeError(f"round-trip sampled {n - leftover}, expected {n}")
    payload = {
        "generated_by": "pipeline/roundtrip.py",
        "n": n,
        "seed": seed,
        "windows": list(REGIONS),
        "n_mapped": n_mapped,
        "n_unmapped": n_unmapped,
        "n_mismatch": len(mismatches),
        "mapped_rate": n_mapped / n,
        "consistent_rate": 1.0 if n_mapped == 0 else (n_mapped - len(mismatches)) / n_mapped,
        "unmapped_note": "Unmapped bases are not on the reconstructed rank-0 backbone of the SV rGFA cut.",
        "unmapped_examples": unmapped_examples,
        "mismatches": mismatches[:20],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    payload = run_roundtrip()
    print(
        json.dumps(
            {key: payload[key] for key in ("n", "n_mapped", "n_unmapped", "n_mismatch", "consistent_rate")},
            indent=2,
        )
    )
    if payload["n_mismatch"]:
        raise SystemExit(f"{payload['n_mismatch']} round-trip mismatches; stop and discuss")


if __name__ == "__main__":
    main()
