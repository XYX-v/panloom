import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in sys.path:
    sys.path.insert(0, str(ROOT / "pipeline"))

import human_m2
import human_m2_attention_v2 as v2
import decision_c4 as decision


class DecisionRuleTests(unittest.TestCase):
    def test_leaveout_panel_is_462(self) -> None:
        self.assertEqual(decision.panel_size_after_leaveout(464), 462)

    def test_c4_k_grid_is_frozen(self) -> None:
        self.assertEqual(decision.k_grid_for(970), decision.K_GRID)

    def test_spearman_is_1_on_tied_ranks(self) -> None:
        self.assertAlmostEqual(decision.spearman([1.0, 2.0, 3.0], [10.0, 20.0, 30.0]), 1.0)
        self.assertLess(decision.spearman([1.0, 2.0, 3.0], [30.0, 20.0, 10.0]) or 0, 0)

    def test_k_grid_grows_with_site_count(self) -> None:
        amy1 = decision.k_grid_for(3409)
        self.assertEqual(amy1[-1], 3409)
        self.assertIn(1600, amy1)
        self.assertIn(3200, amy1)
        self.assertNotIn(6400, amy1)
        mhc = decision.k_grid_for(9782)
        self.assertEqual(mhc[-1], 9782)
        self.assertIn(6400, mhc)
        self.assertEqual(decision.protocol_for("c4"), "c4-decision-1.0")
        self.assertEqual(decision.protocol_for("amy1"), "m2-decision-1.0")

    def test_star_is_not_absent(self) -> None:
        code, reason = decision.cell_decision(
            raw="*",
            missing_frac=0.0,
            n_ref_obs=400,
            allele_count=0,
            freq=0.0,
            accuracy=None,
            ci_lo=None,
        )
        self.assertEqual((code, reason), ("?", "allele_star"))

    def test_absent_requires_an_evaluable_panel(self) -> None:
        code, reason = decision.cell_decision(
            raw="7",
            missing_frac=0.01,
            n_ref_obs=400,
            allele_count=0,
            freq=0.0,
            accuracy=None,
            ci_lo=None,
        )
        self.assertEqual((code, reason), ("A", "absent_in_panel"))

    def test_low_reference_count_is_not_evaluable(self) -> None:
        code, _reason = decision.cell_decision(
            raw="1",
            missing_frac=0.2,
            n_ref_obs=9,
            allele_count=0,
            freq=0.0,
            accuracy=1.0,
            ci_lo=1.0,
        )
        self.assertEqual(code, "?")

    def test_imputable_needs_every_gate(self) -> None:
        code, reason = decision.cell_decision(
            raw="0",
            missing_frac=0.01,
            n_ref_obs=400,
            allele_count=380,
            freq=0.95,
            accuracy=0.97,
            ci_lo=0.91,
        )
        self.assertEqual((code, reason), ("I", "imputable"))
        rare, _ = decision.cell_decision(
            raw="1",
            missing_frac=0.01,
            n_ref_obs=400,
            allele_count=8,
            freq=0.02,
            accuracy=0.99,
            ci_lo=0.95,
        )
        self.assertEqual(rare, "R")
        loose, _ = decision.cell_decision(
            raw="0",
            missing_frac=0.01,
            n_ref_obs=400,
            allele_count=380,
            freq=0.95,
            accuracy=0.92,
            ci_lo=0.85,
        )
        self.assertEqual(loose, "R")
        loose_ok, _ = decision.cell_decision(
            raw="0",
            missing_frac=0.01,
            n_ref_obs=400,
            allele_count=380,
            freq=0.95,
            accuracy=0.92,
            ci_lo=0.85,
            acc_min=0.90,
            ci_min=0.80,
        )
        self.assertEqual(loose_ok, "I")

    def test_vote_matches_frozen_model(self) -> None:
        rng = np.random.default_rng(7)
        train = rng.integers(0, 4, size=(12, 9), dtype=np.int16)
        query = rng.integers(0, 4, size=(2, 9), dtype=np.int16)
        train[0, 3] = -1
        query[1, 1] = -1
        dist = decision.leave_one_site_distance(query, train)
        maj = human_m2.majority_row(train)
        hat = decision.vote_sites(dist, train, maj, tau=0.002, top_m=10)
        for site in range(train.shape[1]):
            mask = np.zeros(train.shape[1], dtype=bool)
            mask[site] = True
            expect = v2.predict_filled(train, query, mask, tau=0.002, beta=0.0, k="all", m=10)
            self.assertEqual(int(hat[0, site]), int(expect[0, site]), msg=f"site {site}")
            self.assertEqual(int(hat[1, site]), int(expect[1, site]), msg=f"site {site} row 1")

    def test_shared_distance_matches_one_mask(self) -> None:
        rng = np.random.default_rng(8)
        train = rng.integers(0, 3, size=(10, 6), dtype=np.int16)
        query = rng.integers(0, 3, size=(2, 6), dtype=np.int16)
        visible = np.array([True, True, False, True, False, True])
        dist = decision.visible_distance(query, train, visible)
        maj = human_m2.majority_row(train)
        hat = decision.vote_shared(dist, train, maj, tau=0.002, top_m=4)
        expect = v2.predict_filled(train, query, ~visible, tau=0.002, beta=0.0, k="all", m=4)
        self.assertTrue(np.array_equal(hat[:, ~visible], expect[:, ~visible]))


if __name__ == "__main__":
    unittest.main()
