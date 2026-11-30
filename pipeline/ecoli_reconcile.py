"""Reconcile minigraph --call alleles with minimap2 alleles on K-12.

Human windows are written by pipeline/hgsvc3.py, not this module. The wave
VCF is not read here.
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from call_bed import alleles_from_call_bed
from cs_alleles import alleles_from_paf
from ecoli_download import fasta_name, parse_assemblies
from ecoli_graph import FASTA, WORK
from ecoli_linear import K12, REFERENCE
from reconcile import Allele, reconcile
from rgfa_cut import _meta

ROOT = Path(__file__).resolve().parents[1]
TARGET = "NC_000913.3"
CHROM = {
    "GCF_000005845.2": "NC_000913.3",
    "GCF_000008865.2": "NC_002695.2",
    "GCF_000007445.1": "NC_004431.1",
    "GCF_002007705.1": "NZ_CP019778.1",
    "GCF_000026345.1": "NC_011750.1",
}


def main() -> None:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    reference = load_fasta(WORK / REFERENCE)[TARGET]
    nodes, backbone = load_backbone(WORK / "ecoli.gfa")
    linear_manifest = json.loads((ROOT / "results" / "ecoli" / "linear_manifest.json").read_text(encoding="utf-8"))
    graph_manifest = json.loads((ROOT / "results" / "ecoli" / "graph_manifest.json").read_text(encoding="utf-8"))
    strains = []
    totals: Counter[str] = Counter()
    all_records: list[dict] = []
    for item in assemblies:
        accession = item["accession"]
        if accession == K12:
            continue
        name = FASTA.get(accession) or fasta_name(item)
        chrom = CHROM.get(accession) or fasta_chrom(WORK / name)
        graph = unique_alleles(
            keep_on_reference(
                reference,
                alleles_from_call_bed(WORK / f"{name}.call.bed", reference, nodes, backbone),
            )
        )
        linear_all = unique_alleles(
            keep_on_reference(
                reference,
                alleles_from_paf(WORK / f"{name}.k12.paf", TARGET, queries={chrom} if chrom else None),
            )
        )
        linear_snv = [allele for allele in linear_all if is_snv(allele)]
        linear = [allele for allele in linear_all if not is_snv(allele)]
        records = reconcile(reference, graph, linear)
        counts = Counter(record.category for record in records)
        totals.update(counts)
        compact = [compact_record(record, item["strain"]) for record in records]
        all_records.extend(compact)
        strains.append(
            {
                "strain": item["strain"],
                "accession": accession,
                "chrom": chrom,
                "graph_alleles": len(graph),
                "linear_alleles": len(linear),
                "linear_snv": len(linear_snv),
                "counts": {key: int(counts.get(key, 0)) for key in ("match", "graph_only", "linear_only", "allele_mismatch", "incomparable")},
            }
        )
    public_counts = {key: int(totals.get(key, 0)) for key in ("match", "graph_only", "linear_only", "allele_mismatch", "incomparable")}
    if sum(public_counts.values()) != len(all_records):
        raise SystemExit("ecoli reconcile counts do not sum to records")
    doc = {
        "region_id": "ecoli",
        "status": "compared",
        "reference": TARGET,
        "generated_by": "pipeline/ecoli_reconcile.py",
        "graph_method": "minigraph --call BED; reference-path calls dropped",
        "linear_method": linear_manifest["command"],
        "minigraph": graph_manifest["minigraph"],
        "minimap2": linear_manifest["minimap2"],
        "note": "Query assemblies versus K-12, two call methods. minigraph --call is graph-derived. minimap2 is the independent linear set. Single-base substitutions from cs tags are counted as linear_snv and not entered into reconcile, because --call is bubble scale. K-12 is the reference, not a query. Human windows are unchanged. Training gates stay closed until the script writes them.",
        "linear_snv_total": sum(row["linear_snv"] for row in strains),
        "linear_snv_note": "single-base substitutions from minimap2 cs; not reconciled",
        "totals": public_counts,
        "strains": strains,
        "records": all_records,
        "reason": "",
    }
    _write(ROOT / "results" / "ecoli" / "reconcile.json", doc)
    public = {
        "region_id": "ecoli",
        "status": "compared",
        "reference": TARGET,
        "minimap2": linear_manifest["minimap2"],
        "minigraph": graph_manifest["minigraph"],
        "linear_snv_total": doc["linear_snv_total"],
        "totals": public_counts,
        "strains": strains,
        "records": all_records,
        "reason": doc["note"],
    }
    _write(ROOT / "web" / "public" / "regions" / "ecoli.reconcile.json", public)
    print(json.dumps({"totals": public_counts, "n_records": len(all_records), "strains": [{row["strain"]: row["counts"] for row in strains}]}, indent=2))


def is_snv(allele: Allele) -> bool:
    return len(allele.ref) == 1 and len(allele.alt) == 1


def clip_seq(text: str) -> str:
    if len(text) <= 16:
        return text
    return f"N:{len(text)}"


def compact_record(record, strain: str) -> dict:
    return {
        "category": record.category,
        "pos": record.pos,
        "ref": clip_seq(record.ref),
        "alt": clip_seq(record.alt),
        "side": record.side,
        "strain": strain,
        "ref_len": len(record.ref),
        "alt_len": len(record.alt),
    }


def keep_on_reference(reference: str, alleles: list[Allele]) -> list[Allele]:
    kept: list[Allele] = []
    for allele in alleles:
        if allele.ref and reference[allele.pos - 1 : allele.pos - 1 + len(allele.ref)] != allele.ref:
            continue
        kept.append(allele)
    return kept


def unique_alleles(alleles: list[Allele]) -> list[Allele]:
    seen: set[tuple[int, str, str]] = set()
    unique: list[Allele] = []
    for allele in alleles:
        key = (allele.pos, allele.ref, allele.alt)
        if key in seen:
            continue
        seen.add(key)
        unique.append(allele)
    return unique


def fasta_chrom(path: Path) -> str | None:
    if not path.is_file():
        return None
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith(">"):
            return line[1:].split()[0]
    return None


def load_fasta(path: Path) -> dict[str, str]:
    seqs: dict[str, list[str]] = {}
    name = ""
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith(">"):
            name = line[1:].split()[0]
            seqs[name] = []
        elif name:
            seqs[name].append(line.strip().upper())
    return {key: "".join(chunks) for key, chunks in seqs.items()}


def load_backbone(path: Path) -> tuple[dict[str, dict], list[str]]:
    nodes: dict[str, dict] = {}
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if not line.startswith("S\t"):
                continue
            node = _meta(line)
            tab1 = line.find("\t")
            tab2 = line.find("\t", tab1 + 1)
            tab3 = line.find("\t", tab2 + 1)
            end = tab3 if tab3 >= 0 else len(line) - 1
            node["sequence"] = line[tab2 + 1 : end]
            nodes[node["id"]] = node
    backbone = [
        node_id
        for node_id, node in sorted(
            ((node_id, node) for node_id, node in nodes.items() if node.get("sr") == 0 and node.get("so") is not None),
            key=lambda item: (item[1]["so"], item[0]),
        )
    ]
    return nodes, backbone


def _write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
