"""K-12 repeat intervals from the already-downloaded RefSeq GFF.

Events sit on NC_000913.3. Overlap uses 0-based half-open spans. A
zero-width insertion is a point: it overlaps if start0 is inside an
interval. This is not RepeatMasker and not a human annotation.
"""

from __future__ import annotations

from pathlib import Path

from ecoli_linear import K12
from ecoli_reconcile import TARGET

RAW = Path(r"E:\生物信息学\overnight_raw\ecoli")
GFF = RAW / K12 / "genomic.gff"
REPEAT_TYPES = frozenset(
    {
        "mobile_genetic_element",
        "mobile_element",
        "repeat_region",
        "direct_repeat",
        "inverted_repeat",
        "tandem_repeat",
    }
)


def load_k12_repeats(path: Path | None = None) -> list[dict]:
    gff = path or GFF
    if not gff.is_file():
        raise FileNotFoundError(f"K-12 GFF missing: {gff}")
    found: list[dict] = []
    for line in gff.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        cols = line.split("\t")
        if len(cols) < 9:
            continue
        if cols[0] != TARGET or cols[2] not in REPEAT_TYPES:
            continue
        start0 = int(cols[3]) - 1
        end0 = int(cols[4])
        if end0 < start0:
            start0, end0 = end0, start0
        found.append(
            {
                "chrom": cols[0],
                "type": cols[2],
                "start0": start0,
                "end0": end0,
                "name": _gff_name(cols[8]),
            }
        )
    found.sort(key=lambda row: (row["start0"], row["end0"], row["name"]))
    return found


def event_repeat(start0: int, end0: int, repeats: list[dict]) -> dict | None:
    lo, hi = (start0, end0) if start0 <= end0 else (end0, start0)
    for row in repeats:
        if _overlaps(lo, hi, row["start0"], row["end0"]):
            return row
    return None


def _overlaps(a0: int, a1: int, b0: int, b1: int) -> bool:
    if a0 == a1:
        return b0 <= a0 < b1
    return a0 < b1 and b0 < a1


def _gff_name(attrs: str) -> str:
    fields = {}
    for item in attrs.split(";"):
        if "=" not in item:
            continue
        key, value = item.split("=", 1)
        fields[key] = value
    return fields.get("mobile_element_type") or fields.get("Note") or fields.get("ID") or fields.get("gbkey") or "repeat"
