"""Record local overnight_raw files that this repo actually used.

Sizes are from the filesystem. SHA-256 is left empty until it is computed.
Files that are not on disk are recorded as missing. Incomplete leftovers are
not listed.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(r"E:\生物信息学\overnight_raw")

FILES = [
    {
        "id": "hprc-sv-gfa",
        "path": RAW / "hprc" / "hprc-v2.1-mc-grch38.sv.gfa.gz",
        "role": "human SV rGFA used for the five window cuts",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.sv.gfa.gz",
    },
    {
        "id": "hprc-wave-vcf",
        "path": RAW / "hprc" / "hprc-v2.1-mc-grch38.wave.vcf.gz",
        "role": "wave VCF from the same Minigraph-Cactus build; not used as an independent linear callset",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.wave.vcf.gz",
    },
    {
        "id": "hprc-wave-tbi",
        "path": RAW / "hprc" / "hprc-v2.1-mc-grch38.wave.vcf.gz.tbi",
        "role": "tabix for the wave VCF",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.wave.vcf.gz.tbi",
    },
    {
        "id": "gencode-v47",
        "path": RAW / "gencode" / "gencode.v47.annotation.gtf.gz",
        "role": "GENCODE v47 genes mapped onto the five windows",
        "url": "https://ftp.ebi.ac.uk/pub/databases/gencode/Gencode_human/release_47/gencode.v47.annotation.gtf.gz",
    },
]

ECOLI = [
    "GCF_000005845.2",
    "GCF_000008865.2",
    "GCF_000007445.1",
    "GCF_002007705.1",
    "GCF_000026345.1",
]


def main() -> None:
    files = [_stat(item) for item in FILES]
    for accession in ECOLI:
        files.append(
            _optional(
                RAW / "ecoli" / accession / "ncbi_dataset.zip",
                f"ecoli-{accession}",
                f"NCBI Datasets zip for {accession}",
            )
        )
    files.append(_optional(RAW / "ecoli" / "work" / "ecoli.gfa", "ecoli-gfa", "minigraph rGFA for the five assemblies"))
    files.append(_optional(RAW / "ecoli" / "work" / "k12.fna", "ecoli-k12-fasta", "K-12 chromosome used as the linear reference"))
    for name, ident in (
        ("sakai.fna.k12.paf", "ecoli-paf-sakai"),
        ("cft073.fna.k12.paf", "ecoli-paf-cft073"),
        ("nctc86.fna.k12.paf", "ecoli-paf-nctc86"),
        ("iai39.fna.k12.paf", "ecoli-paf-iai39"),
    ):
        files.append(_optional(RAW / "ecoli" / "work" / name, ident, "minimap2 PAF of this chromosome onto K-12"))
    doc = {
        "generated_by": "pipeline/data_manifest.py",
        "note": "These files stay in overnight_raw. They are not in git. Sizes are from this machine.",
        "files": files,
    }
    (ROOT / "DATA_MANIFEST.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _stat(item: dict) -> dict:
    path: Path = item["path"]
    return {
        "id": item["id"],
        "path": str(path),
        "role": item["role"],
        "url": item.get("url"),
        "bytes": path.stat().st_size if path.is_file() else None,
        "present": path.is_file(),
        "sha256": None,
    }


def _optional(path: Path, ident: str, role: str) -> dict:
    return {
        "id": ident,
        "path": str(path),
        "role": role,
        "url": None,
        "bytes": path.stat().st_size if path.is_file() else None,
        "present": path.is_file(),
        "sha256": None,
    }


if __name__ == "__main__":
    main()
