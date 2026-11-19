"""Turn minimap2 PAF cs tags into reference alleles.

Coordinates are 1-based on the target. Insertions have an empty REF.
Primary alignments with mapping quality below the cutoff are ignored.
"""

from __future__ import annotations

import re
from pathlib import Path

from reconcile import Allele

CS_TOKEN = re.compile(
    r":(\d+)"
    r"|\+([A-Za-z]+)"
    r"|-([A-Za-z]+)"
    r"|\*([A-Za-z])([A-Za-z])"
    r"|~[A-Za-z]{2}(\d+)[A-Za-z]{2}"
)
MIN_MAPQ = 30


def alleles_from_paf(
    path: Path,
    target: str,
    min_mapq: int = MIN_MAPQ,
    queries: set[str] | None = None,
) -> list[Allele]:
    found: list[Allele] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line:
            continue
        cols = line.split("\t")
        if len(cols) < 12:
            continue
        qname, tname = cols[0], cols[5]
        if tname != target:
            continue
        if queries is not None and qname not in queries:
            continue
        mapq = int(cols[11])
        if mapq < min_mapq:
            continue
        tags = {}
        for field in cols[12:]:
            if ":" not in field:
                continue
            key, rest = field.split(":", 1)
            tags[key] = rest
        if tags.get("tp") not in (None, "A:P"):
            continue
        cs = tags.get("cs")
        if not cs or not cs.startswith("Z:"):
            continue
        found.extend(alleles_from_cs(int(cols[7]), cs[2:]))
    found.sort(key=lambda allele: (allele.pos, allele.ref, allele.alt))
    return found


def coverage_from_paf(
    path: Path,
    target: str,
    min_mapq: int = MIN_MAPQ,
    queries: set[str] | None = None,
) -> list[tuple[int, int]]:
    """Merged 0-based half-open intervals on the target, same PAF filter as alleles."""
    raw: list[tuple[int, int]] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line:
            continue
        cols = line.split("\t")
        if len(cols) < 12:
            continue
        qname, tname = cols[0], cols[5]
        if tname != target:
            continue
        if queries is not None and qname not in queries:
            continue
        if int(cols[11]) < min_mapq:
            continue
        tags = {}
        for field in cols[12:]:
            if ":" not in field:
                continue
            key, rest = field.split(":", 1)
            tags[key] = rest
        if tags.get("tp") not in (None, "A:P"):
            continue
        start, end = int(cols[7]), int(cols[8])
        if end > start:
            raw.append((start, end))
    raw.sort()
    merged: list[list[int]] = []
    for start, end in raw:
        if not merged or start > merged[-1][1]:
            merged.append([start, end])
        else:
            merged[-1][1] = max(merged[-1][1], end)
    return [(start, end) for start, end in merged]


def interval_covered(coverage: list[tuple[int, int]], start0: int, end0: int) -> bool:
    if end0 <= start0:
        end0 = start0 + 1
    for left, right in coverage:
        if left >= end0:
            break
        if start0 < right and left < end0:
            return True
    return False


def alleles_from_cs(tstart: int, cs: str) -> list[Allele]:
    alleles: list[Allele] = []
    cursor = tstart
    for token in CS_TOKEN.finditer(cs):
        matched, inserted, deleted, ref_base, alt_base, intron = token.groups()
        if matched is not None:
            cursor += int(matched)
            continue
        if inserted is not None:
            alleles.append(Allele(cursor + 1, "", inserted.upper()))
            continue
        if deleted is not None:
            seq = deleted.upper()
            alleles.append(Allele(cursor + 1, seq, ""))
            cursor += len(seq)
            continue
        if ref_base is not None and alt_base is not None:
            alleles.append(Allele(cursor + 1, ref_base.upper(), alt_base.upper()))
            cursor += 1
            continue
        if intron is not None:
            cursor += int(intron)
    return alleles
