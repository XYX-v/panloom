import json
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m2
import human_m2_attention
import human_m2_attention_v2 as v2


class AttentionV2UnitTests(unittest.TestCase):
    def test_hard_limit_matches_nearest(self) -> None:
        train = np.array([[0, 1, 0, 1], [1, 1, 1, 0], [0, 0, 0, 0]], dtype=np.int16)
        query = np.array([[0, 1, 0, 9]], dtype=np.int16)
        mask = np.array([False, False, False, True])
        nn = human_m2.nearest_batch(train, query, mask)
        hard = v2.attention_v2_batch(train, query, mask, tau=0.01, beta=0.0, k="all", m="all")
        self.assertEqual(int(nn[0, 3]), int(hard[0, 3]))

    def test_beta_zero_equals_plain_attention(self) -> None:
        rng = np.random.default_rng(1)
        train = rng.integers(0, 3, size=(8, 12), dtype=np.int16)
        query = rng.integers(0, 3, size=(3, 12), dtype=np.int16)
        mask = np.zeros(12, dtype=bool)
        mask[8:] = True
        for tau in (0.002, 0.01, 10.0):
            plain = human_m2_attention.attention_batch(train, query, mask, tau)
            prior0 = v2.attention_v2_batch(train, query, mask, tau=tau, beta=0.0, k="all", m="all")
            self.assertTrue(np.array_equal(plain, prior0), msg=f"tau={tau}")

    def test_grids(self) -> None:
        self.assertEqual(v2.BETA_GRID, (0.0, 0.25, 0.5, 0.75, 1.0))
        self.assertEqual(v2.TAU_GRID, (0.002, 0.001, 0.005))
        self.assertEqual(v2.K_GRID, ("all", 25, 50, 100, 300))
        self.assertEqual(v2.M_GRID, ("all", 1, 3, 5, 10))

    def test_choose_hparams_uses_nested_inner_folds(self) -> None:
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
        sweep = v2.choose_hparams(mat, hap_fold, haps, blocks, cfg, 0)
        chosen = sweep["chosen"]
        self.assertIn(chosen["tau"], v2.TAU_GRID)
        self.assertIn(chosen["beta"], v2.BETA_GRID)
        self.assertIn(str(chosen["k"]), {v2.k_label(k) for k in v2.K_GRID})
        self.assertIn(str(chosen["m"]), {v2.m_label(m) for m in v2.M_GRID})
        self.assertEqual(sweep["n_inner_folds"], 3)
        self.assertTrue(any(row["n"] > 0 for row in sweep["grid"]))
        self.assertIn("outer test unused", sweep["selection"])

    def test_deploy_rule_requires_pooled_ci_and_rare(self) -> None:
        vs = {"ci": [0.001, 0.002], "excludes_zero": True}
        v2_sum = {"bins": {"rare": {"mean": 0.50}, "mid": {"mean": 0.81}, "common": {"mean": 0.994}}}
        att_sum = {"bins": {"rare": {"mean": 0.45}, "mid": {"mean": 0.81}, "common": {"mean": 0.994}}}
        bin_paired = {
            "mid": {"v2_minus_attention": {"ci": [-0.001, 0.001]}},
            "common": {"v2_minus_attention": {"ci": [-0.0001, 0.0002]}},
        }
        rule = v2.deploy_rule(0.991, 0.990, vs, v2_sum, att_sum, bin_paired)
        self.assertTrue(rule["deploy"])
        self.assertEqual(rule["deployed_on_figure"], "attention_v2")
        rare_loss = dict(v2_sum)
        rare_loss["bins"] = {**v2_sum["bins"], "rare": {"mean": 0.40}}
        held = v2.deploy_rule(0.991, 0.990, vs, rare_loss, att_sum, bin_paired)
        self.assertFalse(held["deploy"])
        self.assertEqual(held["deployed_on_figure"], "attention")
        loss_mid = {
            "mid": {"v2_minus_attention": {"ci": [-0.01, -0.001]}},
            "common": {"v2_minus_attention": {"ci": [-0.0001, 0.0002]}},
        }
        held2 = v2.deploy_rule(0.991, 0.990, vs, v2_sum, att_sum, loss_mid)
        self.assertFalse(held2["deploy"])
        no_ci = {"ci": [-0.001, 0.002], "excludes_zero": False}
        held3 = v2.deploy_rule(0.991, 0.990, no_ci, v2_sum, att_sum, bin_paired)
        self.assertFalse(held3["deploy"])


class AttentionV2LockstepTests(unittest.TestCase):
    def test_lockstep_public_matches_results(self) -> None:
        path = ROOT / "results" / "models" / "human_m2_attention_v2.json"
        public_path = ROOT / "web" / "public" / "human_m2_attention_v2.json"
        if not path.is_file() or not public_path.is_file():
            self.skipTest("human_m2_attention_v2.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads(public_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["beats_attention"], public["beats_attention"])
        self.assertEqual(payload["rare_ge_attention"], public["rare_ge_attention"])
        self.assertEqual(payload["deployed_on_figure"], public["deployed_on_figure"])
        self.assertAlmostEqual(payload["site_block"]["attention_v2"]["mean"], public["attention_v2"])
        self.assertAlmostEqual(payload["site_block"]["attention"]["mean"], public["attention"])
        self.assertAlmostEqual(payload["site_block"]["nn"]["mean"], public["nn"])
        self.assertEqual(payload["tau"], public["tau"])
        self.assertEqual(payload["beta"], public["beta"])
        self.assertEqual(payload["k"], public["k"])
        self.assertEqual(payload["m"], public["m"])
        paired = payload["paired"]["v2_minus_attention"]
        self.assertAlmostEqual(paired["mean"], public["paired_vs_attention"]["mean"])
        self.assertEqual(paired["ci"], public["paired_vs_attention"]["ci"])
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        compact = json.loads((ROOT / "results" / "models" / "human_m2.json").read_text(encoding="utf-8"))
        rule = payload.get("deploy_rule") or {}
        if rule.get("deploy") and payload.get("deployed_on_figure") == "attention_v2":
            self.assertEqual(compact["deployed"], "attention_v2")
            self.assertEqual(models["metrics"]["human_m2"]["deployed"], "attention_v2")
        else:
            self.assertEqual(payload["deployed_on_figure"], "attention")
            self.assertNotEqual(compact.get("deployed"), "attention_v2")
            self.assertEqual(models["metrics"]["human_m2"]["deployed"], compact["deployed"])


if __name__ == "__main__":
    unittest.main()
