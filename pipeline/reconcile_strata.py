"""Lock window reconcile metadata and write complete strata.

Totals stay complete. Listed records may be clipped. SNP/indel and size bins
use M1 rows (match / graph_only / allele_mismatch). Linear_only is not in that
split. Uncovered stays undefined.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = ("match", "graph_only", "linear_only", "allele_mismatch", "incomparable")
M1_CLASSES = ("match", "graph_only", "allele_mismatch")
SIZE_BINS = ("1", "2-10", "11-50", ">50")
DISK_LIST = 400
PUBLIC_LIST = 40


def size_bin(ref_len: int, alt_len: int) -> str:
    n = max(int(ref_len or 0), int(alt_len or 0))
    if n <= 1:
        return "1"
    if n <= 10:
        return "2-10"
    if n <= 50:
        return "11-50"
    return ">50"


def empty_kind() -> dict[str, dict[str, int]]:
    return {kind: {key: 0 for key in M1_CLASSES} for kind in ("snp", "indel")}


def empty_size() -> dict[str, dict[str, int]]:
    return {bin_id: {key: 0 for key in M1_CLASSES} for bin_id in SIZE_BINS}


def empty_m1() -> dict[str, int]:
    return {"n": 0, "n_pos": 0, "n_neg": 0}


def agreement(row: dict[str, int]) -> dict[str, float | int]:
    comparable = int(row.get("match") or 0) + int(row.get("graph_only") or 0) + int(row.get("allele_mismatch") or 0)
    match = int(row.get("match") or 0)
    return {
        "match": match,
        "comparable": comparable,
        "agreement": (match / comparable) if comparable else None,
    }


def patch_reconcile(path: Path, listed_cap: int, totals: dict[str, int], n_records: int) -> None:
    doc = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    records = list(doc.get("records") or [])[:listed_cap]
    doc["totals"] = {key: int(totals.get(key) or 0) for key in CATEGORIES}
    doc["n_records"] = int(n_records)
    doc["records"] = records
    doc["records_listed"] = len(records)
    doc["records_clipped"] = max(0, int(n_records) - len(records))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    snv = json.loads((ROOT / "results" / "human" / "hgsvc3_snv.json").read_text(encoding="utf-8"))
    rows = json.loads((ROOT / "results" / "human" / "m1_rows.json").read_text(encoding="utf-8")).get("rows") or []
    pooled_kind = empty_kind()
    pooled_size = empty_size()
    pooled_m1 = empty_m1()
    by_window: dict[str, dict] = {}
    for region_id, item in (snv.get("windows") or {}).items():
        totals = {key: int((item.get("totals") or {}).get(key) or 0) for key in CATEGORIES}
        n_records = int(item.get("n_records") or sum(totals.values()))
        by_window[region_id] = {
            "totals": totals,
            "n_records": n_records,
            "linear_sites": item.get("linear_sites"),
            "graph_sites": item.get("graph_sites"),
            "by_kind": empty_kind(),
            "by_size": empty_size(),
            "m1": empty_m1(),
        }
        disk = ROOT / "results" / region_id / "reconcile.json"
        public = ROOT / "web" / "public" / "regions" / f"{region_id}.reconcile.json"
        patch_reconcile(disk, DISK_LIST, totals, n_records)
        patch_reconcile(public, PUBLIC_LIST, totals, n_records)
    for row in rows:
        region_id = row.get("region_id")
        window = by_window.get(region_id)
        if not window:
            continue
        category = row.get("category")
        if category not in M1_CLASSES:
            continue
        kind = "snp" if row.get("snp") else "indel"
        bin_id = size_bin(row.get("ref_len") or 0, row.get("alt_len") or 0)
        window["by_kind"][kind][category] += 1
        window["by_size"][bin_id][category] += 1
        pooled_kind[kind][category] += 1
        pooled_size[bin_id][category] += 1
        window["m1"]["n"] += 1
        pooled_m1["n"] += 1
        if category == "match":
            window["m1"]["n_neg"] += 1
            pooled_m1["n_neg"] += 1
        else:
            window["m1"]["n_pos"] += 1
            pooled_m1["n_pos"] += 1
    for window in by_window.values():
        window["by_size_agreement"] = {bin_id: agreement(counts) for bin_id, counts in window["by_size"].items()}
    compact = {
        "generated_by": "pipeline/reconcile_strata.py",
        "unit": "wave_site",
        "note": "by_window totals are complete. by_kind, by_size and m1 use M1 rows only (match / graph_only / allele_mismatch). linear_only is excluded from that split. Uncovered is undefined.",
        "pooled": {key: int((snv.get("pooled") or {}).get(key) or 0) for key in CATEGORIES},
        "by_window": by_window,
        "by_kind": pooled_kind,
        "by_kind_n": sum(pooled_kind["snp"].values()) + sum(pooled_kind["indel"].values()),
        "by_size": pooled_size,
        "by_size_agreement": {bin_id: agreement(counts) for bin_id, counts in pooled_size.items()},
        "m1": pooled_m1,
    }
    (ROOT / "results" / "human" / "reconcile_strata.json").write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    (ROOT / "web" / "public" / "reconcile_strata.json").write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    size_doc = {
        "generated_by": "pipeline/reconcile_strata.py",
        "note": "Size bins use max(ref_len, alt_len) on M1 rows. linear_only is not included. Agreement = match / (match + graph_only + allele_mismatch).",
        "bins": SIZE_BINS,
        "pooled": compact["by_size_agreement"],
        "by_window": {region_id: window["by_size_agreement"] for region_id, window in by_window.items()},
    }
    (ROOT / "results" / "human" / "reconcile_by_size.json").write_text(json.dumps(size_doc, indent=2) + "\n", encoding="utf-8")
    (ROOT / "web" / "public" / "reconcile_by_size.json").write_text(json.dumps(size_doc, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"windows": list(by_window), "by_kind_n": compact["by_kind_n"], "m1": pooled_m1}, indent=2))


if __name__ == "__main__":
    main()
