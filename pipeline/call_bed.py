"""Turn minigraph --call BED lines into reference alleles.

The BED is graph-derived. It is never a linear callset. Reference alleles
(the query taking the same backbone nodes as the interval) are dropped.
Coordinates are 1-based on the rank-0 contig.
"""

from __future__ import annotations

from pathlib import Path

from ecoli_gaf import allele_nodes
from reconcile import Allele

COMPLEMENT = str.maketrans("ACGTNacgtn", "TGCANtgcan")


def alleles_from_call_bed(
    path: Path,
    reference: str,
    nodes: dict[str, dict],
    backbone: list[str],
) -> list[Allele]:
    found = [Allele(event["pos"], event["ref"], event["alt"]) for event in events_from_call_bed(path, reference, nodes, backbone)]
    found.sort(key=lambda allele: (allele.pos, allele.ref, allele.alt))
    return found


def events_from_call_bed(
    path: Path,
    reference: str,
    nodes: dict[str, dict],
    backbone: list[str],
) -> list[dict]:
    index = {node_id: i for i, node_id in enumerate(backbone)}
    found: list[dict] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line:
            continue
        cols = line.split("\t")
        if len(cols) < 6:
            continue
        start = int(cols[1])
        end = int(cols[2])
        src = cols[3].lstrip("><")
        sink = cols[4].lstrip("><")
        alt_ids = allele_nodes(cols[5])
        ref_ids: list[str] = []
        if src in index and sink in index:
            left, right = index[src], index[sink]
            if left > right:
                left, right = right, left
            ref_ids = backbone[left + 1 : right]
        if alt_ids == ref_ids:
            continue
        ref_seq = reference[start:end]
        alt_seq = "".join(_node_seq(nodes, name, cols[5]) for name in alt_ids)
        if ref_seq == alt_seq:
            continue
        found.append(
            {
                "pos": start + 1,
                "ref": ref_seq,
                "alt": alt_seq,
                "start0": start,
                "end0": end,
                "src": src,
                "sink": sink,
                "alt_ids": alt_ids,
                "ref_ids": ref_ids,
            }
        )
    found.sort(key=lambda event: (event["pos"], event["ref"], event["alt"]))
    return found


def _node_seq(nodes: dict[str, dict], name: str, field: str) -> str:
    seq = nodes[name]["sequence"]
    if _orientation(field, name) == "<":
        return seq.translate(COMPLEMENT)[::-1]
    return seq


def _orientation(field: str, name: str) -> str:
    token = ">" + name
    flipped = "<" + name
    pos_fwd = field.find(token)
    pos_rev = field.find(flipped)
    if pos_rev >= 0 and (pos_fwd < 0 or pos_rev < pos_fwd):
        return "<"
    return ">"
