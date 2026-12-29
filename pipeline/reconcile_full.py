"""Publish the full human wave-site reconcile lists. No download, no Docker, no training.

hgsvc3_snv.py keeps 400 rows in results/<id>/reconcile.json and used to publish 40.
This script rebuilds every row from the same inputs (results/<id>/alleles.json and the
local HGSVC3 SNV + indel VCFs, read through their tabix indexes) with the same matching
code (event_reconcile.reconcile_events).

Nothing is written unless all regions reproduce the stored run exactly: category totals,
n_records, the first 400 records, the linear site count and the first 500 linear sites.

    python pipeline/reconcile_full.py            # verify and write web/public/regions
    python pipeline/reconcile_full.py --check    # verify only
"""

from __future__ import annotations

import argparse
import gzip
import io
import json
import struct
from collections import Counter
from pathlib import Path

from event_reconcile import reconcile_events
from hgsvc3 import CATEGORIES, record_row
from hgsvc3_snv import FILES, RAW, compact_allele, graph_alleles
from reconcile import Allele

ROOT = Path(__file__).resolve().parents[1]
REGIONS = ("c4", "mhc-ii", "kir", "lpa", "amy1")


def linear_offsets(tbi: Path) -> dict[str, list[int]]:
    """Tabix linear index: contig -> virtual offset per 16 kb window."""
    data = gzip.decompress(tbi.read_bytes())
    if data[:4] != b"TBI\x01":
        raise SystemExit(f"{tbi.name} is not a tabix index")
    n_ref = struct.unpack_from("<i", data, 4)[0]
    l_nm = struct.unpack_from("<i", data, 32)[0]
    names = data[36 : 36 + l_nm].split(b"\0")[:n_ref]
    at = 36 + l_nm
    out: dict[str, list[int]] = {}
    for name in names:
        n_bin = struct.unpack_from("<i", data, at)[0]
        at += 4
        for _ in range(n_bin):
            n_chunk = struct.unpack_from("<i", data, at + 4)[0]
            at += 8 + 16 * n_chunk
        n_intv = struct.unpack_from("<i", data, at)[0]
        at += 4
        out[name.decode("ascii")] = list(struct.unpack_from(f"<{n_intv}Q", data, at))
        at += 8 * n_intv
    return out


def query_vcf(vcf: Path, contig: str, start: int, end: int) -> list[Allele]:
    """Same rows as `bcftools query -r contig:start-end`: any record overlapping the window."""
    windows = linear_offsets(vcf.with_name(vcf.name + ".tbi")).get(contig)
    if not windows:
        return []
    voffset = windows[min((start - 1) >> 14, len(windows) - 1)]
    out: list[Allele] = []
    with vcf.open("rb") as raw:
        raw.seek(voffset >> 16)
        with gzip.GzipFile(fileobj=raw) as block:
            block.read(voffset & 0xFFFF)
            for line in io.TextIOWrapper(block, encoding="utf-8"):
                if line.startswith("#"):
                    continue
                chrom, pos_text, _id, ref, alts, _rest = line.split("\t", 5)
                pos = int(pos_text)
                if chrom != contig or pos > end:
                    break
                if pos + len(ref) - 1 < start:
                    continue
                out.extend(Allele(pos, ref, alt) for alt in alts.split(",") if alt and "<" not in alt)
    return out


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def rebuild(region: str) -> dict:
    """Return the public document for one region, or stop if the stored run is not reproduced."""
    stored = load(ROOT / "results" / region / "reconcile.json")
    linear_doc = load(ROOT / "results" / region / "linear.json")
    graph, blocked = graph_alleles(load(ROOT / "results" / region / "alleles.json").get("sites") or [])
    linear: list[Allele] = []
    for item in FILES:
        vcf = RAW / item["name"]
        if not vcf.is_file() or vcf.stat().st_size != item["bytes"]:
            raise SystemExit(f"{vcf} is missing or has the wrong size")
        linear.extend(query_vcf(vcf, linear_doc["contig"], linear_doc["start"], linear_doc["end"]))
    if len(linear) != linear_doc["site_count"]:
        raise SystemExit(f"{region}: linear sites {len(linear)} != stored {linear_doc['site_count']}")
    if [compact_allele(item) for item in linear[:500]] != linear_doc["sites"]:
        raise SystemExit(f"{region}: linear sites differ from results/{region}/linear.json")
    records = [*blocked, *reconcile_events(graph, linear)]
    counted = Counter(record.category for record in records)
    totals = {key: int(counted[key]) for key in CATEGORIES}
    rows = [record_row(record) for record in records]
    if totals != stored["totals"] or len(rows) != stored["n_records"]:
        raise SystemExit(f"{region}: totals {totals} != stored {stored['totals']}")
    if rows[: len(stored["records"])] != stored["records"]:
        raise SystemExit(f"{region}: rows differ from results/{region}/reconcile.json")
    public = dict(stored)
    public["records"] = rows
    public["records_clipped"] = 0
    public["records_listed"] = len(rows)
    public["records_listed_by"] = "pipeline/reconcile_full.py"
    return public


def write_public(region: str, document: dict) -> int:
    path = ROOT / "web" / "public" / "regions" / f"{region}.reconcile.json"
    path.write_text(json.dumps(document, separators=(",", ":")) + "\n", encoding="utf-8")
    return path.stat().st_size


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Publish full reconcile lists after reproducing the stored run.")
    parser.add_argument("--check", action="store_true", help="verify only; write nothing")
    args = parser.parse_args(argv)
    documents = {}
    for region in REGIONS:
        documents[region] = rebuild(region)
        print(f"{region}: reproduced {documents[region]['n_records']} records", flush=True)
    if args.check:
        return 0
    for region, document in documents.items():
        print(f"{region}: wrote {write_public(region, document)} bytes", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
