"""Call one allele per bubble for a walk that is a list of node ids.

A walk that never meets the bubble is unknown. A walk that only uses the
backbone nodes the bubble touches is the reference allele. A walk that
enters member nodes records those members in walk order. Partial coverage
stays unknown. This is for synthetic walks. The SV rGFA cut has none.
"""

from __future__ import annotations

UNKNOWN = "unknown"
REFERENCE = "ref"


def call_walk(bubble: dict, walk: list[str]) -> str:
    members = set(bubble["members"])
    touches = set(bubble["touches"])
    seen_members = [node for node in walk if node in members]
    seen_touch = [node for node in walk if node in touches]
    if not seen_members and not seen_touch:
        return UNKNOWN
    if bubble["kind"] == "tip":
        if seen_members:
            return "+".join(seen_members)
        return UNKNOWN
    if not seen_touch:
        return UNKNOWN
    if seen_members:
        return "+".join(seen_members)
    if set(seen_touch) == touches or len(seen_touch) >= 2:
        return REFERENCE
    return UNKNOWN


def call_matrix(bubbles: list[dict], walks: dict[str, list[str]]) -> list[dict]:
    rows = []
    for name, walk in walks.items():
        for bubble in bubbles:
            rows.append(
                {
                    "haplotype": name,
                    "bubble": bubble["id"],
                    "allele": call_walk(bubble, walk),
                }
            )
    return rows
