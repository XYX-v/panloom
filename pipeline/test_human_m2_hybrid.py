import json
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m2
import human_m2_hybrid


class HybridUnitTests(unittest.TestCase):
    def test_rare_uses_train_alt_af_not_test_truth(self) -> None:
        train_freqs = [
            {0: 1.0},
            {0: 0.995, 1: 0.005},
            {0: 0.7, 1: 0.3},
            {0: 0.98, 1: 0.02},
        ]
        rare = human_m2_hybrid.rare_by_alt_af(train_freqs, 0.01)
        self.assertEqual(rare.tolist(), [False, True, False, False])
        rare_5 = human_m2_hybrid.rare_by_alt_af(train_freqs, 0.05)
        self.assertEqual(rare_5.tolist(), [False, True, False, True])

    def test_blend_copies_nn_only_on_rare_sites(self) -> None:
        attention = np.zeros((2, 4), dtype=np.int16)
        nn = np.ones((2, 4), dtype=np.int16)
        rare = np.array([False, True, False, True])
        hybrid = human_m2_hybrid.blend_hybrid(attention, nn, rare)
        self.assertEqual(hybrid.tolist(), [[0, 1, 0, 1], [0, 1, 0, 1]])

    def test_threshold_grid(self) -> None:
        self.assertEqual(human_m2_hybrid.AF_GRID, (0.005, 0.01, 0.02, 0.05))
        self.assertEqual(human_m2_hybrid.RARE_METHOD, "nn")

    def test_choose_threshold_uses_nested_inner_folds(self) -> None:
        rng = np.random.default_rng(0)
        n_ind, n_site = 12, 16
        haps: list[str] = []
        rows: list[np.ndarray] = []
        for i in range(n_ind):
            base = rng.integers(0, 2, size=n_site, dtype=np.int16)
            haps.extend([f"I{i}#1", f"I{i}#2"])
            other = base.copy()
            other[0] = 1 - other[0]
            rows.extend([base, other])
        mat = np.stack(rows)
        individuals = human_m2.unique_individuals(haps)
        folds = human_m2.individual_folds(individuals, 4, 0)
        hap_fold = human_m2.hap_folds(haps, folds)
        blocks = human_m2.site_blocks(n_site, 2)
        cfg = {"n_folds": 4, "n_site_blocks": 2}
        sweep = human_m2_hybrid.choose_threshold(mat, hap_fold, haps, blocks, cfg, 0, 0.002)
        self.assertIn(sweep["chosen"], human_m2_hybrid.AF_GRID)
        self.assertEqual(len(sweep["grid"]), len(human_m2_hybrid.AF_GRID))
        self.assertEqual(sweep["n_inner_folds"], 3)
        self.assertTrue(all(row["n"] > 0 for row in sweep["grid"]))
        self.assertIn("outer test unused", sweep["selection"])

    def test_deploy_rule_requires_both_cis_and_bins(self) -> None:
        vs = {"ci": [0.001, 0.002], "excludes_zero": True}
        rule = human_m2_hybrid.deploy_rule(0.99, 0.98, 0.97, vs, vs, True)
        self.assertTrue(rule["deploy"])
        self.assertEqual(rule["deployed_on_figure"], "hybrid")
        held = human_m2_hybrid.deploy_rule(0.99, 0.98, 0.97, vs, vs, False)
        self.assertFalse(held["deploy"])
        self.assertEqual(held["deployed_on_figure"], "attention")
        no_ci = {"ci": [-0.001, 0.002], "excludes_zero": False}
        held2 = human_m2_hybrid.deploy_rule(0.99, 0.98, 0.97, no_ci, vs, True)
        self.assertFalse(held2["deploy"])


class HybridLockstepTests(unittest.TestCase):
    def test_lockstep_public_matches_results(self) -> None:
        path = ROOT / "results" / "models" / "human_m2_hybrid.json"
        public_path = ROOT / "web" / "public" / "human_m2_hybrid.json"
        if not path.is_file() or not public_path.is_file():
            self.skipTest("human_m2_hybrid.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads(public_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["beats_attention_and_nn"], public["beats_attention_and_nn"])
        self.assertEqual(payload["no_bin_loss"], public["no_bin_loss"])
        self.assertEqual(payload["deployed_on_figure"], public["deployed_on_figure"])
        self.assertAlmostEqual(payload["site_block"]["hybrid"]["mean"], public["hybrid"])
        self.assertAlmostEqual(payload["site_block"]["attention"]["mean"], public["attention"])
        self.assertAlmostEqual(payload["site_block"]["nn"]["mean"], public["nn"])
        self.assertEqual(payload["threshold"]["chosen"], public["threshold"])
        self.assertEqual(payload["rare_method"], public["rare_method"])
        self.assertEqual(public["rare_method"], "nn")
        paired = payload["paired"]["hybrid_minus_attention"]
        self.assertAlmostEqual(paired["mean"], public["paired_vs_attention"]["mean"])
        self.assertEqual(paired["ci"], public["paired_vs_attention"]["ci"])
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        compact = json.loads((ROOT / "results" / "models" / "human_m2.json").read_text(encoding="utf-8"))
        if payload.get("beats_attention_and_nn") and payload.get("no_bin_loss") and payload.get("deployed_on_figure") == "hybrid":
            self.assertEqual(compact["deployed"], "hybrid")
            self.assertEqual(models["metrics"]["human_m2"]["deployed"], "hybrid")
        else:
            self.assertEqual(payload["deployed_on_figure"], "attention")
            self.assertNotEqual(compact.get("deployed"), "hybrid")
            self.assertEqual(models["metrics"]["human_m2"]["deployed"], compact["deployed"])


if __name__ == "__main__":
    unittest.main()
