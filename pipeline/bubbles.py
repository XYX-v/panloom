"""Bubbles are the off-backbone pieces of one window.

A bubble's reference span comes only from the backbone segments it touches.
A span is nested only when another two-ended bubble strictly contains it.
"""

from __future__ import annotations


def find_bubbles(nodes: list[dict], edges: list[dict]) -> list[dict]:
    by_id = {node["id"]: node for node in nodes}
    backbone = {node["id"] for node in nodes if node["backbone"]}
    adjacency: dict[str, list[str]] = {}
    for edge in edges:
        adjacency.setdefault(edge["from"], []).append(edge["to"])
        adjacency.setdefault(edge["to"], []).append(edge["from"])
    seen: set[str] = set()
    found: list[dict] = []
    for node in nodes:
        if node["backbone"] or node["id"] in seen:
            continue
        members: list[str] = []
        stack = [node["id"]]
        while stack:
            current = stack.pop()
            if current in seen or current in backbone:
                continue
            seen.add(current)
            members.append(current)
            stack.extend(adjacency.get(current, ()))
        members.sort()
        touches: set[str] = set()
        for member in members:
            for nxt in adjacency.get(member, ()):
                if nxt in backbone:
                    touches.add(nxt)
        ordered = sorted(touches, key=lambda item: (by_id[item].get("so") or 0, item))
        first = by_id.get(ordered[0]) if ordered else None
        last = by_id.get(ordered[-1]) if ordered else None
        start = first.get("so") or 0 if first else 0
        end = (last.get("so") or 0) + last["length"] if last and last.get("so") is not None else start
        found.append(
            {
                "id": "b:" + ".".join(members),
                "kind": "bubble" if len(ordered) >= 2 else "tip",
                "start": start,
                "end": end,
                "members": members,
                "touches": ordered,
                "parent": None,
                "member_bp": sum(by_id[member]["length"] for member in members),
            }
        )
    for bubble in found:
        if bubble["kind"] != "bubble":
            continue
        parent = None
        for other in found:
            if other is bubble or other["kind"] != "bubble":
                continue
            contains = other["start"] <= bubble["start"] and other["end"] >= bubble["end"] and (
                other["start"] < bubble["start"] or other["end"] > bubble["end"]
            )
            if not contains:
                continue
            if parent is None or other["end"] - other["start"] < parent["end"] - parent["start"]:
                parent = other
        bubble["parent"] = parent["id"] if parent else None
    found.sort(key=lambda bubble: (bubble["start"], bubble["end"], bubble["id"]))
    return found
