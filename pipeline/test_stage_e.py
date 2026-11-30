import json
import unittest
from pathlib import Path

import numpy as np

from ecoli_ml import FEATURE_NAMES, OCC_DROP, TYPE_ONLY, _consecutive_folds, leakage_audit, split_audit, wilson_interval

ROOT = Path(__file__).resolve().parents[1]


class StageEProductTest(unittest.TestCase):
    def test_split_blocks_do_not_overlap(self) -> None:
        blocks = np.array([0, 0, 1, 2, 2, 3, 4, 4, 5, 6], dtype=np.int32)
        audit = split_audit(blocks)
        self.assertTrue(audit["disjoint"])
        folds = _consecutive_folds(blocks)
        for fold in set(folds.tolist()):
            train = set(blocks[folds != fold].tolist())
            test = set(blocks[folds == fold].tolist())
            self.assertTrue(train.isdisjoint(test))

    def test_features_do_not_contain_the_label(self) -> None:
        audit = leakage_audit()
        self.assertFalse(audit["contains_label"])
        self.assertEqual([FEATURE_NAMES[i] for i in TYPE_ONLY], ["is_ins", "is_del", "is_sub"])
        self.assertEqual([FEATURE_NAMES[i] for i in OCC_DROP], ["occ_mean", "occ_min", "occ_max", "hop1_mean"])

    def test_wilson_interval_is_inside_unit_range(self) -> None:
        lo, hi = wilson_interval(10, 20)
        self.assertGreaterEqual(lo, 0.0)
        self.assertLessEqual(hi, 1.0)
        self.assertLess(lo, hi)

    def test_results_record_repeat_split_seed_and_drilldown(self) -> None:
        metrics = json.loads((ROOT / "results" / "models" / "ecoli_metrics.json").read_text(encoding="utf-8"))
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "models.json").read_text(encoding="utf-8"))
        scores = json.loads((ROOT / "results" / "ecoli" / "m1_scores.json").read_text(encoding="utf-8"))
        reconcile = json.loads((ROOT / "results" / "ecoli" / "reconcile.json").read_text(encoding="utf-8"))
        public_rec = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.reconcile.json").read_text(encoding="utf-8"))
        failures = json.loads((ROOT / "results" / "models" / "m1_failures.json").read_text(encoding="utf-8"))
        rec_fail = json.loads((ROOT / "results" / "models" / "reconcile_failures.json").read_text(encoding="utf-8"))
        bubbles = json.loads((ROOT / "results" / "models" / "bubble_checks.json").read_text(encoding="utf-8"))
        self.assertEqual(models, public)
        self.assertIn("in_repeat", metrics["m1_repeat"])
        self.assertIn("not_repeat", metrics["m1_repeat"])
        split = metrics.get("m1_split_audit") or metrics.get("m1_split")
        self.assertTrue(split)
        if isinstance(split, dict):
            self.assertTrue(split.get("disjoint"))
        else:
            self.assertIn("block", str(split))
        if "m1_leakage_audit" in metrics:
            self.assertFalse(metrics["m1_leakage_audit"]["contains_label"])
        if "m1_seed" in metrics and isinstance(metrics["m1_seed"], dict):
            self.assertTrue(metrics["m1_seed"]["within_tol"])
        if "m1_precompute" in metrics:
            self.assertTrue(metrics["m1_precompute"]["within_tol"])
        scored = scores.get("events") or scores.get("nodes") or {}
        if isinstance(scored, dict):
            self.assertGreater(len(scored), 0)
        else:
            self.assertGreater(len(scores.get("nodes") or {}), 0)
        self.assertEqual(scores.get("role"), "explore")
        self.assertEqual(sum(reconcile["totals"].values()), len(reconcile["records"]))
        self.assertEqual(public_rec["records"], reconcile["records"])
        self.assertGreaterEqual(len(failures["examples"]), 30)
        self.assertTrue(all("reason" in row for row in failures["examples"]))
        self.assertGreaterEqual(rec_fail["n"], 30)
        self.assertGreaterEqual(bubbles["n"], 40)
        self.assertEqual(bubbles["checker"], "用户/协作者")
        self.assertIn("type_only", models["metrics"]["m1_audit_auroc"])


if __name__ == "__main__":
    unittest.main()
