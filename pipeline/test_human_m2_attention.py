import json
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m2
import human_m2_attention


class AttentionTest(unittest.TestCase):
    def test_hard_limit_matches_nearest(self) -> None:
        train = np.array([[0, 1, 0, 1], [1, 1, 1, 0], [0, 0, 0, 0]], dtype=np.int16)
        query = np.array([[0, 1, 0, 9]], dtype=np.int16)
        mask = np.array([False, False, False, True])
        nn = human_m2.nearest_batch(train, query, mask)
        hard = human_m2_attention.attention_batch(train, query, mask, temperature=0.01)
        self.assertEqual(int(nn[0, 3]), int(hard[0, 3]))

    def test_soft_weights_second_neighbor(self) -> None:
        train = np.array([[0, 0, 1], [0, 1, 2]], dtype=np.int16)
        query = np.array([[0, 0, 9]], dtype=np.int16)
        mask = np.array([False, False, True])
        soft = human_m2_attention.attention_batch(train, query, mask, temperature=10.0)
        self.assertIn(int(soft[0, 2]), {1, 2})

    def test_tau_grid_is_fraction_scale(self) -> None:
        self.assertEqual(human_m2_attention.TAU_GRID, (0.0005, 0.001, 0.002, 0.005, 0.01))
        self.assertLessEqual(max(human_m2_attention.TAU_GRID), 0.01)

    def test_choose_tau_uses_nested_inner_folds(self) -> None:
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
        sweep = human_m2_attention.choose_tau(mat, hap_fold, haps, blocks, cfg, 0)
        self.assertIn(sweep["chosen"], human_m2_attention.TAU_GRID)
        self.assertEqual(len(sweep["grid"]), len(human_m2_attention.TAU_GRID))
        self.assertEqual(sweep["n_inner_folds"], 3)
        self.assertTrue(all(row["n"] > 0 for row in sweep["grid"]))

    def test_lockstep_public_matches_results(self) -> None:
        path = ROOT / "results" / "models" / "human_m2_attention.json"
        public_path = ROOT / "web" / "public" / "human_m2_attention.json"
        if not path.is_file() or not public_path.is_file():
            self.skipTest("human_m2_attention.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads(public_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["beats_nn_and_majority"], public["beats_nn_and_majority"])
        self.assertEqual(payload["deployed_on_figure"], public["deployed_on_figure"])
        self.assertAlmostEqual(payload["site_block"]["attention"]["mean"], public["attention"])
        self.assertAlmostEqual(payload["site_block"]["nn"]["mean"], public["nn"])
        self.assertAlmostEqual(payload["site_block"]["majority"]["mean"], public["majority"])
        self.assertEqual(payload["tau"]["chosen"], public["tau"])
        self.assertEqual(payload["tau_grid_note"], public["tau_grid_note"])
        self.assertEqual(public["tau_grid_note"], human_m2_attention.TAU_GRID_NOTE)
        paired = payload["paired"]["attention_minus_nn"]
        self.assertAlmostEqual(paired["mean"], public["paired_vs_nn"]["mean"])
        self.assertEqual(paired["ci"], public["paired_vs_nn"]["ci"])
        beats = payload["beats_nn_and_majority"]
        self.assertEqual(payload["deployed_on_figure"] == "attention", beats)
        self.assertEqual(public["deployed_on_figure"] == "attention", public["beats_nn_and_majority"])


if __name__ == "__main__":
    unittest.main()
