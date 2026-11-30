"""Align the four non-reference E. coli chromosomes to K-12 with minimap2.

minimap2 runs only in Docker. PAF files stay in overnight_raw. This is the
independent linear callset: same assemblies, not minigraph --call, not the
human wave VCF.
"""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from ecoli_download import fasta_name, parse_assemblies
from ecoli_graph import FASTA, WORK

ROOT = Path(__file__).resolve().parents[1]
IMAGE = "quay.io/biocontainers/minimap2:2.28--h577a1d6_4"
REFERENCE = "k12.fna"
K12 = "GCF_000005845.2"


def main() -> None:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    version = docker_text(["minimap2", "--version"]).strip().splitlines()[0]
    pafs = {}
    for item in assemblies:
        accession = item["accession"]
        if accession == K12:
            continue
        name = FASTA.get(accession) or fasta_name(item)
        paf = WORK / f"{name}.k12.paf"
        if not paf.exists():
            run_docker(
                ["minimap2", "-cx", "asm5", "--cs", "-t", "4", f"/data/{REFERENCE}", f"/data/{name}"],
                stdout_path=paf,
            )
        pafs[accession] = str(paf)
    manifest = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/ecoli_linear.py",
        "image": IMAGE,
        "minimap2": version,
        "command": "minimap2 -cx asm5 --cs -t 4 k12.fna sample.fna",
        "reference": str(WORK / REFERENCE),
        "reference_accession": K12,
        "pafs": pafs,
        "note": "Linear variants are minimap2 alignments of the same four assemblies onto K-12. This is not minigraph --call and not the HPRC wave VCF. Sakai plasmids may appear in the PAF and are dropped when alleles are parsed.",
    }
    out = ROOT / "results" / "ecoli"
    out.mkdir(parents=True, exist_ok=True)
    (out / "linear_manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"minimap2": version, "pafs": {key: Path(value).stat().st_size for key, value in pafs.items()}}, indent=2))


def run_docker(args: list[str], stdout_path: Path) -> None:
    command = ["docker", "run", "--rm", "-v", f"{WORK}:/data", IMAGE, *args]
    with stdout_path.open("w", encoding="utf-8", newline="\n") as handle:
        result = subprocess.run(command, stdout=handle, stderr=subprocess.PIPE, text=True)
    if result.returncode != 0:
        stdout_path.unlink(missing_ok=True)
        raise SystemExit(result.stderr or f"docker exited {result.returncode}")


def docker_text(args: list[str]) -> str:
    command = ["docker", "run", "--rm", IMAGE, *args]
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False)
    return result.stdout


if __name__ == "__main__":
    main()
