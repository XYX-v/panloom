"""Match graph and linear alleles as whole events.

Equal-length substitutions are not split. minigraph --call is bubble-scale;
splitting those events into SNPs inflates graph_only and is not used as an
M1 label.
"""

from __future__ import annotations

from collections import defaultdict

from reconcile import Allele, Record, _interval, _overlaps


def reconcile_events(graph: list[Allele], linear: list[Allele]) -> list[Record]:
    used_linear: set[int] = set()
    records: list[Record] = []
    leftover_graph: list[Allele] = []
    for graph_allele in graph:
        hit = next(
            (
                index
                for index, linear_allele in enumerate(linear)
                if index not in used_linear and _same(graph_allele, linear_allele)
            ),
            None,
        )
        if hit is None:
            leftover_graph.append(graph_allele)
            continue
        used_linear.add(hit)
        records.append(Record("match", graph_allele.pos, graph_allele.ref, graph_allele.alt, "both"))
    paired_linear: set[int] = set()
    for graph_allele in leftover_graph:
        partner = next(
            (
                index
                for index, linear_allele in enumerate(linear)
                if index not in used_linear
                and index not in paired_linear
                and _overlaps(_atom(graph_allele), _atom(linear_allele))
            ),
            None,
        )
        if partner is None:
            records.append(Record("graph_only", graph_allele.pos, graph_allele.ref, graph_allele.alt, "graph"))
            continue
        paired_linear.add(partner)
        records.append(Record("allele_mismatch", graph_allele.pos, graph_allele.ref, graph_allele.alt, "both"))
    for index, linear_allele in enumerate(linear):
        if index in used_linear or index in paired_linear:
            continue
        records.append(Record("linear_only", linear_allele.pos, linear_allele.ref, linear_allele.alt, "linear"))
    records.sort(key=lambda record: (record.pos, record.category, record.ref, record.alt, record.side))
    return records


def _same(left: Allele, right: Allele) -> bool:
    return left.pos == right.pos and left.ref == right.ref and left.alt == right.alt


def _atom(allele: Allele) -> tuple[int, str, str]:
    return allele.pos, allele.ref, allele.alt


def label_m1_events(
    graph: list[Allele],
    linear: list[Allele],
    coverage: list[tuple[int, int]],
    spans: dict[tuple[int, str, str], tuple[int, int]],
) -> dict[tuple[int, str, str], str]:
    """match / allele_mismatch / writing_diff / uncovered.

    writing_diff = linear alignment covers the locus but the allele does not
    match. Those events are not M1 training labels. uncovered = no primary
    MAPQ>=30 alignment on the reference span (the blind-spot class).
    """
    from cs_alleles import interval_covered

    base = label_graph_events(graph, linear)
    labels = {}
    for allele in graph:
        key = (allele.pos, allele.ref, allele.alt)
        category = base.get(key, "graph_only")
        if category == "match":
            labels[key] = "match"
            continue
        if category == "allele_mismatch":
            labels[key] = "allele_mismatch"
            continue
        start0, end0 = spans.get(key, (allele.pos - 1, allele.pos - 1 + max(len(allele.ref), 1)))
        labels[key] = "writing_diff" if interval_covered(coverage, start0, end0) else "uncovered"
    return labels


def label_graph_events(graph: list[Allele], linear: list[Allele]) -> dict[tuple[int, str, str], str]:
    exact = {(allele.pos, allele.ref, allele.alt) for allele in linear}
    buckets: dict[int, list[tuple[int, int]]] = defaultdict(list)
    for allele in linear:
        start, end = _interval(_atom(allele))
        for bucket in range(start // 2000, max(end, start + 1) // 2000 + 1):
            buckets[bucket].append((start, end))
    labels = {}
    for allele in graph:
        key = (allele.pos, allele.ref, allele.alt)
        if key in exact:
            labels[key] = "match"
            continue
        start, end = _interval(_atom(allele))
        hit = False
        for bucket in range(start // 2000, max(end, start + 1) // 2000 + 1):
            for left, right in buckets.get(bucket, ()):
                if start < right and left < end or start == left:
                    hit = True
                    break
            if hit:
                break
        labels[key] = "allele_mismatch" if hit else "graph_only"
    return labels
