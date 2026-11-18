"""Cut one reference window out of an rGFA.

config/regions.yaml stores 1-based inclusive windows. rGFA SO is 0-based.
A segment overlaps the window when its half-open interval [SO, SO+length)
intersects [start-1, end). Rank-0 segments outside that window are a wall:
the walk may enter other segments, and it may not step onto that wall.
This file has no P or W lines, so the cut does not invent haplotype walks.
"""

from __future__ import annotations

import gzip
from collections import defaultdict
from typing import Iterable, Iterator, TextIO


def cut_lines(lines: Iterable[str], *, reference: str, start: int, end: int) -> dict:
    if start < 1 or end < start:
        raise ValueError(f"bad window {start}-{end}")
    start0 = start - 1
    end0 = end
    window: dict[str, dict] = {}
    blocked: set[str] = set()
    edges: list[tuple[str, str, str, str, str]] = []
    for raw in lines:
        line = raw.rstrip("\n")
        if not line or line[0] == "H":
            continue
        kind = line[0]
        if kind == "S":
            node = _segment(line)
            if node["sr"] == 0 and _overlaps(node["so"], node["length"], start0, end0) and node["sn"] == reference:
                window[node["id"]] = node
            elif node["sr"] == 0:
                blocked.add(node["id"])
        elif kind == "L":
            edges.append(_link(line))
        elif kind in "PW":
            raise ValueError("path line in an rGFA cut; this extractor does not clip walks")
        else:
            raise ValueError(f"unsupported record {kind}")
    return _assemble(window, blocked, edges, reference, start, end)


def cut_gzip(path: str, *, reference: str, start: int, end: int) -> dict:
    if start < 1 or end < start:
        raise ValueError(f"bad window {start}-{end}")
    start0 = start - 1
    end0 = end
    window: dict[str, dict] = {}
    blocked: set[str] = set()
    edges: list[tuple[str, str, str, str, str]] = []
    with gzip.open(path, "rt", encoding="utf-8", errors="replace", newline="\n") as handle:
        _consume(handle, window, blocked, edges, reference, start0, end0)
    return _assemble(window, blocked, edges, reference, start, end)


def _consume(
    handle: TextIO,
    window: dict[str, dict],
    blocked: set[str],
    edges: list[tuple[str, str, str, str, str]],
    reference: str,
    start0: int,
    end0: int,
) -> None:
    for line in handle:
        if not line or line[0] == "H":
            continue
        kind = line[0]
        if kind == "S":
            node = _meta(line)
            if node["sr"] == 0 and node["sn"] == reference and _overlaps(node["so"], node["length"], start0, end0):
                node["sequence"] = _sequence(line)
                window[node["id"]] = node
            elif node["sr"] == 0:
                blocked.add(node["id"])
        elif kind == "L":
            edges.append(_link(line))
        elif kind in "PW":
            raise ValueError("path line in an rGFA cut; this extractor does not clip walks")
        else:
            raise ValueError(f"unsupported record {kind}")


def _assemble(
    window: dict[str, dict],
    blocked: set[str],
    edges: list[tuple[str, str, str, str, str]],
    reference: str,
    start: int,
    end: int,
) -> dict:
    if not window:
        raise ValueError(f"no rank-0 segment of {reference} overlaps {start}-{end}")
    keep = _close(set(window), blocked, edges)
    need = keep - set(window)
    # Sequences of alt segments are filled by the caller when streaming.
    induced = [edge for edge in edges if edge[0] in keep and edge[2] in keep]
    backbone = [
        node["id"]
        for node in sorted(window.values(), key=lambda item: (item["so"], item["id"]))
    ]
    nodes = []
    for node_id in sorted(keep):
        if node_id in window:
            nodes.append(window[node_id])
        else:
            nodes.append({"id": node_id, "length": None, "sequence": None, "sn": None, "so": None, "sr": None})
    return {
        "reference": reference,
        "start": start,
        "end": end,
        "start0": start - 1,
        "end0": end,
        "nodes": nodes,
        "edges": [
            {
                "from": edge[0],
                "from_orient": edge[1],
                "to": edge[2],
                "to_orient": edge[3],
                "cigar": edge[4],
            }
            for edge in induced
        ],
        "backbone": backbone,
        "missing_ids": sorted(need),
        "blocked_count": len(blocked),
    }


def cut_many(path: str, windows: list[dict]) -> dict[str, dict]:
    specs = [_spec(window) for window in windows]
    edges: list[tuple[str, str, str, str, str]] = []
    with gzip.open(path, "rt", encoding="utf-8", errors="replace", newline="\n") as handle:
        for line in handle:
            if not line or line[0] == "H":
                continue
            kind = line[0]
            if kind == "S":
                node = _meta(line)
                sequence = None
                if node["sr"] == 0:
                    for spec in specs:
                        if node["sn"] == spec["reference"] and _overlaps(node["so"], node["length"], spec["start0"], spec["end0"]):
                            if sequence is None:
                                sequence = _sequence(line)
                            spec["segments"][node["id"]] = {**node, "sequence": sequence}
                        else:
                            spec["blocked"].add(node["id"])
            elif kind == "L":
                edges.append(_link(line))
            elif kind in "PW":
                raise ValueError("path line in an rGFA cut; this extractor does not clip walks")
            else:
                raise ValueError(f"unsupported record {kind}")
    graphs: dict[str, dict] = {}
    missing: set[str] = set()
    for spec in specs:
        graph = _assemble(spec["segments"], spec["blocked"], edges, spec["reference"], spec["start"], spec["end"])
        graphs[spec["id"]] = graph
        missing.update(graph["missing_ids"])
    _fill_ids(path, graphs, missing)
    return graphs


def _spec(window: dict) -> dict:
    start = window["start"]
    end = window["end"]
    if start < 1 or end < start:
        raise ValueError(f"bad window {start}-{end}")
    return {
        "id": window["id"],
        "reference": window["reference"],
        "start": start,
        "end": end,
        "start0": start - 1,
        "end0": end,
        "segments": {},
        "blocked": set(),
    }


def fill_missing(path: str, graph: dict) -> None:
    missing = set(graph["missing_ids"])
    if not missing:
        graph["nodes"] = [node for node in graph["nodes"] if node["length"] is not None]
        return
    found: dict[str, dict] = {}
    with gzip.open(path, "rt", encoding="utf-8", errors="replace", newline="\n") as handle:
        for line in handle:
            if not line.startswith("S\t"):
                continue
            tab1 = line.find("\t")
            tab2 = line.find("\t", tab1 + 1)
            node_id = line[tab1 + 1 : tab2]
            if node_id not in missing:
                continue
            found[node_id] = _segment(line)
            if len(found) == len(missing):
                break
    absent = missing - set(found)
    if absent:
        raise ValueError(f"missing segments: {sorted(absent)[:5]}")
    _apply_found({"": graph}, found)


def _fill_ids(path: str, graphs: dict[str, dict], missing: set[str]) -> None:
    if not missing:
        for graph in graphs.values():
            graph["nodes"] = [node for node in graph["nodes"] if node["length"] is not None]
        return
    found: dict[str, dict] = {}
    with gzip.open(path, "rt", encoding="utf-8", errors="replace", newline="\n") as handle:
        for line in handle:
            if not line.startswith("S\t"):
                continue
            tab1 = line.find("\t")
            tab2 = line.find("\t", tab1 + 1)
            node_id = line[tab1 + 1 : tab2]
            if node_id not in missing:
                continue
            found[node_id] = _segment(line)
            if len(found) == len(missing):
                break
    absent = missing - set(found)
    if absent:
        raise ValueError(f"missing segments: {sorted(absent)[:5]}")
    _apply_found(graphs, found)


def _apply_found(graphs: dict[str, dict], found: dict[str, dict]) -> None:
    for graph in graphs.values():
        graph["nodes"] = [
            found[node["id"]] if node["id"] in found else node
            for node in graph["nodes"]
        ]
        graph["missing_ids"] = []


def _close(window: set[str], blocked: set[str], edges: list[tuple[str, str, str, str, str]]) -> set[str]:
    adj: dict[str, list[str]] = defaultdict(list)
    for src, _so, dst, _do, _cigar in edges:
        adj[src].append(dst)
        adj[dst].append(src)
    keep = set(window)
    frontier = list(window)
    while frontier:
        current = frontier.pop()
        for nxt in adj[current]:
            if nxt in keep or nxt in blocked:
                continue
            keep.add(nxt)
            frontier.append(nxt)
    return keep


def _overlaps(so: int | None, length: int, start0: int, end0: int) -> bool:
    if so is None:
        return False
    return so < end0 and so + length > start0


def _segment(line: str) -> dict:
    node = _meta(line)
    node["sequence"] = _sequence(line)
    return node


def _meta(line: str) -> dict:
    limit = len(line) - 1 if line.endswith("\n") else len(line)
    if limit < 4 or line[0] != "S":
        raise ValueError("bad segment")
    tab1 = line.find("\t")
    tab2 = line.find("\t", tab1 + 1)
    if tab1 < 0 or tab2 < 0:
        raise ValueError("bad segment")
    tab3 = line.find("\t", tab2 + 1, limit)
    tags = _tags(line[tab3 + 1 : limit].split("\t")) if tab3 >= 0 else {}
    seq_len = (tab3 if tab3 >= 0 else limit) - tab2 - 1
    length = int(tags["LN"]) if "LN" in tags else seq_len
    return {
        "id": line[tab1 + 1 : tab2],
        "length": length,
        "sequence": None,
        "sn": tags.get("SN"),
        "so": int(tags["SO"]) if "SO" in tags else None,
        "sr": int(tags["SR"]) if "SR" in tags else None,
    }


def _sequence(line: str) -> str:
    limit = len(line) - 1 if line.endswith("\n") else len(line)
    tab1 = line.find("\t")
    tab2 = line.find("\t", tab1 + 1)
    tab3 = line.find("\t", tab2 + 1, limit)
    end = tab3 if tab3 >= 0 else limit
    return line[tab2 + 1 : end]


def _link(line: str) -> tuple[str, str, str, str, str]:
    parts = line.rstrip("\n").split("\t")
    if len(parts) < 6 or parts[0] != "L":
        raise ValueError("bad link")
    return parts[1], parts[2], parts[3], parts[4], parts[5]


def _tags(fields: Iterable[str]) -> dict[str, str]:
    tags: dict[str, str] = {}
    for field in fields:
        if len(field) < 5 or field[2] != ":":
            continue
        tags[field[:2]] = field[5:]
    return tags


def iter_sample() -> Iterator[str]:
    return iter(())
