"""Coverage M1 from minimap2 uncovered intervals on K-12.

Bins are 1 kb on NC_000913.3. Positive = mostly uncovered by a strain's
primary PAF. Negative = mostly covered. This is not the --call event task
and does not open ecoli_m1_train. Occupancy is construction-cohort.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from sklearn.metrics import average_precision_score, roc_auc_score
from xgboost import XGBClassifier

from cs_alleles import coverage_from_paf
from ecoli_download import fasta_name, parse_assemblies
from ecoli_graph import FASTA, WORK
from ecoli_linear import K12, REFERENCE
from ecoli_reconcile import CHROM, TARGET, fasta_chrom, load_fasta
from repeats import event_repeat, load_k12_repeats

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "ecoli" / "coverage_intervals.json"
METRICS = ROOT / "results" / "models" / "ecoli_coverage.json"
PUBLIC = ROOT / "web" / "public" / "ecoli_coverage.json"
BIN_BP = 1000
SEED = 0
BLOCK_BP = 100000


def complement(covered: list[tuple[int, int]], length: int) -> list[tuple[int, int]]:
    gaps = []
    cursor = 0
    for start, end in covered:
        start = max(0, min(length, start))
        end = max(0, min(length, end))
        if start > cursor:
            gaps.append((cursor, start))
        cursor = max(cursor, end)
    if cursor < length:
        gaps.append((cursor, length))
    return gaps


def overlap_bp(a0: int, a1: int, b0: int, b1: int) -> int:
    return max(0, min(a1, b1) - max(a0, b0))


def uncovered_bp(gaps: list[tuple[int, int]], start: int, end: int) -> int:
    total = 0
    for left, right in gaps:
        if left >= end:
            break
        total += overlap_bp(start, end, left, right)
    return total


def backbone_occ(nodes: list[dict]) -> list[tuple[int, int, float]]:
    rows = []
    for node in nodes:
        if not node.get("backbone"):
            continue
        start = int(node.get("so") or 0)
        end = start + int(node.get("length") or 0)
        rows.append((start, end, float(node.get("occupancy") or 0)))
    rows.sort()
    return rows


def occ_mean(rows: list[tuple[int, int, float]], start: int, end: int) -> float:
    weighted = 0.0
    covered = 0
    for left, right, occ in rows:
        span = overlap_bp(start, end, left, right)
        if not span:
            if left >= end:
                break
            continue
        weighted += occ * span
        covered += span
    return weighted / covered if covered else 0.0


def gc_frac(seq: str, start: int, end: int) -> float:
    chunk = seq[start:end].upper()
    if not chunk:
        return 0.0
    return (chunk.count("G") + chunk.count("C")) / len(chunk)


def build_rows() -> tuple[list[dict], int]:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    reference = load_fasta(WORK / REFERENCE)[TARGET]
    length = len(reference)
    repeats = load_k12_repeats()
    graph = json.loads((ROOT / "results" / "ecoli" / "graph.json").read_text(encoding="utf-8"))
    occ_rows = backbone_occ(graph.get("nodes") or [])
    rows: list[dict] = []
    n_bins = (length + BIN_BP - 1) // BIN_BP
    for item in assemblies:
        accession = item["accession"]
        if accession == K12:
            continue
        name = FASTA.get(accession) or fasta_name(item)
        paf = WORK / f"{name}.k12.paf"
        if not paf.is_file():
            continue
        chrom = CHROM.get(accession) or fasta_chrom(WORK / name)
        covered = coverage_from_paf(paf, TARGET, queries={chrom} if chrom else None)
        gaps = complement(covered, length)
        for index in range(n_bins):
            start = index * BIN_BP
            end = min(length, start + BIN_BP)
            miss = uncovered_bp(gaps, start, end)
            span = end - start
            frac = miss / span if span else 0.0
            hit = event_repeat(start, end, repeats)
            rows.append(
                {
                    "strain": item["strain"],
                    "accession": accession,
                    "start0": start,
                    "end0": end,
                    "block": start // BLOCK_BP,
                    "uncovered_bp": miss,
                    "frac": frac,
                    "y": 1 if frac >= 0.5 else 0,
                    "in_repeat": int(hit is not None),
                    "occ_mean": occ_mean(occ_rows, start, end),
                    "gc": gc_frac(reference, start, end),
                    "pos_frac": start / length if length else 0.0,
                    "log_span": math.log1p(span),
                }
            )
    return rows, length


def matrix(rows: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    x = np.array(
        [
            [
                row["in_repeat"],
                row["occ_mean"],
                row["gc"],
                row["pos_frac"],
                row["log_span"],
            ]
            for row in rows
        ],
        dtype=float,
    )
    y = np.array([row["y"] for row in rows], dtype=int)
    return x, y


def score(y: np.ndarray, p: np.ndarray) -> dict:
    if len(set(y.tolist())) < 2:
        return {"auroc": None, "auprc": None, "n": int(y.size), "n_pos": int(y.sum()), "n_neg": int((1 - y).sum())}
    return {
        "auroc": float(roc_auc_score(y, p)),
        "auprc": float(average_precision_score(y, p)),
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
    }


def train(rows: list[dict]) -> dict:
    x, y = matrix(rows)
    blocks = np.array([row["block"] for row in rows])
    repeat = np.array([row["in_repeat"] for row in rows], dtype=float)
    oof = {"majority": np.zeros(len(rows)), "repeat": np.zeros(len(rows)), "gbdt": np.zeros(len(rows))}
    held_blocks = sorted(set(blocks.tolist()))
    for held in held_blocks:
        train_mask = blocks != held
        test_mask = blocks == held
        if not np.any(test_mask) or len(set(y[train_mask].tolist())) < 2:
            continue
        oof["majority"][test_mask] = float(np.mean(y[train_mask]))
        oof["repeat"][test_mask] = repeat[test_mask]
        model = XGBClassifier(
            n_estimators=80,
            max_depth=3,
            learning_rate=0.1,
            subsample=0.8,
            colsample_bytree=0.8,
            random_state=SEED,
            n_jobs=2,
            eval_metric="logloss",
        )
        model.fit(x[train_mask], y[train_mask])
        oof["gbdt"][test_mask] = model.predict_proba(x[test_mask])[:, 1]
        print(json.dumps({"event": "held", "block": int(held), "n": int(test_mask.sum())}), flush=True)
    pooled = {name: score(y, oof[name]) for name in oof}
    gbdt_auc = pooled["gbdt"].get("auroc")
    repeat_auc = pooled["repeat"].get("auroc")
    maj_auc = pooled["majority"].get("auroc")
    n_pos = int(y.sum())
    n_neg = int((1 - y).sum())
    ready = n_pos >= 300 and n_neg >= 300
    beats = (
        gbdt_auc is not None
        and repeat_auc is not None
        and maj_auc is not None
        and gbdt_auc > repeat_auc
        and gbdt_auc > maj_auc
    )
    deployed = "gbdt" if ready and beats else "repeat"
    return {
        "generated_by": "pipeline/ecoli_coverage.py",
        "task": "1 kb K-12 bins; y=1 if minimap2 primary PAF uncovers at least half the bin",
        "split": "leave-100kb-block-out",
        "features": "in_repeat, construction occupancy, GC, position; no strain id, no uncovered length",
        "n": int(y.size),
        "n_pos": n_pos,
        "n_neg": n_neg,
        "n_strains": len({row["accession"] for row in rows}),
        "pooled": pooled,
        "best_on_subset": "gbdt" if beats else "repeat",
        "deployed_on_figure": "type_diagnostic",
        "ecoli_coverage_train": bool(ready and beats),
        "ecoli_m1_train": False,
        "note": (
            "Interval coverage is a different task from --call match vs uncovered. "
            "GBDT deploys only if it beats both the repeat indicator and majority. "
            "The figure keeps the event-level type diagnostic. Occupancy is from the construction cohort."
        ),
    }


def compact_public(intervals: dict, metrics: dict) -> dict:
    return {
        "generated_by": intervals.get("generated_by"),
        "status": intervals.get("status"),
        "bin_bp": BIN_BP,
        "n": metrics.get("n"),
        "n_pos": metrics.get("n_pos"),
        "n_neg": metrics.get("n_neg"),
        "n_strains": metrics.get("n_strains"),
        "pooled": metrics.get("pooled"),
        "ecoli_coverage_train": metrics.get("ecoli_coverage_train"),
        "ecoli_m1_train": False,
        "note": metrics.get("note"),
    }


def patch_feasibility(metrics: dict) -> None:
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["ecoli_coverage"] = {
        "n": metrics["n"],
        "n_pos": metrics["n_pos"],
        "n_neg": metrics["n_neg"],
        "pooled": metrics["pooled"],
        "ecoli_coverage_train": metrics["ecoli_coverage_train"],
    }
    data["generated_by_ecoli_coverage"] = "pipeline/ecoli_coverage.py"
    gates = data.setdefault("gates", {})
    gates["ecoli_coverage_train"] = bool(metrics["ecoli_coverage_train"])
    gates["ecoli_m1_train"] = False
    notes = [item for item in (data.get("notes") or []) if "E. coli interval coverage" not in item]
    notes.insert(
        0,
        (
            f"E. coli interval coverage leave-block-out n_pos={metrics['n_pos']} n_neg={metrics['n_neg']}; "
            f"GBDT AUROC {(metrics['pooled'].get('gbdt') or {}).get('auroc')} vs repeat "
            f"{(metrics['pooled'].get('repeat') or {}).get('auroc')}; "
            f"ecoli_coverage_train={metrics['ecoli_coverage_train']}. Event-level ecoli_m1_train stays closed."
        ),
    )
    data["notes"] = notes
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        doc.setdefault("metrics", {})["ecoli_coverage"] = {
            "n": metrics["n"],
            "n_pos": metrics["n_pos"],
            "n_neg": metrics["n_neg"],
            "pooled": metrics["pooled"],
            "ecoli_coverage_train": metrics["ecoli_coverage_train"],
            "note": metrics["note"],
        }
        extra = [item for item in (doc.get("notes") or []) if "E. coli interval coverage" not in item]
        doc["notes"] = [notes[0]] + extra
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    rows, length = build_rows()
    by_strain = {}
    for row in rows:
        bucket = by_strain.setdefault(row["accession"], {"strain": row["strain"], "n": 0, "n_pos": 0, "n_neg": 0})
        bucket["n"] += 1
        if row["y"]:
            bucket["n_pos"] += 1
        else:
            bucket["n_neg"] += 1
    intervals = {
        "generated_by": "pipeline/ecoli_coverage.py",
        "status": "compared",
        "reference": TARGET,
        "bin_bp": BIN_BP,
        "chrom_bp": length,
        "n": len(rows),
        "n_pos": sum(row["y"] for row in rows),
        "n_neg": sum(1 - row["y"] for row in rows),
        "by_strain": by_strain,
        "note": "Bins are 1 kb on K-12. y=1 if the strain's minimap2 PAF leaves at least half the bin uncovered.",
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(intervals, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"event": "rows", "n": intervals["n"], "n_pos": intervals["n_pos"], "n_neg": intervals["n_neg"]}), flush=True)
    metrics = train(rows)
    METRICS.parent.mkdir(parents=True, exist_ok=True)
    METRICS.write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(compact_public(intervals, metrics), indent=2) + "\n", encoding="utf-8")
    patch_feasibility(metrics)
    print(json.dumps({"ecoli_coverage_train": metrics["ecoli_coverage_train"], "pooled": metrics["pooled"]}, indent=2), flush=True)


if __name__ == "__main__":
    main()
