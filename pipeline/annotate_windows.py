"""Write bubbles, genes, reconcile stubs, and feasibility for every cut window."""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

from alleles import call_matrix
from bubbles import find_bubbles
from extract_regions import parse_regions

ROOT = Path(__file__).resolve().parents[1]
GTF = Path(r"E:\生物信息学\overnight_raw\gencode\gencode.v47.annotation.gtf.gz")


def _is_wave_alleles(path: Path) -> bool:
    if not path.is_file():
        return False
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("generated_by") == "pipeline/wave_alleles.py" and "site_count" in doc


def _is_compared(path: Path) -> bool:
    if not path.is_file():
        return False
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("status") == "compared"


def _feasibility_locked() -> bool:
    path = ROOT / "results" / "ml_feasibility.json"
    if not path.is_file():
        return False
    doc = json.loads(path.read_text(encoding="utf-8"))
    return bool(doc.get("wave") or doc.get("generated_by_wave") or (doc.get("gates") or {}).get("m2_train"))


def main() -> None:
    requested = [arg for arg in sys.argv[1:] if not arg.startswith("-")]
    regions = [region for region in parse_regions((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8")) if region["status"] == "extracted"]
    if requested:
        regions = [region for region in regions if region["id"] in requested]
    graphs = {
        region["id"]: json.loads((ROOT / "results" / region["id"] / "graph.json").read_text(encoding="utf-8"))
        for region in regions
    }
    genes_by_region = genes_for_windows(regions, graphs)
    summaries = []
    for region in regions:
        graph = graphs[region["id"]]
        bubbles = find_bubbles(graph["nodes"], graph["edges"])
        genes = genes_by_region[region["id"]]
        for bubble in bubbles:
            bubble["genes"] = [
                gene["symbol"]
                for gene in genes
                if bubble["start"] < gene["end"] and gene["start"] - 1 < bubble["end"]
            ]
        bubble_doc = {
            "region_id": region["id"],
            "source": f"results/{region['id']}/graph.json",
            "generated_by": "pipeline/annotate_windows.py",
            "bubbles": bubbles,
        }
        gene_doc = {
            "region_id": region["id"],
            "source": "gencode.v47.annotation.gtf.gz",
            "reference": "GRCh38",
            "chrom": region["chrom"],
            "start": region["start"],
            "end": region["end"],
            "generated_by": "pipeline/annotate_windows.py",
            "note": "These genes are the GENCODE annotation on the reference interval. This cut has no haplotype walks, so copy number per haplotype is not computed.",
            "genes": genes,
        }
        reconcile_doc = {
            "region_id": region["id"],
            "status": "not_compared",
            "records": [],
            "generated_by": "pipeline/annotate_windows.py",
            "reason": "No independent linear callset is available. The wave VCF is derived from the same Minigraph-Cactus graph and is not used as a linear result.",
        }
        member_lengths = [bubble["member_bp"] for bubble in bubbles]
        spans = [bubble["end"] - bubble["start"] for bubble in bubbles]
        summary = {
            "bubbles": {
                "total": len(bubbles),
                "two_ended": sum(1 for bubble in bubbles if bubble["kind"] == "bubble"),
                "tips": sum(1 for bubble in bubbles if bubble["kind"] == "tip"),
                "nested": sum(1 for bubble in bubbles if bubble["parent"]),
                "member_bp_min": min(member_lengths) if member_lengths else 0,
                "member_bp_max": max(member_lengths) if member_lengths else 0,
                "reference_span_min": min(spans) if spans else 0,
                "reference_span_max": max(spans) if spans else 0,
            },
            "haplotypes_in_cut": len(graph["paths"]),
            "individuals_in_cut": 0,
            "genes_on_reference": len(genes),
        }
        walks = {path["name"]: path["nodes"] for path in graph.get("paths", [])}
        allele_doc = {
            "region_id": region["id"],
            "haplotypes": list(walks),
            "cells": call_matrix(bubbles, walks),
            "generated_by": "pipeline/annotate_windows.py",
            "note": "A missing walk stays unknown. It is not filled with the reference allele. The SV rGFA cut has no walks, so this matrix has no rows.",
        }
        _write(ROOT / "results" / region["id"] / "bubbles.json", bubble_doc)
        _write(ROOT / "results" / region["id"] / "genes.json", gene_doc)
        _write(ROOT / "web" / "public" / "regions" / f"{region['id']}.genes.json", gene_doc)
        recon_path = ROOT / "results" / region["id"] / "reconcile.json"
        if not _is_compared(recon_path):
            _write(recon_path, reconcile_doc)
            _write(ROOT / "web" / "public" / "regions" / f"{region['id']}.reconcile.json", reconcile_doc)
        alleles_path = ROOT / "results" / region["id"] / "alleles.json"
        if not _is_wave_alleles(alleles_path):
            _write(alleles_path, allele_doc)
            _write(ROOT / "web" / "public" / "regions" / f"{region['id']}.alleles.json", allele_doc)
        summaries.append({"id": region["id"], **summary, "gene_symbols": [gene["symbol"] for gene in genes]})
    totals = {
        "bubbles": sum(item["bubbles"]["total"] for item in summaries),
        "nested": sum(item["bubbles"]["nested"] for item in summaries),
        "haplotypes_in_cut": sum(item["haplotypes_in_cut"] for item in summaries),
        "individuals_in_cut": 0,
        "regions_extracted": len(summaries),
        "genes_on_reference": sum(item["genes_on_reference"] for item in summaries),
    }
    if requested or _feasibility_locked():
        print(json.dumps({"totals": totals, "regions": [{ "id": item["id"], "bubbles": item["bubbles"]["total"], "genes": item["gene_symbols"] } for item in summaries], "feasibility": "left_in_place"}, ensure_ascii=False))
        return
    feasibility = {
        "generated_by": "pipeline/annotate_windows.py",
        "regions": {item["id"]: {key: item[key] for key in ("bubbles", "haplotypes_in_cut", "individuals_in_cut", "genes_on_reference")} for item in summaries},
        "totals": totals,
        "reconcile_counts": None,
        "gates": {
            "m1_train": False,
            "m2_train": False,
        },
        "notes": [
            "Five windows are cut. None of them have haplotype walks.",
            "Blind-spot labels need reconcile categories from an independent linear callset. These cuts have none.",
            "Allele imputation needs haplotype walks. The SV rGFA cuts have none.",
            "Training stays closed until those two inputs exist.",
        ],
    }
    _write(ROOT / "results" / "ml_feasibility.json", feasibility)
    models = {
        "generated_by": "pipeline/annotate_windows.py",
        "source": "results/ml_feasibility.json",
        "gates": feasibility["gates"],
        "scores": None,
        "metrics": None,
        "threshold": None,
        "blind_spot_count": 0,
        "imputed_cells": 0,
        "notes": feasibility["notes"],
    }
    _write(ROOT / "results" / "models.json", models)
    _write(ROOT / "web" / "public" / "models.json", models)
    print(json.dumps({"totals": totals, "regions": [{ "id": item["id"], "bubbles": item["bubbles"]["total"], "genes": item["gene_symbols"] } for item in summaries]}, ensure_ascii=False))


def genes_for_windows(regions: list[dict], graphs: dict[str, dict]) -> dict[str, list[dict]]:
    by_chrom: dict[str, list[dict]] = {}
    for region in regions:
        by_chrom.setdefault(region["chrom"], []).append(region)
    found = {region["id"]: [] for region in regions}
    backbones = {
        region["id"]: [node for node in graphs[region["id"]]["nodes"] if node["backbone"] and node.get("so") is not None]
        for region in regions
    }
    with gzip.open(GTF, "rt", encoding="utf-8") as handle:
        for line in handle:
            if line.startswith("#"):
                continue
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 9 or parts[2] != "gene":
                continue
            chrom_regions = by_chrom.get(parts[0])
            if not chrom_regions:
                continue
            start = int(parts[3])
            end = int(parts[4])
            attributes = None
            for region in chrom_regions:
                if end < region["start"] or start > region["end"]:
                    continue
                if attributes is None:
                    attributes = _attributes(parts[8])
                gene_start = start - 1
                touching = [
                    node["id"]
                    for node in backbones[region["id"]]
                    if node["so"] < end and gene_start < node["so"] + node["length"]
                ]
                found[region["id"]].append(
                    {
                        "gene_id": attributes.get("gene_id", ""),
                        "symbol": attributes.get("gene_name", attributes.get("gene_id", "")),
                        "start": start,
                        "end": end,
                        "strand": parts[6],
                        "gene_type": attributes.get("gene_type", ""),
                        "backbone": touching,
                    }
                )
    for region_id, genes in found.items():
        genes.sort(key=lambda gene: (gene["start"], gene["symbol"]))
    return found


def _attributes(field: str) -> dict[str, str]:
    parsed: dict[str, str] = {}
    for part in field.split(";"):
        piece = part.strip()
        if " " not in piece:
            continue
        key, value = piece.split(" ", 1)
        parsed[key] = value.strip().strip('"')
    return parsed


def _write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
