"""Build haplotype allele matrices from the local wave VCF.

Missing alleles stay unknown. Sites map onto SV bubbles by reference overlap.
The wave VCF is from the same Minigraph-Cactus graph and is not an independent
linear callset. Graph walks stay empty.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from extract_regions import parse_regions
from export_site_matrices import write_sites
from wave_vcf_probe import IMAGE, VCF_NAME, docker_bcftools, match_contig

ROOT = Path(__file__).resolve().parents[1]
HUMAN = ROOT / "results" / "human"
M2_HAPLOTYPE_LINE = 40
M2_INDIVIDUAL_LINE = 20


def split_gt(call: str) -> tuple[str, str]:
    text = call.strip()
    if not text:
        return ".", "."
    if "|" in text:
        left, right = text.split("|", 1)
    elif "/" in text:
        left, right = text.split("/", 1)
    else:
        return token(text), "."
    return token(left), token(right)


def token(part: str) -> str:
    text = part.strip()
    if text in {"", "."}:
        return "."
    if text.isdigit():
        number = int(text)
        if 0 <= number <= 9:
            return str(number)
        if 10 <= number <= 35:
            return chr(ord("A") + number - 10)
        return "*"
    return "."


def haplotype_names(samples: list[str]) -> list[str]:
    names: list[str] = []
    for sample in samples:
        names.append(f"{sample}#1")
        names.append(f"{sample}#2")
    return names


def site_overlaps_bubble(pos: int, bubble: dict) -> bool:
    return bubble["start"] <= pos - 1 < bubble["end"]


def overlapping_ids(pos: int, bubbles: list[dict]) -> list[str]:
    return [bubble["id"] for bubble in bubbles if site_overlaps_bubble(pos, bubble)]


def bubble_char(chars: list[str]) -> str:
    if not chars:
        return "u"
    called = [item for item in chars if item != "."]
    if not called:
        return "."
    uniq = set(called)
    if len(uniq) == 1:
        return called[0]
    return "x"


def parse_query(text: str, samples: list[str]) -> tuple[list[dict], list[str]]:
    n_hap = len(samples) * 2
    calls = [""] * n_hap
    sites: list[dict] = []
    for line in text.splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        pos = int(parts[0])
        ref = parts[1]
        alt = parts[2].split(",") if len(parts) > 2 and parts[2] else []
        genotypes = parts[3] if len(parts) > 3 else ""
        tokens: list[str] = []
        for call in genotypes.rstrip(",").split(","):
            left, right = split_gt(call)
            tokens.extend((left, right))
        if len(tokens) < n_hap:
            tokens.extend(["."] * (n_hap - len(tokens)))
        tokens = tokens[:n_hap]
        sites.append({"pos": pos, "ref": ref, "alt": alt})
        for index, char in enumerate(tokens):
            calls[index] += char
    return sites, calls


def summarize_bubbles(calls: list[str], sites: list[dict], bubbles: list[dict]) -> list[str]:
    columns: list[list[int]] = [[] for _ in bubbles]
    for site_index, site in enumerate(sites):
        for bubble_index, bubble in enumerate(bubbles):
            if site_overlaps_bubble(site["pos"], bubble):
                columns[bubble_index].append(site_index)
                site.setdefault("bubble_ids", []).append(bubble["id"])
    for site in sites:
        ids = site.get("bubble_ids", [])
        site["bubble_ids"] = ids
        site["mapping"] = "overlap" if ids else "unmapped"
    rows: list[str] = []
    for row in calls:
        chars = []
        for indexes in columns:
            chars.append(bubble_char([row[index] for index in indexes]))
        rows.append("".join(chars))
    return rows


def query_window(contig: str, start: int, end: int) -> str:
    return docker_bcftools(
        ["query", "-r", f"{contig}:{start}-{end}", "-f", "%POS\t%REF\t%ALT\t[%GT,]\n", f"/vcf/{VCF_NAME}"],
        timeout=300,
    )


def update_feasibility(stats: dict) -> None:
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    hap_ok = all(item["haplotype_count"] >= M2_HAPLOTYPE_LINE for item in stats.values())
    ind_ok = all(item["individual_count"] >= M2_INDIVIDUAL_LINE for item in stats.values())
    site_ok = all(item["site_count"] > 0 for item in stats.values())
    data["wave"] = stats
    if "human_linear" not in data:
        data["gates"]["m1_train"] = False
    data["gates"]["m2_preconditions"] = bool(hap_ok and ind_ok and site_ok)
    data["generated_by_wave"] = "pipeline/wave_alleles.py"
    notes = data.get("notes") or []
    has_linear = "human_linear" in data
    wave_note = (
        "Human windows have a wave VCF allele matrix. Graph walks are still empty. "
        + (
            "Independent linear calls are HGSVC3 SV; m1_train is written by pipeline/hgsvc3.py. "
            if has_linear
            else "The wave VCF is not an independent linear callset, so m1_train stays closed. "
        )
        + "m2_train is written by pipeline/human_m2.py after the split tests."
    )
    data["notes"] = [wave_note] + [item for item in notes if "wave VCF allele matrix" not in item]
    for region_id, item in stats.items():
        if region_id in data.get("regions", {}):
            data["regions"][region_id]["haplotypes_in_vcf"] = item["haplotype_count"]
            data["regions"][region_id]["individuals_in_vcf"] = item["individual_count"]
            data["regions"][region_id]["wave_sites"] = item["site_count"]
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def write_not_obtained(region_id: str, reason: str) -> None:
    dest = ROOT / "results" / region_id
    dest.mkdir(parents=True, exist_ok=True)
    payload = {
        "region_id": region_id,
        "status": "not_obtained",
        "generated_by": "pipeline/wave_alleles.py",
        "reason": reason,
    }
    (dest / "alleles.status.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"id": region_id, "status": "not_obtained", "reason": reason}), flush=True)


def window_from_yaml(region_id: str, header: dict) -> dict:
    regions = parse_regions((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))
    region = next((item for item in regions if item["id"] == region_id), None)
    if region is None:
        raise SystemExit(f"unknown region {region_id}")
    return {
        "id": region_id,
        "symbol": region["symbol"],
        "chrom_config": region["chrom"],
        "start": region["start"],
        "end": region["end"],
        "matched_contig": match_contig(header["contigs"], region["chrom"]),
    }


def export_window(window: dict, samples: list[str], names: list[str], header: dict, version: str) -> dict:
    region_id = window["id"]
    contig = window.get("matched_contig")
    if contig is None:
        contig = match_contig(header["contigs"], window["chrom_config"])
    bubbles = json.loads((ROOT / "results" / region_id / "bubbles.json").read_text(encoding="utf-8"))["bubbles"]
    raw = query_window(contig, window["start"], window["end"]) if contig else ""
    sites, calls = parse_query(raw, samples)
    bubble_calls = summarize_bubbles(calls, sites, bubbles)
    mapped = sum(1 for site in sites if site["mapping"] == "overlap")
    doc = {
        "region_id": region_id,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/wave_alleles.py",
        "source": header["source"],
        "image": IMAGE,
        "bcftools": version,
        "note": "Alleles come from the wave VCF of the same Minigraph-Cactus graph. Missing stays unknown. This is not an independent linear callset and not a haplotype walk.",
        "samples": samples,
        "haplotypes": names,
        "sample_count": len(samples),
        "haplotype_count": len(names),
        "individual_count": len(samples),
        "site_count": len(sites),
        "mapped_site_count": mapped,
        "unmapped_site_count": len(sites) - mapped,
        "bubble_ids": [bubble["id"] for bubble in bubbles],
        "sites": sites,
        "calls": calls,
        "bubble_calls": bubble_calls,
    }
    out = ROOT / "results" / region_id / "alleles.json"
    out.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    view = {key: doc[key] for key in (
        "region_id",
        "generated_by",
        "source",
        "note",
        "haplotypes",
        "sample_count",
        "haplotype_count",
        "individual_count",
        "site_count",
        "mapped_site_count",
        "unmapped_site_count",
        "bubble_ids",
        "bubble_calls",
    )}
    (ROOT / "web" / "public" / "regions" / f"{region_id}.alleles.json").write_text(
        json.dumps(view, indent=2) + "\n", encoding="utf-8"
    )
    write_sites(region_id)
    stats = {
        "haplotype_count": doc["haplotype_count"],
        "individual_count": doc["individual_count"],
        "site_count": doc["site_count"],
        "mapped_site_count": mapped,
        "unmapped_site_count": doc["unmapped_site_count"],
    }
    print(json.dumps({"id": region_id, **stats}), flush=True)
    return stats


def main() -> None:
    requested = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
    header = json.loads((HUMAN / "wave_vcf_header.json").read_text(encoding="utf-8"))
    samples = header["samples"]
    names = haplotype_names(samples)
    try:
        version = docker_bcftools(["--version"], timeout=60).splitlines()[0]
    except (SystemExit, OSError, TimeoutError) as exc:
        reason = str(exc) or "docker bcftools failed"
        if not requested:
            raise
        for region_id in requested:
            write_not_obtained(region_id, reason)
        return
    stats: dict[str, dict] = {}
    if requested:
        windows = [window_from_yaml(region_id, header) for region_id in requested]
    else:
        counts = json.loads((HUMAN / "wave_window_counts.json").read_text(encoding="utf-8"))
        windows = counts["windows"]
    for window in windows:
        region_id = window["id"]
        try:
            stats[region_id] = export_window(window, samples, names, header, version)
        except (SystemExit, OSError, TimeoutError) as exc:
            if requested:
                write_not_obtained(region_id, str(exc) or "wave allele export failed")
                continue
            raise
    if stats and not requested:
        update_feasibility(stats)


if __name__ == "__main__":
    main()
