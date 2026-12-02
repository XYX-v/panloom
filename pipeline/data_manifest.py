"""Record local overnight_raw files that this repo actually used.

Sizes are from the filesystem. SHA-256 is left empty until it is computed.
Files that are not on disk are recorded as missing. Incomplete leftovers are
not listed.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import yaml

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
    {
        "id": "hgsvc3-sv-vcf",
        "path": RAW / "hgsvc3" / "variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz",
        "role": "HGSVC3 PAV SV calls on GRCh38; independent linear set for human windows",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz",
    },
    {
        "id": "hgsvc3-sv-tbi",
        "path": RAW / "hgsvc3" / "variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz.tbi",
        "role": "tabix for the HGSVC3 SV VCF",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz.tbi",
    },
    {
        "id": "giab-hg002-highconf-bed",
        "path": RAW / "giab" / "HG002_GRCh38_1_22_v4.2.1_benchmark_noinconsistent.bed",
        "role": "GIAB HG002 GRCh38 v4.2.1 high-confidence BED; coverage-callable intervals",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark_noinconsistent.bed",
    },
    {
        "id": "giab-hg002-smallvar-vcf",
        "path": RAW / "giab" / "HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz",
        "role": "GIAB HG002 GRCh38 v4.2.1 small-variant truth; HEAD then tabix slices only, full file not stored",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz",
    },
    {
        "id": "giab-hg002-smallvar-tbi",
        "path": RAW / "giab" / "HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz.tbi",
        "role": "tabix for the GIAB HG002 small-variant VCF; used for window slices",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz.tbi",
    },
]

def ecoli_accessions() -> list[str]:
    doc = yaml.safe_load((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    return [str(item["accession"]) for item in doc.get("assemblies") or [] if item.get("accession")]


HGSVC3_SNV = [
    {
        "id": "hgsvc3-snv-vcf",
        "path": RAW / "hgsvc3" / "variants_GRCh38_snv_snv_alt_HGSVC2024v1.0.vcf.gz",
        "role": "HGSVC3 PAV SNV calls on GRCh38; site-level linear set",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_snv_snv_alt_HGSVC2024v1.0.vcf.gz",
    },
    {
        "id": "hgsvc3-snv-tbi",
        "path": RAW / "hgsvc3" / "variants_GRCh38_snv_snv_alt_HGSVC2024v1.0.vcf.gz.tbi",
        "role": "tabix for the HGSVC3 SNV VCF",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_snv_snv_alt_HGSVC2024v1.0.vcf.gz.tbi",
    },
    {
        "id": "hgsvc3-indel-vcf",
        "path": RAW / "hgsvc3" / "variants_GRCh38_indel_insdel_alt_HGSVC2024v1.0.vcf.gz",
        "role": "HGSVC3 PAV indel calls on GRCh38; site-level linear set",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_indel_insdel_alt_HGSVC2024v1.0.vcf.gz",
    },
    {
        "id": "hgsvc3-indel-tbi",
        "path": RAW / "hgsvc3" / "variants_GRCh38_indel_insdel_alt_HGSVC2024v1.0.vcf.gz.tbi",
        "role": "tabix for the HGSVC3 indel VCF",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_indel_insdel_alt_HGSVC2024v1.0.vcf.gz.tbi",
    },
]


def main() -> None:
    files = [_stat(item) for item in FILES]
    files.extend(_stat(item) for item in HGSVC3_SNV)
    files.append(
        _optional(
            RAW / "hprc" / "hprc-v2.1-mc-grch38.gbz",
            "hprc-gbz",
            "MC GRCh38 haplotype GBZ; walks only, never invented from the SV rGFA",
            "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.gbz",
        )
    )
    for accession in ecoli_accessions():
        files.append(
            _optional(
                RAW / "ecoli" / accession / "ncbi_dataset.zip",
                f"ecoli-{accession}",
                f"NCBI Datasets zip for {accession}",
            )
        )
    files.append(_optional(RAW / "ecoli" / "work" / "ecoli.gfa", "ecoli-gfa", "minigraph rGFA for the assemblies in config/ecoli.yaml"))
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
        "sha256": _sha256(path) if path.is_file() else None,
    }


def _optional(path: Path, ident: str, role: str, url: str | None = None) -> dict:
    return {
        "id": ident,
        "path": str(path),
        "role": role,
        "url": url,
        "bytes": path.stat().st_size if path.is_file() else None,
        "present": path.is_file(),
        "sha256": _sha256(path) if path.is_file() else None,
    }


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(8 << 20)
            if not chunk:
                break
            digest.update(chunk)
    hexdigest = digest.hexdigest()
    print(json.dumps({"event": "sha256", "name": path.name, "sha256": hexdigest}), flush=True)
    return hexdigest


if __name__ == "__main__":
    main()
