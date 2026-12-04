"""Parse minigraph GAF walks and map query intervals onto graph nodes."""

from __future__ import annotations

from pathlib import Path

MIN_MAPQ = 30
PRIMARY = "A:P"


def parse_gaf_path(field: str) -> list[tuple[str, str]]:
    nodes: list[tuple[str, str]] = []
    index = 0
    while index < len(field):
        orient = field[index]
        if orient not in "><":
            raise ValueError("gaf path must start with > or <")
        index += 1
        start = index
        while index < len(field) and field[index] not in "><":
            index += 1
        name = field[start:index]
        if not name:
            raise ValueError("empty gaf node")
        nodes.append((name, orient))
    return nodes


def gaf_records(path: Path, min_mapq: int = MIN_MAPQ, primary_only: bool = True) -> list[dict]:
    records = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line:
            continue
        cols = line.split("\t")
        if len(cols) < 12 or not cols[5] or cols[5][0] not in "><":
            continue
        tags = parse_tags(cols[12:])
        record = {
            "query": cols[0],
            "qstart": int(cols[2]),
            "qend": int(cols[3]),
            "strand": cols[4],
            "path": parse_gaf_path(cols[5]),
            "pstart": int(cols[7]),
            "pend": int(cols[8]),
            "mapq": int(cols[11]),
            "tp": tags.get("tp"),
        }
        if primary_only and record["tp"] not in (None, PRIMARY):
            continue
        if record["mapq"] < min_mapq:
            continue
        records.append(record)
    return records


def parse_tags(fields: list[str]) -> dict[str, str]:
    tags: dict[str, str] = {}
    for field in fields:
        if ":" not in field:
            continue
        key, rest = field.split(":", 1)
        tags[key] = rest
    return tags


def allele_nodes(field: str) -> list[str]:
    if not field or field.startswith("*"):
        return []
    found = []
    index = 0
    while index < len(field) and field[index] in "><":
        index += 1
        start = index
        while index < len(field) and field[index] not in "><:":
            index += 1
        name = field[start:index]
        if name:
            found.append(name)
        if index < len(field) and field[index] == ":":
            break
    return found


def walk_from_gaf(records: list[dict], lengths: dict[str, int]) -> set[str]:
    present: set[str] = set()
    for record in records:
        present.update(nodes_on_path(record["path"], lengths, record["pstart"], record["pend"]))
    return present


def ordered_walk_from_gaf(records: list[dict], lengths: dict[str, int]) -> list[str]:
    """Concatenate GAF records by query coordinate. Keep walk order; do not sorted(set)."""
    ordered = sorted(records, key=lambda record: (record["query"], record["qstart"], record["qend"]))
    nodes: list[str] = []
    for record in ordered:
        nodes.extend(nodes_on_path(record["path"], lengths, record["pstart"], record["pend"]))
    return nodes


def nodes_on_path(path: list[tuple[str, str]], lengths: dict[str, int], start: int, end: int) -> list[str]:
    found = []
    cursor = 0
    for name, _orient in path:
        length = lengths[name]
        lo, hi = cursor, cursor + length
        if lo < end and start < hi:
            found.append(name)
        cursor = hi
    return found


def map_interval(records: list[dict], lengths: dict[str, int], chrom: str, start0: int, end0: int) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for record in records:
        if record["query"] != chrom:
            continue
        qlo = max(start0, record["qstart"])
        qhi = min(end0, record["qend"])
        if qhi <= qlo:
            continue
        if record["strand"] == "-":
            path_lo = record["pend"] - (qhi - record["qstart"])
            path_hi = record["pend"] - (qlo - record["qstart"])
        else:
            path_lo = record["pstart"] + (qlo - record["qstart"])
            path_hi = record["pstart"] + (qhi - record["qstart"])
        for name in nodes_on_path(record["path"], lengths, path_lo, path_hi):
            if name not in seen:
                seen.add(name)
                found.append(name)
    return found


def jaccard(left: set[str], right: set[str]) -> float:
    union = left | right
    if not union:
        return 1.0
    return len(left & right) / len(union)
