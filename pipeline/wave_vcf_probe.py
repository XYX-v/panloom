"""Read the local HPRC wave VCF header and five public windows with bcftools in Docker."""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(r"E:\生物信息学\overnight_raw\hprc")
VCF_NAME = "hprc-v2.1-mc-grch38.wave.vcf.gz"
IMAGE = "quay.io/biocontainers/bcftools:1.21--h3a4d415_1"
HEADER_OUT = ROOT / "results" / "human" / "wave_vcf_header.json"
COUNTS_OUT = ROOT / "results" / "human" / "wave_window_counts.json"


def docker_bcftools(args: list[str], timeout: int = 120) -> str:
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


def parse_header(text: str) -> dict:
    contigs: list[str] = []
    formats: list[str] = []
    samples: list[str] = []
    fileformat = None
    for line in text.splitlines():
        if line.startswith("##fileformat="):
            fileformat = line.split("=", 1)[1]
        elif line.startswith("##contig=<ID="):
            contigs.append(line.split("ID=", 1)[1].split(",", 1)[0].rstrip(">"))
        elif line.startswith("##FORMAT=<ID="):
            formats.append(line.split("ID=", 1)[1].split(",", 1)[0])
        elif line.startswith("#CHROM"):
            samples = line.split("\t")[9:]
    return {
        "fileformat": fileformat,
        "contigs": contigs,
        "format_ids": formats,
        "samples": samples,
        "sample_count": len(samples),
    }


def match_contig(contigs: list[str], chrom: str) -> str | None:
    if chrom in contigs:
        return chrom
    suffix = f"#{chrom}"
    hits = [item for item in contigs if item == chrom or item.endswith(suffix)]
    if len(hits) == 1:
        return hits[0]
    if len(hits) > 1:
        return hits[0]
    return None


def window_stats(contig: str, start: int, end: int) -> dict:
    region = f"{contig}:{start}-{end}"
    rows = docker_bcftools(
        ["query", "-r", region, "-f", "%POS\t%ALT\t[%GT,]\n", f"/vcf/{VCF_NAME}"],
        timeout=300,
    ).splitlines()
    n = 0
    multi = 0
    gt_total = 0
    gt_missing = 0
    haplotype_slot_count = 0
    missing_haplotype_count = 0
    example_gt = None
    for row in rows:
        if not row.strip():
            continue
        n += 1
        parts = row.split("\t")
        alt = parts[1] if len(parts) > 1 else ""
        genotypes = parts[2] if len(parts) > 2 else ""
        if "," in alt:
            multi += 1
        for call in genotypes.rstrip(",").split(","):
            if not call:
                continue
            if example_gt is None:
                example_gt = call
            gt_total += 1
            alleles = call.replace("|", "/").split("/")
            haplotype_slot_count += len(alleles)
            missing_haplotype_count += sum(1 for part in alleles if part in {".", ""})
            if all(part in {".", ""} for part in alleles):
                gt_missing += 1
    return {
        "region": region,
        "site_count": n,
        "multiallelic_count": multi,
        "genotype_count": gt_total,
        "missing_genotype_count": gt_missing,
        "missing_genotype_fraction": (gt_missing / gt_total) if gt_total else None,
        "haplotype_slot_count": haplotype_slot_count,
        "missing_haplotype_count": missing_haplotype_count,
        "missing_haplotype_fraction": (missing_haplotype_count / haplotype_slot_count) if haplotype_slot_count else None,
        "example_gt": example_gt,
    }


def main() -> None:
    version = docker_bcftools(["--version"], timeout=60).splitlines()[0]
    header_text = docker_bcftools(["view", "-h", f"/vcf/{VCF_NAME}"], timeout=120)
    parsed = parse_header(header_text)
    header = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/wave_vcf_probe.py",
        "source": str(RAW / VCF_NAME),
        "image": IMAGE,
        "bcftools": version,
        "note": "Wave VCF is from the same Minigraph-Cactus graph. It is not an independent linear callset.",
        "fileformat": parsed["fileformat"],
        "sample_count": parsed["sample_count"],
        "samples": parsed["samples"],
        "format_ids": parsed["format_ids"],
        "contig_count": len(parsed["contigs"]),
        "contigs": parsed["contigs"],
        "contig_examples": parsed["contigs"][:8],
    }
    HEADER_OUT.parent.mkdir(parents=True, exist_ok=True)

    regions = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
    windows = []
    for item in regions:
        contig = match_contig(parsed["contigs"], item["chrom"])
        record = {
            "id": item["id"],
            "symbol": item["symbol"],
            "chrom_config": item["chrom"],
            "start": item["start"],
            "end": item["end"],
            "matched_contig": contig,
        }
        if contig is None:
            record["site_count"] = 0
            record["note"] = "no matching contig in the wave VCF header"
        else:
            record.update(window_stats(contig, item["start"], item["end"]))
        windows.append(record)
    counts = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/wave_vcf_probe.py",
        "source": str(RAW / VCF_NAME),
        "image": IMAGE,
        "bcftools": version,
        "windows": windows,
    }
    COUNTS_OUT.write_text(json.dumps(counts, indent=2) + "\n", encoding="utf-8")
    if windows:
        header["example_gt"] = windows[0].get("example_gt")
        header["matched_contig_c4"] = windows[0].get("matched_contig")
        header["contig_naming"] = "VCF contig is chrN, not the rGFA PanSN GRCh38#0#chrN"
    HEADER_OUT.write_text(json.dumps(header, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"header": str(HEADER_OUT), "counts": str(COUNTS_OUT), "sample_count": parsed["sample_count"]}, indent=2))


if __name__ == "__main__":
    main()
