"""Human M1 at wave-site scale versus HGSVC3 SNV/indel.

Leave-window-out. Positive = graph_only|allele_mismatch. Negative = match.
Incomparable and linear_only are dropped. Uncovered is still undefined, so
this is not a coverage/blind-spot predictor. Occupancy is not a feature:
the SV rGFA has no walks.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import yaml
from sklearn.metrics import average_precision_score, roc_auc_score
from xgboost import XGBClassifier

from event_reconcile import reconcile_events
from hgsvc3_snv import FILES, graph_alleles, query_window
from reconcile import Allele

ROOT = Path(__file__).resolve().parents[1]
WINDOWS = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
ROWS_PATH = ROOT / "results" / "human" / "m1_rows.json"
SEED = 0


def matched_contig(window: dict) -> str:
    counts = json.loads((ROOT / "results" / "human" / "wave_window_counts.json").read_text(encoding="utf-8"))
    for item in counts.get("windows") or []:
        if item.get("id") == window["id"] and item.get("matched_contig"):
            return str(item["matched_contig"])
    return str(window["chrom"])


def load_rows() -> list[dict]:
    if ROWS_PATH.is_file():
        cached = json.loads(ROWS_PATH.read_text(encoding="utf-8"))
        rows = cached.get("rows") or []
        if rows:
            print(json.dumps({"event": "cache", "n": len(rows), "path": str(ROWS_PATH)}), flush=True)
            return rows
    rows = []
    for window in WINDOWS:
        region_id = window["id"]
        alleles = json.loads((ROOT / "results" / region_id / "alleles.json").read_text(encoding="utf-8"))
        graph, _blocked = graph_alleles(alleles.get("sites") or [])
        contig = matched_contig(window)
        linear: list[Allele] = []
        for item in FILES:
            linear.extend(query_window(item["name"], contig, int(window["start"]), int(window["end"])))
        for record in reconcile_events(graph, linear):
            if record.category in {"linear_only", "incomparable"}:
                continue
            if record.category not in {"match", "graph_only", "allele_mismatch"}:
                continue
            ref_len = len(record.ref or "")
            alt_len = len(record.alt or "")
            rows.append(
                {
                    "region_id": region_id,
                    "pos": record.pos,
                    "y": 0 if record.category == "match" else 1,
                    "category": record.category,
                    "ref_len": ref_len,
                    "alt_len": alt_len,
                    "snp": int(ref_len == 1 and alt_len == 1),
                    "ins": int(alt_len > ref_len),
                    "deletion": int(ref_len > alt_len),
                    "span": abs(alt_len - ref_len),
                }
            )
        print(json.dumps({"event": "window", "id": region_id, "n": sum(1 for row in rows if row["region_id"] == region_id)}), flush=True)
    ROWS_PATH.parent.mkdir(parents=True, exist_ok=True)
    ROWS_PATH.write_text(json.dumps({"generated_by": "pipeline/human_m1.py", "n": len(rows), "rows": rows}) + "\n", encoding="utf-8")
    return rows


def matrix(rows: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    x = []
    y = []
    for row in rows:
        x.append(
            [
                np.log1p(row["ref_len"]),
                np.log1p(row["alt_len"]),
                np.log1p(row["span"]),
                row["snp"],
                row["ins"],
                row["deletion"],
            ]
        )
        y.append(row["y"])
    return np.asarray(x, dtype=float), np.asarray(y, dtype=int)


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


def main() -> None:
    rows = load_rows()
    x, y = matrix(rows)
    regions = np.array([row["region_id"] for row in rows])
    snp = np.array([row["snp"] for row in rows])
    oof = {"majority": np.zeros(len(rows)), "type_snp": np.zeros(len(rows)), "gbdt": np.zeros(len(rows))}
    by_window = {}
    for held in [item["id"] for item in WINDOWS]:
        train = regions != held
        test = regions == held
        if not np.any(test) or len(set(y[train].tolist())) < 2:
            continue
        maj = float(np.mean(y[train]))
        oof["majority"][test] = maj
        oof["type_snp"][test] = 1.0 - snp[test]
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
        model.fit(x[train], y[train])
        oof["gbdt"][test] = model.predict_proba(x[test])[:, 1]
        by_window[held] = {name: score(y[test], oof[name][test]) for name in oof}
        print(json.dumps({"event": "held", "id": held, "gbdt": by_window[held]["gbdt"]}), flush=True)
    pooled = {name: score(y, oof[name]) for name in oof}
    gbdt_auc = pooled["gbdt"].get("auroc")
    type_auc = pooled["type_snp"].get("auroc")
    deployed = "gbdt" if gbdt_auc is not None and type_auc is not None and gbdt_auc > type_auc else "type_snp"
    compact = {
        "generated_by": "pipeline/human_m1.py",
        "task_change": "Site-level wave vs HGSVC3 SNV/indel. Uncovered is undefined.",
        "split": "leave-window-out",
        "features": "allele length and SNP/indel indicators; no window id, no occupancy",
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "pooled": pooled,
        "by_window": by_window,
        "deployed": deployed,
        "note": (
            "Type_snp predicts non-SNP as positive. GBDT is deployed only if it beats that baseline. "
            "Occupancy is not used. This is not a coverage label."
        ),
    }
    out = ROOT / "results" / "models" / "human_m1.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["human_m1"] = {
        "n": compact["n"],
        "n_pos": compact["n_pos"],
        "n_neg": compact["n_neg"],
        "deployed": deployed,
        "pooled": compact["pooled"],
    }
    data["generated_by_human_m1"] = "pipeline/human_m1.py"
    notes = [item for item in (data.get("notes") or []) if "Human M1 site-level" not in item]
    notes.insert(
        0,
        f"Human M1 site-level leave-window-out deployed {deployed} "
        f"AUROC {compact['pooled'][deployed].get('auroc')} vs type_snp {type_auc} "
        f"(n_pos={compact['n_pos']}, n_neg={compact['n_neg']}). Uncovered remains undefined.",
    )
    data["notes"] = notes
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        doc["metrics"] = doc.get("metrics") or {}
        doc["metrics"]["human_m1"] = {
            "deployed": deployed,
            "n": compact["n"],
            "n_pos": compact["n_pos"],
            "n_neg": compact["n_neg"],
            "pooled": compact["pooled"],
            "note": compact["note"],
        }
        notes_doc = [item for item in (doc.get("notes") or []) if "Human M1 site-level" not in item]
        doc["notes"] = [notes[0]] + notes_doc
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"deployed": deployed, "pooled": compact["pooled"]}, indent=2), flush=True)


if __name__ == "__main__":
    main()
