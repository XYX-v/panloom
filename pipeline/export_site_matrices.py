"""Write compact site-level matrices from results/<id>/alleles.json.

The public files keep haplotypes, one call string per haplotype, and site
rows with pos/mapping/bubble_ids. REF/ALT sequences stay in results/.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WINDOWS = ("c4", "mhc-ii", "amy1", "lpa", "kir", "cfh")


def compact_sites(doc: dict) -> dict:
    site_count = int(doc["site_count"])
    haplotypes = list(doc["haplotypes"])
    calls = list(doc["calls"])
    if len(calls) != len(haplotypes):
        raise SystemExit(f"{doc.get('region_id')} call rows {len(calls)} != haplotypes {len(haplotypes)}")
    sites = []
    for site in doc["sites"]:
        sites.append(
            {
                "pos": site["pos"],
                "mapping": site["mapping"],
                "bubble_ids": list(site.get("bubble_ids") or []),
            }
        )
    if len(sites) != site_count:
        raise SystemExit(f"{doc.get('region_id')} sites {len(sites)} != site_count {site_count}")
    for index, row in enumerate(calls):
        if len(row) != site_count:
            raise SystemExit(f"{doc.get('region_id')} haplotype {haplotypes[index]} call length {len(row)} != {site_count}")
    return {
        "region_id": doc["region_id"],
        "site_count": site_count,
        "haplotypes": haplotypes,
        "calls": calls,
        "sites": sites,
    }


def write_sites(region_id: str) -> dict:
    src = ROOT / "results" / region_id / "alleles.json"
    doc = json.loads(src.read_text(encoding="utf-8"))
    payload = compact_sites(doc)
    dest = ROOT / "web" / "public" / "regions" / f"{region_id}.sites.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(payload), encoding="utf-8")
    return {
        "id": region_id,
        "site_count": payload["site_count"],
        "haplotype_count": len(payload["haplotypes"]),
        "bytes": dest.stat().st_size,
        "path": str(dest.relative_to(ROOT)).replace("\\", "/"),
    }


def export_windows(region_ids: tuple[str, ...] | list[str] = WINDOWS) -> list[dict]:
    written = []
    for region_id in region_ids:
        src = ROOT / "results" / region_id / "alleles.json"
        if not src.is_file():
            continue
        doc = json.loads(src.read_text(encoding="utf-8"))
        if "site_count" not in doc or "calls" not in doc or "sites" not in doc:
            continue
        written.append(write_sites(region_id))
    return written


def main() -> None:
    written = export_windows()
    print(json.dumps(written, ensure_ascii=False))


if __name__ == "__main__":
    main()
