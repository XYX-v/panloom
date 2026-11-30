"""HGSVC3 SV VCF as the independent linear callset for human windows.

The file is not from Minigraph-Cactus. Wave VCF sites are the graph side.
Missing stays unknown. Full ALT sequences are not stored; only lengths.
Human m1_train stays closed unless both match and uncovered classes reach 300.
Uncovered is not defined without alignments, so the gate stays closed.
"""

from __future__ import annotations

import json
import subprocess
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from event_reconcile import reconcile_events
from reconcile import Allele, Record
from wave_vcf_probe import IMAGE, match_contig

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(r"E:\生物信息学\overnight_raw\hgsvc3")
VCF_NAME = "variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz"
URL = "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz"
EXPECTED_VCF_BYTES = 53014672
EXPECTED_TBI_BYTES = 546178
LEFT_PAD = 150000
# Public GIAB/HPRC names. Do not invent further aliases.
ALIASES = {"NA24385": "HG002"}
CATEGORIES = ("match", "graph_only", "linear_only", "allele_mismatch", "incomparable")


def docker_bcftools(args: list[str], timeout: int = 180) -> str:
    command = [
        "docker",
        "run",
        "--rm",
        "-v",
        f"{RAW}:/vcf:ro",
        IMAGE,
        "bcftools",
        *args,
    ]
    result = subprocess.run(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=timeout,
        check=False,
    )
    if result.returncode != 0:
        raise SystemExit(result.stderr or result.stdout or f"docker exited {result.returncode}")
    return result.stdout


def parse_samples(header: str) -> list[str]:
    for line in header.splitlines():
        if line.startswith("#CHROM"):
            return line.split("\t")[9:]
    return []


def overlap_samples(wave: list[str], linear: list[str]) -> dict:
    wave_set = set(wave)
    linear_set = set(linear)
    direct = sorted(wave_set & linear_set)
    aliased = []
    for src, dest in ALIASES.items():
        if src in linear_set and dest in wave_set and dest not in direct:
            aliased.append({"linear": src, "wave": dest})
    shared = len(direct) + len(aliased)
    return {
        "wave_count": len(wave),
        "linear_count": len(linear),
        "direct": direct,
        "aliases": aliased,
        "shared_count": shared,
        "wave_fraction": shared / len(wave) if wave else 0.0,
        "linear_fraction": shared / len(linear) if linear else 0.0,
        "high_overlap": bool(wave and shared / len(wave) >= 0.5),
        "note": "Direct name matches plus the public GIAB pair NA24385=HG002. No other aliases.",
    }


def parse_sv_row(line: str) -> dict | None:
    parts = line.strip().split("\t")
    if len(parts) < 4:
        return None
    chrom, pos_text, svtype, svlen_text = parts[0], parts[1], parts[2], parts[3]
    svlen = 0
    if svlen_text not in {"", "."}:
        try:
            svlen = int(svlen_text.split(",")[0])
        except ValueError:
            svlen = 0
    if svtype == "DEL" or svlen < 0:
        ref_len = 1 + abs(svlen)
        alt_len = 1
    else:
        ref_len = 1
        alt_len = 1 + abs(svlen)
    pos = int(pos_text)
    return {
        "chrom": chrom,
        "pos": pos,
        "svtype": svtype,
        "svlen": svlen,
        "ref_len": ref_len,
        "alt_len": alt_len,
        "start0": pos - 1,
        "end0": pos - 1 + (ref_len if ref_len > 1 else 1),
    }


def overlaps_window(site: dict, start: int, end: int) -> bool:
    # Public windows are 1-based inclusive.
    return site["pos"] <= end and site["end0"] + 1 >= start


def linear_allele(site: dict) -> Allele:
    if site["svtype"] == "DEL" or site["svlen"] < 0:
        return Allele(site["pos"], "N" * max(site["ref_len"] - 1, 1), "")
    return Allele(site["pos"], "N", "N" * max(site["alt_len"] - 1, 1))


def is_sv_scale(ref: str, alt: str) -> bool:
    return len(ref) != len(alt)


def graph_alleles(sites: list[dict]) -> tuple[list[Allele], list[Record]]:
    alleles: list[Allele] = []
    blocked: list[Record] = []
    for site in sites:
        ref = site.get("ref") or "N"
        alts = site.get("alt") or []
        if isinstance(alts, str):
            alts = [item for item in alts.split(",") if item]
        if not alts:
            continue
        for alt in alts:
            if "<" in ref or "<" in alt or alt in {".", "*"}:
                blocked.append(Record("incomparable", site["pos"], ref, alt, "graph"))
                continue
            if not is_sv_scale(ref, alt):
                blocked.append(Record("incomparable", site["pos"], ref, alt, "graph"))
                continue
            alleles.append(Allele(site["pos"], ref, alt))
    return alleles, blocked


def record_row(record: Record, extra: dict | None = None) -> dict:
    row = {
        "category": record.category,
        "pos": record.pos,
        "ref": record.ref if len(record.ref) <= 16 else f"N:{len(record.ref)}",
        "alt": record.alt if len(record.alt) <= 16 else f"N:{len(record.alt)}",
        "side": record.side,
    }
    if extra:
        row.update(extra)
    return row


def query_window(contig: str, start: int, end: int) -> list[dict]:
    left = max(1, start - LEFT_PAD)
    text = docker_bcftools(
        ["query", "-r", f"{contig}:{left}-{end}", "-f", "%CHROM\t%POS\t%INFO/SVTYPE\t%SVLEN\n", f"/vcf/{VCF_NAME}"],
        timeout=180,
    )
    sites = []
    for line in text.splitlines():
        site = parse_sv_row(line)
        if site and overlaps_window(site, start, end):
            sites.append(site)
    return sites


def verify_files() -> dict:
    vcf = RAW / VCF_NAME
    tbi = RAW / f"{VCF_NAME}.tbi"
    return {
        "vcf_bytes": vcf.stat().st_size if vcf.is_file() else None,
        "tbi_bytes": tbi.stat().st_size if tbi.is_file() else None,
        "vcf_matches_head": vcf.is_file() and vcf.stat().st_size == EXPECTED_VCF_BYTES,
        "tbi_matches_head": tbi.is_file() and tbi.stat().st_size == EXPECTED_TBI_BYTES,
        "path": str(vcf),
        "url": URL,
    }


def pooled_totals(windows: dict) -> dict[str, int]:
    pooled = {key: 0 for key in CATEGORIES}
    for item in windows.values():
        for key in CATEGORIES:
            pooled[key] += int(item["totals"][key])
    return pooled


def update_feasibility(overlap: dict, windows: dict, m1: dict) -> None:
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["gates"]["m1_train"] = bool(m1["open"])
    data["reconcile_counts"] = pooled_totals(windows)
    data["human_linear"] = {
        "source": "HGSVC3 GRCh38 SV insdel VCF",
        "method": "PAV (HGSVC2) on GRCh38, not Minigraph-Cactus",
        "overlap": overlap,
        "windows": {
            key: {
                "linear_sites": item["linear_sites"],
                "graph_sites": item["graph_sites"],
                "totals": item["totals"],
            }
            for key, item in windows.items()
        },
        "m1": m1,
    }
    data["generated_by_hgsvc3"] = "pipeline/hgsvc3.py"
    note = (
        "Human linear callset is HGSVC3 SV, method-independent of the MC wave VCF. "
        f"Shared samples {overlap['shared_count']}. "
        + (
            "m1_train is open."
            if m1["open"]
            else "m1_train stays closed: uncovered is not defined without alignments, and match/uncovered do not both reach 300."
        )
    )
    notes = []
    for item in data.get("notes") or []:
        if "Human linear callset is HGSVC3" in item:
            continue
        if "The wave VCF is not an independent linear callset, so m1_train stays closed." in item:
            item = item.replace(
                "The wave VCF is not an independent linear callset, so m1_train stays closed. ",
                "Independent linear calls are HGSVC3 SV; m1_train is written by pipeline/hgsvc3.py. ",
            )
        notes.append(item)
    data["notes"] = [note] + notes
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def patch_models(feasibility: dict) -> None:
    for path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        doc = json.loads(path.read_text(encoding="utf-8"))
        doc["gates"] = feasibility["gates"]
        path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    files = verify_files()
    if not files["vcf_matches_head"] or not files["tbi_matches_head"]:
        raise SystemExit(json.dumps({"error": "HGSVC3 size does not match HEAD", **files}, indent=2))
    header = docker_bcftools(["view", "-h", f"/vcf/{VCF_NAME}"], timeout=120)
    version = docker_bcftools(["--version"], timeout=60).splitlines()[0]
    linear_samples = parse_samples(header)
    wave = json.loads((ROOT / "results" / "human" / "wave_vcf_header.json").read_text(encoding="utf-8"))
    overlap = overlap_samples(wave["samples"], linear_samples)
    if overlap["shared_count"] == 0:
        raise SystemExit("No shared samples between HGSVC3 and the wave VCF.")
    if overlap["high_overlap"]:
        raise SystemExit("HGSVC3 samples overlap at least half of the wave VCF samples; stop and discuss.")
    counts = json.loads((ROOT / "results" / "human" / "wave_window_counts.json").read_text(encoding="utf-8"))
    window_stats = {}
    pooled_match = 0
    pooled_records = 0
    for window in counts["windows"]:
        region_id = window["id"]
        contig = window.get("matched_contig") or match_contig(wave.get("contigs") or [], window["chrom_config"])
        alleles = json.loads((ROOT / "results" / region_id / "alleles.json").read_text(encoding="utf-8"))
        linear_sites = query_window(contig, window["start"], window["end"]) if contig else []
        graph, blocked = graph_alleles(alleles.get("sites") or [])
        linear = [linear_allele(site) for site in linear_sites]
        records = [*blocked, *reconcile_events(graph, linear)]
        totals = Counter(record.category for record in records)
        for key in CATEGORIES:
            totals.setdefault(key, 0)
        pooled_match += int(totals["match"])
        pooled_records += len(records)
        compact_linear = [
            {key: site[key] for key in ("pos", "svtype", "svlen", "ref_len", "alt_len", "start0", "end0")}
            for site in linear_sites
        ]
        linear_doc = {
            "region_id": region_id,
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "generated_by": "pipeline/hgsvc3.py",
            "source": files["path"],
            "url": URL,
            "image": IMAGE,
            "bcftools": version,
            "note": "HGSVC3 PAV SV calls on GRCh38. Not Minigraph-Cactus. ALT sequences are not stored.",
            "chrom": window["chrom_config"],
            "contig": contig,
            "start": window["start"],
            "end": window["end"],
            "site_count": len(linear_sites),
            "sites": compact_linear,
        }
        (ROOT / "results" / region_id / "linear.json").write_text(json.dumps(linear_doc, indent=2) + "\n", encoding="utf-8")
        reason = (
            "Graph alleles are wave VCF sites from the same Minigraph-Cactus graph. "
            "Linear alleles are HGSVC3 SV insertion/deletion calls. "
            "Long alleles are compared by span, not by full sequence."
        )
        reconcile_doc = {
            "region_id": region_id,
            "status": "compared",
            "generated_by": "pipeline/hgsvc3.py",
            "graph_method": "wave VCF of hprc-v2.1-mc-grch38",
            "linear_method": "HGSVC3 PAV SV insdel on GRCh38",
            "reason": reason,
            "totals": {key: int(totals[key]) for key in CATEGORIES},
            "records": [record_row(record) for record in records],
        }
        if sum(reconcile_doc["totals"].values()) != len(reconcile_doc["records"]):
            raise SystemExit(f"{region_id}: category counts do not sum to records")
        (ROOT / "results" / region_id / "reconcile.json").write_text(json.dumps(reconcile_doc, indent=2) + "\n", encoding="utf-8")
        (ROOT / "web" / "public" / "regions" / f"{region_id}.reconcile.json").write_text(
            json.dumps(reconcile_doc, indent=2) + "\n", encoding="utf-8"
        )
        window_stats[region_id] = {
            "linear_sites": len(linear_sites),
            "graph_sites": len(alleles.get("sites") or []),
            "totals": reconcile_doc["totals"],
        }
        print(json.dumps({"id": region_id, **window_stats[region_id]["totals"], "linear_sites": len(linear_sites)}), flush=True)
    m1 = {
        "match": pooled_match,
        "uncovered": 0,
        "uncovered_defined": False,
        "open": False,
        "line": 300,
        "note": "Uncovered needs linear alignments covering the locus. A VCF-vs-VCF SV comparison does not provide that, so m1_train stays closed.",
    }
    overlap_doc = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/hgsvc3.py",
        "files": files,
        "bcftools": version,
        "source": "PAV (HGSVC2)",
        "reference": "hg38.no_alt.fa.gz",
        "overlap": overlap,
        "windows": window_stats,
        "m1": m1,
    }
    (ROOT / "results" / "human" / "hgsvc3_overlap.json").write_text(json.dumps(overlap_doc, indent=2) + "\n", encoding="utf-8")
    update_feasibility(overlap, window_stats, m1)
    feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
    patch_models(feasibility)
    print(json.dumps({"overlap": overlap, "m1": m1, "pooled_records": pooled_records}, indent=2), flush=True)


if __name__ == "__main__":
    main()
