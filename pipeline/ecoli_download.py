"""Download the five frozen E. coli assemblies from NCBI Datasets.

The URL is the Datasets v2 genome download keyed only by the accession in
config/ecoli.yaml. This is genome FASTA and GFF, not reads. Files land in
overnight_raw/ecoli, not in the product git tree.
"""

from __future__ import annotations

import hashlib
import json
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config" / "ecoli.yaml"
RAW = Path(r"E:\生物信息学\overnight_raw\ecoli")
API = "https://api.ncbi.nlm.nih.gov/datasets/v2/genome/accession/{accession}/download?include_annotation_type=GENOME_FASTA&include_annotation_type=GENOME_GFF"
UA = "PanLoom/0.1 (research teaching; local course project)"


def main() -> None:
    assemblies = parse_assemblies(CONFIG.read_text(encoding="utf-8"))
    RAW.mkdir(parents=True, exist_ok=True)
    written = []
    for item in assemblies:
        record = fetch_one(item)
        written.append(record)
        mark_downloaded(item["accession"])
    print(json.dumps(written, ensure_ascii=False, indent=2))


def fetch_one(item: dict) -> dict:
    accession = item["accession"]
    url = API.format(accession=accession)
    dest = RAW / accession
    dest.mkdir(parents=True, exist_ok=True)
    zip_path = dest / "ncbi_dataset.zip"
    if not zip_path.exists():
        request = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(request, timeout=120) as response:
            zip_path.write_bytes(response.read())
    fasta, gff = extract_zip(zip_path, dest)
    return {
        "strain": item["strain"],
        "accession": accession,
        "url": url,
        "zip_sha256": sha256(zip_path),
        "fasta": str(fasta),
        "gff": str(gff),
    }


def extract_zip(zip_path: Path, dest: Path) -> tuple[Path, Path]:
    fasta: Path | None = None
    gff: Path | None = None
    with zipfile.ZipFile(zip_path) as archive:
        for name in archive.namelist():
            lower = name.lower()
            if lower.endswith(".fna") or lower.endswith(".fa"):
                fasta = dest / "genomic.fna"
                fasta.write_bytes(archive.read(name))
            elif lower.endswith(".gff") or lower.endswith(".gff3"):
                gff = dest / "genomic.gff"
                gff.write_bytes(archive.read(name))
    if fasta is None or gff is None:
        raise SystemExit(f"{zip_path} did not contain both FASTA and GFF")
    return fasta, gff


def parse_assemblies(text: str) -> list[dict]:
    found: list[dict] = []
    current: dict | None = None
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("- strain:"):
            if current:
                found.append(current)
            current = {"strain": stripped.split(":", 1)[1].strip()}
        elif current is not None and ":" in stripped and not stripped.startswith("#"):
            key, value = stripped.split(":", 1)
            current[key.strip()] = value.strip()
    if current:
        found.append(current)
    if len(found) != 5:
        raise SystemExit(f"expected 5 assemblies, got {len(found)}")
    return found


def mark_downloaded(accession: str) -> None:
    parts = CONFIG.read_text(encoding="utf-8").split("\n")
    inside = False
    for index, line in enumerate(parts):
        if line.strip() == f"accession: {accession}":
            inside = True
        elif inside and line.strip().startswith("- strain:"):
            inside = False
        elif inside and line.strip().startswith("status:"):
            parts[index] = line.replace("not_downloaded", "downloaded")
            inside = False
    CONFIG.write_text("\n".join(parts), encoding="utf-8")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(8 << 20)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


if __name__ == "__main__":
    main()
