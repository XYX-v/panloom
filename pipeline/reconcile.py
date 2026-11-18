"""Compare one graph allele set with one linear allele set.

Categories are match, graph_only, linear_only, allele_mismatch, and
incomparable. A symbolic allele is incomparable. Equal-length substitutions
split into single-base changes. Indels are trimmed and shifted left on the
reference before they are compared. This module does not read a VCF.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Allele:
    pos: int
    ref: str
    alt: str


@dataclass(frozen=True)
class Record:
    category: str
    pos: int
    ref: str
    alt: str
    side: str


def reconcile(reference: str, graph: list[Allele], linear: list[Allele]) -> list[Record]:
    graph_atoms, graph_blocked = _collect(reference, graph, "graph")
    linear_atoms, linear_blocked = _collect(reference, linear, "linear")
    records = [*graph_blocked, *linear_blocked]
    used_graph: set[int] = set()
    used_linear: set[int] = set()
    for g_index, graph_atom in enumerate(graph_atoms):
        for l_index, linear_atom in enumerate(linear_atoms):
            if l_index in used_linear or graph_atom != linear_atom:
                continue
            used_graph.add(g_index)
            used_linear.add(l_index)
            records.append(Record("match", graph_atom[0], graph_atom[1], graph_atom[2], "both"))
            break
    leftover_graph = [atom for index, atom in enumerate(graph_atoms) if index not in used_graph]
    leftover_linear = [atom for index, atom in enumerate(linear_atoms) if index not in used_linear]
    paired_linear: set[int] = set()
    for graph_atom in leftover_graph:
        partner = next(
            (
                index
                for index, linear_atom in enumerate(leftover_linear)
                if index not in paired_linear and _overlaps(graph_atom, linear_atom)
            ),
            None,
        )
        if partner is None:
            records.append(Record("graph_only", graph_atom[0], graph_atom[1], graph_atom[2], "graph"))
            continue
        paired_linear.add(partner)
        records.append(Record("allele_mismatch", graph_atom[0], graph_atom[1], graph_atom[2], "both"))
    for index, linear_atom in enumerate(leftover_linear):
        if index in paired_linear:
            continue
        records.append(Record("linear_only", linear_atom[0], linear_atom[1], linear_atom[2], "linear"))
    records.sort(key=lambda record: (record.pos, record.category, record.ref, record.alt, record.side))
    return records


def _collect(reference: str, alleles: list[Allele], side: str) -> tuple[list[tuple[int, str, str]], list[Record]]:
    atoms: list[tuple[int, str, str]] = []
    blocked: list[Record] = []
    for allele in alleles:
        if _symbolic(allele):
            blocked.append(Record("incomparable", allele.pos, allele.ref, allele.alt, side))
            continue
        _check_ref(reference, allele)
        atoms.extend(_atoms(reference, allele))
    return atoms, blocked


def _symbolic(allele: Allele) -> bool:
    return "<" in allele.ref or "<" in allele.alt or allele.ref == "." or allele.alt == "."


def _check_ref(reference: str, allele: Allele) -> None:
    observed = reference[allele.pos - 1 : allele.pos - 1 + len(allele.ref)]
    if observed != allele.ref:
        raise ValueError(f"REF {allele.ref} at {allele.pos} is {observed or 'past the end'}")


def _atoms(reference: str, allele: Allele) -> list[tuple[int, str, str]]:
    if len(allele.ref) == len(allele.alt):
        return [
            (allele.pos + index, left, right)
            for index, (left, right) in enumerate(zip(allele.ref, allele.alt))
            if left != right
        ]
    trimmed = _trim_and_shift(reference, allele.pos, allele.ref, allele.alt)
    if trimmed is None:
        return []
    return [trimmed]


def _trim_and_shift(reference: str, pos: int, ref: str, alt: str) -> tuple[int, str, str] | None:
    start = pos - 1
    while ref and alt and ref[-1] == alt[-1]:
        ref = ref[:-1]
        alt = alt[:-1]
    while ref and alt and ref[0] == alt[0]:
        ref = ref[1:]
        alt = alt[1:]
        start += 1
    if ref == "" and alt == "":
        return None
    if ref == "":
        while start > 0 and reference[start - 1] == alt[-1]:
            start -= 1
        return start + 1, "", alt
    if alt == "":
        length = len(ref)
        while start > 0 and reference[start - 1] == reference[start + length - 1]:
            start -= 1
        return start + 1, reference[start : start + length], ""
    return start + 1, ref, alt


def _overlaps(left: tuple[int, str, str], right: tuple[int, str, str]) -> bool:
    left_start, left_end = _interval(left)
    right_start, right_end = _interval(right)
    return left_start < right_end and right_start < left_end or left_start == right_start


def _interval(atom: tuple[int, str, str]) -> tuple[int, int]:
    pos, ref, _alt = atom
    if ref == "":
        return pos, pos + 1
    return pos, pos + len(ref)
