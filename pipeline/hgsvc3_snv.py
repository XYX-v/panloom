"""Site-level reconcile: wave VCF SNPs/indels vs HGSVC3 SNV+indel VCFs.

This is an explicit task change from bubble-scale M1. Labels follow spec §8A:
positive = graph_only or allele_mismatch; negative = match; incomparable dropped.
Uncovered stays undefined (no alignments). Files are not Minigraph-Cactus.
"""

from __future__ import annotations

import json
import ssl
import subprocess
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from event_reconcile import reconcile_events
from hgsvc3 import CATEGORIES, overlap_samples, patch_models, record_row
from reconcile import Allele, Record
from wave_vcf_probe import IMAGE, match_contig

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(r"E:\生物信息学\overnight_raw\hgsvc3")
BASE = "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38"
FILES = (
    {
        "id": "snv",
        "name": "variants_GRCh38_snv_snv_alt_HGSVC2024v1.0.vcf.gz",
        "bytes": 527002149,
        "tbi_bytes": 2196145,
    },
    {
        "id": "indel",
        "name": "variants_GRCh38_indel_insdel_alt_HGSVC2024v1.0.vcf.gz",
        "bytes": 195425064,
        "tbi_bytes": 1753586,
    },
)
LINE = 300
UA = "PanLoom/0.1 (research teaching; local course project)"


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
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=timeout, check=False)
    if result.returncode != 0:
        raise SystemExit(result.stderr or result.stdout or f"docker exited {result.returncode}")
    return result.stdout


def fetch(url: str, dest: Path, expected: int) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size == expected:
        print(json.dumps({"event": "have", "name": dest.name, "bytes": expected}), flush=True)
        return
    part = dest.with_name(dest.name + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    ctx = ssl.create_default_context()
    print(json.dumps({"event": "download", "name": dest.name, "url": url, "expected": expected}), flush=True)
    written = 0
    with urllib.request.urlopen(request, timeout=600, context=ctx) as response, part.open("wb") as handle:
        while True:
            chunk = response.read(8 << 20)
            if not chunk:
                break
            handle.write(chunk)
            written += len(chunk)
            print(json.dumps({"event": "progress", "name": dest.name, "bytes": written}), flush=True)
    if written != expected:
        raise SystemExit(f"{dest.name} size {written} != HEAD {expected}")
    part.replace(dest)


def download() -> dict:
    written = []
    for item in FILES:
        vcf = RAW / item["name"]
        tbi = RAW / f"{item['name']}.tbi"
        fetch(f"{BASE}/{item['name']}", vcf, item["bytes"])
        fetch(f"{BASE}/{item['name']}.tbi", tbi, item["tbi_bytes"])
        written.append({"id": item["id"], "vcf_bytes": vcf.stat().st_size, "tbi_bytes": tbi.stat().st_size})
    return {"files": written, "url_base": BASE}


def graph_alleles(sites: list[dict]) -> tuple[list[Allele], list[Record]]:
    alleles: list[Allele] = []
    blocked: list[Record] = []
    for site in sites:
        ref = site.get("ref") or "N"
        alts = site.get("alt") or []
        if isinstance(alts, str):
            alts = [part for part in alts.split(",") if part]
        for alt in alts:
            if "<" in ref or "<" in alt or alt in {".", "*"}:
                blocked.append(Record("incomparable", site["pos"], ref, alt, "graph"))
                continue
            alleles.append(Allele(site["pos"], ref, alt))
    return alleles, blocked


def query_window(name: str, contig: str, start: int, end: int) -> list[Allele]:
    text = docker_bcftools(
        ["query", "-r", f"{contig}:{start}-{end}", "-f", "%POS\t%REF\t%ALT\n", f"/vcf/{name}"],
        timeout=300,
    )
    out: list[Allele] = []
    for line in text.splitlines():
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        pos = int(parts[0])
        ref = parts[1]
        for alt in parts[2].split(","):
            if not alt or "<" in alt:
                continue
            out.append(Allele(pos, ref, alt))
    return out


def compact_allele(allele: Allele) -> dict:
    return {
        "pos": allele.pos,
        "ref": allele.ref if len(allele.ref) <= 16 else f"N:{len(allele.ref)}",
        "alt": allele.alt if len(allele.alt) <= 16 else f"N:{len(allele.alt)}",
    }


def m1_from_totals(totals: dict) -> dict:
    positive = int(totals["graph_only"]) + int(totals["allele_mismatch"])
    negative = int(totals["match"])
    open_gate = positive >= LINE and negative >= LINE
    return {
        "unit": "wave_site",
        "task_change": "M1 labels are wave VCF sites versus HGSVC3 SNV/indel, not SV bubbles. Spec 8A positive=graph_only|allele_mismatch, negative=match.",
        "positive": positive,
        "negative": negative,
        "uncovered": 0,
        "uncovered_defined": False,
        "open": open_gate,
        "line": LINE,
        "note": (
            "m1_train open at site level."
            if open_gate
            else "m1_train stays closed: site-level match/positive did not both reach 300, or uncovered remains undefined."
        ),
    }


def update_feasibility(overlap: dict, windows: dict, m1: dict, pooled: dict) -> None:
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["gates"]["m1_train"] = bool(m1["open"])
    data["reconcile_counts"] = pooled
    data["human_linear"] = {
        "source": "HGSVC3 GRCh38 SNV + indel VCF",
        "method": "PAV (HGSVC2) on GRCh38, not Minigraph-Cactus",
        "unit": "wave_site",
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
        "sv_scale_kept_in": "results/human/hgsvc3_overlap.json",
    }
    data["generated_by_hgsvc3_snv"] = "pipeline/hgsvc3_snv.py"
    note = (
        "Human linear callset for M1 is HGSVC3 SNV/indel at wave-site scale (task change). "
        f"Shared samples {overlap['shared_count']}. "
        + ("m1_train is open." if m1["open"] else "m1_train stays closed.")
    )
    notes = [note]
    for item in data.get("notes") or []:
        if "Human linear callset is HGSVC3" in item or "Human linear callset for M1" in item:
            continue
        notes.append(item)
    data["notes"] = notes
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    files = download()
    header = docker_bcftools(["view", "-h", f"/vcf/{FILES[0]['name']}"], timeout=120)
    version = docker_bcftools(["--version"], timeout=60).splitlines()[0]
    linear_samples = []
    for line in header.splitlines():
        if line.startswith("#CHROM"):
            linear_samples = line.split("\t")[9:]
            break
    wave = json.loads((ROOT / "results" / "human" / "wave_vcf_header.json").read_text(encoding="utf-8"))
    overlap = overlap_samples(wave["samples"], linear_samples)
    if overlap["shared_count"] == 0:
        raise SystemExit("No shared samples between HGSVC3 SNV and the wave VCF.")
    if overlap["high_overlap"]:
        raise SystemExit("HGSVC3 samples overlap at least half of the wave VCF samples; stop and discuss.")
    counts = json.loads((ROOT / "results" / "human" / "wave_window_counts.json").read_text(encoding="utf-8"))
    window_stats = {}
    pooled = {key: 0 for key in CATEGORIES}
    for window in counts["windows"]:
        region_id = window["id"]
        contig = window.get("matched_contig") or match_contig(wave.get("contigs") or [], window["chrom_config"])
        alleles = json.loads((ROOT / "results" / region_id / "alleles.json").read_text(encoding="utf-8"))
        graph, blocked = graph_alleles(alleles.get("sites") or [])
        linear: list[Allele] = []
        if contig:
            for item in FILES:
                linear.extend(query_window(item["name"], contig, window["start"], window["end"]))
        records = [*blocked, *reconcile_events(graph, linear)]
        totals = Counter(record.category for record in records)
        for key in CATEGORIES:
            totals.setdefault(key, 0)
            pooled[key] += int(totals[key])
        linear_doc = {
            "region_id": region_id,
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "generated_by": "pipeline/hgsvc3_snv.py",
            "source": str(RAW),
            "url_base": BASE,
            "image": IMAGE,
            "bcftools": version,
            "note": "HGSVC3 PAV SNV/indel on GRCh38. Not Minigraph-Cactus. ALT sequences longer than 16 are clipped.",
            "chrom": window["chrom_config"],
            "contig": contig,
            "start": window["start"],
            "end": window["end"],
            "site_count": len(linear),
            "sites": [compact_allele(item) for item in linear[:500]],
            "sites_clipped": max(0, len(linear) - 500),
        }
        (ROOT / "results" / region_id / "linear.json").write_text(json.dumps(linear_doc, indent=2) + "\n", encoding="utf-8")
        reason = (
            "Graph alleles are wave VCF sites from the same Minigraph-Cactus graph. "
            "Linear alleles are HGSVC3 SNV and indel calls. M1 is site-level, not bubble-level."
        )
        reconcile_doc = {
            "region_id": region_id,
            "status": "compared",
            "generated_by": "pipeline/hgsvc3_snv.py",
            "graph_method": "wave VCF of hprc-v2.1-mc-grch38",
            "linear_method": "HGSVC3 PAV SNV+indel on GRCh38",
            "unit": "wave_site",
            "reason": reason,
            "totals": {key: int(totals[key]) for key in CATEGORIES},
            "records": [record_row(record) for record in records[:400]],
            "records_clipped": max(0, len(records) - 400),
            "n_records": len(records),
        }
        if sum(reconcile_doc["totals"].values()) != len(records):
            raise SystemExit(f"{region_id}: category counts do not sum to records")
        (ROOT / "results" / region_id / "reconcile.json").write_text(json.dumps(reconcile_doc, indent=2) + "\n", encoding="utf-8")
        public = dict(reconcile_doc)
        public["records"] = [record_row(record) for record in records]
        public["records_clipped"] = 0
        public["records_listed"] = len(records)
        (ROOT / "web" / "public" / "regions" / f"{region_id}.reconcile.json").write_text(
            json.dumps(public, separators=(",", ":")) + "\n", encoding="utf-8"
        )
        window_stats[region_id] = {
            "linear_sites": len(linear),
            "graph_sites": len(alleles.get("sites") or []),
            "totals": reconcile_doc["totals"],
            "n_records": len(records),
        }
        print(json.dumps({"id": region_id, **window_stats[region_id]["totals"], "linear_sites": len(linear)}), flush=True)
    m1 = m1_from_totals(pooled)
    overlap_doc = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/hgsvc3_snv.py",
        "files": files,
        "bcftools": version,
        "source": "PAV (HGSVC2) SNV+indel",
        "reference": "hg38.no_alt.fa.gz",
        "overlap": overlap,
        "windows": window_stats,
        "pooled": pooled,
        "m1": m1,
        "sv_scale": "results/human/hgsvc3_overlap.json still holds the earlier SV-vs-wave comparison",
    }
    (ROOT / "results" / "human" / "hgsvc3_snv.json").write_text(json.dumps(overlap_doc, indent=2) + "\n", encoding="utf-8")
    update_feasibility(overlap, window_stats, m1, pooled)
    feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
    patch_models(feasibility)
    print(json.dumps({"overlap": overlap, "m1": m1, "pooled": pooled, "download": files}, indent=2), flush=True)
    if m1["open"] and not m1["uncovered_defined"]:
        print("Gate uses spec 8A match vs graph_only|allele_mismatch at site level. Uncovered is still undefined.")


if __name__ == "__main__":
    main()
