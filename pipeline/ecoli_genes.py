"""Named-gene presence on the five downloaded E. coli GFFs.

A gene is present in a strain when the GFF has a gene record with that Name.
This is not sequence clustering and not a walk on a pangenome graph.
"""

from __future__ import annotations

import json
from pathlib import Path

from ecoli_download import parse_assemblies

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(r"E:\生物信息学\overnight_raw\ecoli")
CONFIG = ROOT / "config" / "ecoli.yaml"


def main() -> None:
    assemblies = parse_assemblies(CONFIG.read_text(encoding="utf-8"))
    names_by_strain: list[set[str]] = []
    strain_rows = []
    for item in assemblies:
        names = genes_in_gff(RAW / item["accession"] / "genomic.gff")
        names_by_strain.append(names)
        strain_rows.append(
            {
                "strain": item["strain"],
                "accession": item["accession"],
                "named_genes": len(names),
            }
        )
    universe = sorted(set().union(*names_by_strain))
    genes = []
    core = shell = cloud = 0
    for name in universe:
        present = [name in names for names in names_by_strain]
        count = sum(present)
        klass = "core" if count == len(assemblies) else "cloud" if count == 1 else "shell"
        if klass == "core":
            core += 1
        elif klass == "shell":
            shell += 1
        else:
            cloud += 1
        genes.append({"name": name, "present": present, "class": klass, "count": count})
    payload = {
        "kind": "ecoli-genes",
        "generated_by": "pipeline/ecoli_genes.py",
        "source": "NCBI Datasets genome FASTA+GFF for accessions in config/ecoli.yaml",
        "method": "A gene is present when the RefSeq GFF has a gene record with that Name. Names are not clustered by nucleotide identity. This is not a pangenome graph and not the training set for haplotype imputation.",
        "strains": strain_rows,
        "named_gene_count": len(universe),
        "core": core,
        "shell": shell,
        "cloud": cloud,
        "examples": [name for name in ("lacZ", "stx2A", "eae") if name in {gene["name"] for gene in genes}],
        "genes": genes,
    }
    if core + shell + cloud != len(universe):
        raise SystemExit("class counts do not cover the named genes")
    out = ROOT / "results" / "ecoli"
    out.mkdir(parents=True, exist_ok=True)
    (out / "pangenome.json").write_text(json.dumps(payload), encoding="utf-8")
    example_set = set(payload["examples"])
    public = {
        "kind": payload["kind"],
        "method": payload["method"],
        "strains": strain_rows,
        "named_gene_count": len(universe),
        "core": core,
        "shell": shell,
        "cloud": cloud,
        "examples": [
            {"name": gene["name"], "present": gene["present"], "class": gene["class"]}
            for gene in genes
            if gene["name"] in example_set
        ],
    }
    (ROOT / "web" / "public" / "regions" / "ecoli.json").write_text(json.dumps(public), encoding="utf-8")
    print(json.dumps({"named_gene_count": len(universe), "core": core, "shell": shell, "cloud": cloud, "strains": strain_rows}, ensure_ascii=False, indent=2))


def genes_in_gff(path: Path) -> set[str]:
    return set(gene_intervals(path))


def gene_intervals(path: Path) -> dict[str, dict]:
    found: dict[str, dict] = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 9 or parts[2] != "gene":
            continue
        attributes = parse_gff_attributes(parts[8])
        name = attributes.get("Name") or attributes.get("gene")
        if not name or name in found:
            continue
        found[name] = {"chrom": parts[0], "start": int(parts[3]), "end": int(parts[4])}
    return found


def parse_gff_attributes(field: str) -> dict[str, str]:
    parsed: dict[str, str] = {}
    for part in field.split(";"):
        if "=" not in part:
            continue
        key, value = part.split("=", 1)
        parsed[key] = value
    return parsed


if __name__ == "__main__":
    main()
