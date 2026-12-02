"""Coverage-candidate M1 on GIAB high-confidence rows only.

Does not replace the deployed site-level type_snp model.
Does not write ml_feasibility.json. GBDT is recorded only if it beats type_snp
on this subset; even then it is not deployed to the figure.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from sklearn.metrics import average_precision_score, roc_auc_score
from xgboost import XGBClassifier

import giab_highconf
import human_m1

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m1_coverage.json"
SEED = 0


def labeled_rows() -> tuple[list[dict], dict]:
    highconf = json.loads(giab_highconf.OUT.read_text(encoding="utf-8"))
    if highconf.get("status") != "compared":
        return [], highconf
    windows = highconf.get("windows") or {}
    rows = []
    for row in human_m1.load_rows():
        cut = windows.get(row["region_id"])
        if not cut:
            continue
        intervals = [(int(a), int(b)) for a, b in cut.get("intervals") or []]
        if giab_highconf.contains(intervals, int(row["pos"])):
            rows.append(row)
    return rows, highconf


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
    if not giab_highconf.OUT.is_file():
        payload = {
            "generated_by": "pipeline/human_m1_coverage.py",
            "status": "not_obtained",
            "reason": "results/human/giab_highconf.json is missing",
            "coverage_m1_train": False,
        }
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(payload, indent=2))
        return
    rows, highconf = labeled_rows()
    n_pos = sum(int(row["y"]) for row in rows)
    n_neg = len(rows) - n_pos
    ready = n_pos >= 300 and n_neg >= 300
    if not rows or not ready:
        payload = {
            "generated_by": "pipeline/human_m1_coverage.py",
            "status": "labeled" if rows else "not_obtained",
            "task": "in-BED graph_only|allele_mismatch vs match; out-of-BED dropped",
            "n": len(rows),
            "n_pos": n_pos,
            "n_neg": n_neg,
            "coverage_m1_train": False,
            "note": "Subset too small or BED missing. Deployed site-level type_snp is unchanged.",
            "highconf_status": highconf.get("status"),
        }
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(payload, indent=2))
        return
    x, y = human_m1.matrix(rows)
    regions = np.array([row["region_id"] for row in rows])
    snp = np.array([row["snp"] for row in rows])
    oof = {"majority": np.zeros(len(rows)), "type_snp": np.zeros(len(rows)), "gbdt": np.zeros(len(rows))}
    by_window = {}
    for held in [item["id"] for item in human_m1.WINDOWS]:
        train = regions != held
        test = regions == held
        if not np.any(test) or len(set(y[train].tolist())) < 2:
            continue
        oof["majority"][test] = float(np.mean(y[train]))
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
    winner = "gbdt" if gbdt_auc is not None and type_auc is not None and gbdt_auc > type_auc else "type_snp"
    payload = {
        "generated_by": "pipeline/human_m1_coverage.py",
        "status": "compared",
        "task": "in-BED graph_only|allele_mismatch vs match; out-of-BED dropped",
        "split": "leave-window-out",
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "pooled": pooled,
        "by_window": by_window,
        "best_on_subset": winner,
        "deployed_on_figure": "type_snp",
        "coverage_m1_train": False,
        "note": (
            "Coverage M1 is not opened. GBDT is recorded but not deployed even if it wins this subset. "
            "The figure still uses the site-level type_snp model trained on all labeled sites."
        ),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"best_on_subset": winner, "pooled": pooled, "coverage_m1_train": False}, indent=2), flush=True)


if __name__ == "__main__":
    main()
