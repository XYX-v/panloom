"""Convert the public 1-based window, rGFA SO, and a backbone node offset.

config/regions.yaml stores 1-based inclusive ends. rGFA SO is 0-based.
A base at 1-based position P sits at SO P-1. On a backbone node it is the
offset SO - node.SO. Positions off the reconstructed backbone do not map.
"""

from __future__ import annotations


def window_half_open(start: int, end: int) -> tuple[int, int]:
    if start < 1 or end < start:
        raise ValueError(f"bad window {start}-{end}")
    return start - 1, end


def locate(nodes: list[dict], pos: int) -> tuple[str, int] | None:
    so = pos - 1
    for node in nodes:
        if not node.get("backbone") or node.get("so") is None:
            continue
        if node["so"] <= so < node["so"] + node["length"]:
            return node["id"], so - node["so"]
    return None


def position(nodes: list[dict], node_id: str, offset: int) -> int | None:
    node = next((item for item in nodes if item["id"] == node_id), None)
    if node is None or not node.get("backbone") or node.get("so") is None:
        return None
    if offset < 0 or offset >= node["length"]:
        raise ValueError(f"offset {offset} is outside {node_id}")
    return node["so"] + offset + 1
