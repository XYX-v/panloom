"""HEAD remote files used by plan-v2 stage A3. Does not download bodies."""

from __future__ import annotations

import json
import ssl
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "human" / "remote_probe.json"

URLS = [
    {
        "id": "mc-gbz-db",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.gbz.db",
        "role": "gbz-base random-access index for the MC GRCh38 graph",
    },
    {
        "id": "mc-gbz",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.gbz",
        "role": "MC GRCh38 haplotype GBZ; start-pack forbids downloading this onto the local machine",
    },
    {
        "id": "impg-paf-grch38",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/impg/pafs/hprc465vsgrch38.aln.paf.gz",
        "role": "all haplotypes vs GRCh38 PAF from IMPG, not Minigraph-Cactus",
    },
    {
        "id": "impg-paf-grch38-gzi",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/impg/pafs/hprc465vsgrch38.aln.paf.gz.gzi",
        "role": "gzip index for the IMPG PAF, if present",
    },
    {
        "id": "impg-paf-grch38-tbi",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/impg/pafs/hprc465vsgrch38.aln.paf.gz.tbi",
        "role": "tabix for the IMPG PAF, if present",
    },
    {
        "id": "impg-paf-grch38-tai",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/impg/pafs/hprc465vsgrch38.aln.paf.gz.tai",
        "role": "taffy-style index for the IMPG PAF, if present",
    },
    {
        "id": "mc-l95-vcf",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.L95.vcf.gz",
        "role": "L95 VCF from the same MC graph; not an independent linear callset",
    },
    {
        "id": "mc-l95-tbi",
        "url": "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.L95.vcf.gz.tbi",
        "role": "tabix for the L95 VCF",
    },
    {
        "id": "hgsvc3-sv-vcf",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz",
        "role": "HGSVC3 GRCh38 insertion/deletion SV VCF; candidate independent linear set",
    },
    {
        "id": "hgsvc3-sv-tbi",
        "url": "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz.tbi",
        "role": "tabix for the HGSVC3 SV VCF",
    },
    {
        "id": "giab-hg002-sv",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NIST_SV_v0.6/HG002_SVs_Tier1_v0.6.vcf.gz",
        "role": "GIAB HG002 Tier1 SV VCF; candidate independent linear set, one sample",
    },
    {
        "id": "giab-hg002-sv-tbi",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NIST_SV_v0.6/HG002_SVs_Tier1_v0.6.vcf.gz.tbi",
        "role": "tabix for the GIAB HG002 SV VCF",
    },
    {
        "id": "giab-hg002-highconf-bed",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark_noinconsistent.bed",
        "role": "GIAB HG002 GRCh38 v4.2.1 high-confidence BED; defines where a linear method may be judged",
    },
    {
        "id": "giab-hg002-highconf-readme",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/README_v4.2.1.txt",
        "role": "GIAB v4.2.1 README",
    },
    {
        "id": "giab-hg002-smallvar-vcf",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz",
        "role": "GIAB HG002 GRCh38 v4.2.1 small-variant benchmark VCF; truth labels for HG002 self-recall",
    },
    {
        "id": "giab-hg002-smallvar-tbi",
        "url": "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz.tbi",
        "role": "tabix for the GIAB HG002 GRCh38 v4.2.1 small-variant VCF",
    },
]


def head(url: str) -> dict:
    request = urllib.request.Request(url, method="HEAD")
    context = ssl.create_default_context()
    try:
        with urllib.request.urlopen(request, timeout=40, context=context) as response:
            headers = {key.lower(): value for key, value in response.headers.items()}
            length = headers.get("content-length")
            return {
                "status": int(response.status),
                "bytes": int(length) if length and length.isdigit() else None,
                "accept_ranges": headers.get("accept-ranges"),
                "error": None,
            }
    except urllib.error.HTTPError as error:
        return {
            "status": int(error.code),
            "bytes": None,
            "accept_ranges": None,
            "error": f"HTTP {error.code}",
        }
    except Exception as error:  # noqa: BLE001 — probe must record the failure
        return {
            "status": None,
            "bytes": None,
            "accept_ranges": None,
            "error": str(error),
        }


def main() -> None:
    files = []
    for item in URLS:
        probe = head(item["url"])
        files.append({**item, **probe, "present": probe["status"] == 200})
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/remote_probe.py",
        "method": "HTTP HEAD only. Bodies were not downloaded.",
        "files": files,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"wrote": str(OUT), "ok": sum(1 for item in files if item["present"]), "n": len(files)}, indent=2))


if __name__ == "__main__":
    main()
