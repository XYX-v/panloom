"""Summarize bubble parent pointers already stored in results/<id>/bubbles.json."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WINDOWS = ("c4", "mhc-ii", "amy1", "lpa", "kir")


def bubble_depth(bubble: dict, by_id: dict[str, dict]) -> int:
    depth = 0
    seen: set[str] = set()
    current = bubble
    while current.get("parent"):
        parent_id = current["parent"]
        if parent_id in seen:
            break
        parent = by_id.get(parent_id)
        if parent is None:
            break
        seen.add(parent_id)
        depth += 1
        current = parent
    return depth


def hierarchy_doc(region_id: str, bubbles: list[dict]) -> dict:
    by_id = {bubble["id"]: bubble for bubble in bubbles}
    roots = [bubble["id"] for bubble in bubbles if not bubble.get("parent")]
    nested = [bubble["id"] for bubble in bubbles if bubble.get("parent")]
    max_depth = max((bubble_depth(bubble, by_id) for bubble in bubbles), default=0)
    return {
        "region_id": region_id,
        "n_root": len(roots),
        "n_nested": len(nested),
        "max_depth": max_depth,
        "ids": {"root": roots, "nested": nested},
    }


def write_hierarchy(region_id: str) -> dict:
    src = ROOT / "results" / region_id / "bubbles.json"
    bubbles = json.loads(src.read_text(encoding="utf-8"))["bubbles"]
    payload = hierarchy_doc(region_id, bubbles)
    dest = ROOT / "results" / region_id / "bubbles.hierarchy.json"
    dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    written = []
    for region_id in WINDOWS:
        src = ROOT / "results" / region_id / "bubbles.json"
        if not src.is_file():
            continue
        written.append(write_hierarchy(region_id))
    extra = ROOT / "results" / "cfh" / "bubbles.json"
    if extra.is_file():
        written.append(write_hierarchy("cfh"))
    print(json.dumps(
        [{"id": item["region_id"], "n_root": item["n_root"], "n_nested": item["n_nested"], "max_depth": item["max_depth"]} for item in written],
        ensure_ascii=False,
    ))


if __name__ == "__main__":
    main()
