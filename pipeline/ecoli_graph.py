"""Build an E. coli minigraph GFA in Docker and record walks.

K-12 is the rank-0 reference. The other four assemblies are added in the
order frozen in config/ecoli.yaml. minigraph runs only in Docker.
"""

from __future__ import annotations

import json
import os
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from ecoli_download import fasta_name, parse_assemblies

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(os.environ.get("PANLOOM_ECOLI", r"E:\生物信息学\overnight_raw\ecoli"))
WORK = RAW / "work"
IMAGE = "quay.io/biocontainers/minigraph:0.21--h577a1d6_3"
FASTA = {
    "GCF_000005845.2": "k12.fna",
    "GCF_000008865.2": "sakai.fna",
    "GCF_000007445.1": "cft073.fna",
    "GCF_002007705.1": "nctc86.fna",
    "GCF_000026345.1": "iai39.fna",
}


def main() -> None:
    gfa = WORK / "ecoli.gfa"
    if not gfa.exists():
        assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
        files = [f"/data/{fasta_name(item)}" for item in assemblies]
        run_docker(["minigraph", "-cxggs", "-t", "4", *files], stdout_path=gfa)
    version = docker_text(["minigraph", "--version"]).strip()
    calls = {}
    gafs = {}
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    fasta_files = {item["accession"]: fasta_name(item) for item in assemblies}
    for accession, name in fasta_files.items():
        bed = WORK / f"{name}.call.bed"
        if not bed.exists():
            run_docker(["minigraph", "-xasm", "--call", "/data/ecoli.gfa", f"/data/{name}"], stdout_path=bed)
        calls[accession] = str(bed)
        gaf = WORK / f"{name}.gaf"
        if not gaf.exists():
            run_docker(["minigraph", "-cxasm", "--vc", "-t", "4", "/data/ecoli.gfa", f"/data/{name}"], stdout_path=gaf)
        gafs[accession] = str(gaf)
    manifest = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/ecoli_graph.py",
        "image": IMAGE,
        "minigraph": version or "0.21",
        "command": "minigraph -cxggs -t 4 " + " ".join(fasta_files.values()),
        "align_command": "minigraph -cxasm --vc -t 4 ecoli.gfa sample.fna",
        "gfa": str(gfa),
        "calls": calls,
        "gafs": gafs,
        "fasta_contigs": {accession: fasta_contigs(WORK / name) for accession, name in fasta_files.items()},
        "gaf_filter": {"tp": "A:P", "min_mapq": 30},
        "note": "K-12 is the minigraph reference. Occupancy walks come from GAF paths of the same five assemblies that built the graph, so core/shell/cloud is a construction result. --call BED is kept only to compare. Sakai plasmids NC_002127.1 and NC_002128.1 are not in the graph. This is not pggb and not the haplotype imputation training set.",
    }
    out = ROOT / "results" / "ecoli"
    out.mkdir(parents=True, exist_ok=True)
    (out / "graph_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps({"gfa_bytes": gfa.stat().st_size, "minigraph": manifest["minigraph"]}, indent=2))


def run_docker(args: list[str], stdout_path: Path) -> None:
    command = ["docker", "run", "--rm", "-v", f"{WORK}:/data", IMAGE, *args]
    with stdout_path.open("w", encoding="utf-8", newline="\n") as handle:
        subprocess.run(command, stdout=handle, stderr=subprocess.PIPE, check=True, text=True)


def fasta_contigs(path: Path) -> list[str]:
    names = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith(">"):
            names.append(line[1:].split()[0])
    return names


def docker_text(args: list[str]) -> str:
    command = ["docker", "run", "--rm", IMAGE, *args]
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False)
    return result.stdout


if __name__ == "__main__":
    main()
