import json
import unittest
from pathlib import Path

from human_m1 import matrix

ROOT = Path(__file__).resolve().parents[1]


class HumanM1Tests(unittest.TestCase):
    def test_leave_window_features_do_not_include_window_id(self) -> None:
        rows = [
            {"ref_len": 1, "alt_len": 1, "span": 0, "snp": 1, "ins": 0, "deletion": 0, "y": 0, "region_id": "c4"},
            {"ref_len": 1, "alt_len": 3, "span": 2, "snp": 0, "ins": 1, "deletion": 0, "y": 1, "region_id": "kir"},
        ]
        x, y = matrix(rows)
        self.assertEqual(x.shape, (2, 6))
        self.assertEqual(y.tolist(), [0, 1])

    def test_site_counts_match_snv_reconcile_and_do_not_deploy_worse_gbdt(self) -> None:
        snv = json.loads((ROOT / "results" / "human" / "hgsvc3_snv.json").read_text(encoding="utf-8"))
        compact = json.loads((ROOT / "results" / "models" / "human_m1.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        self.assertEqual(compact["n_pos"], snv["m1"]["positive"])
        self.assertEqual(compact["n_neg"], snv["m1"]["negative"])
        self.assertEqual(compact["n"], compact["n_pos"] + compact["n_neg"])
        self.assertEqual(compact["split"], "leave-window-out")
        self.assertIn(compact["deployed"], {"type_snp", "gbdt"})
        if compact["deployed"] == "gbdt":
            self.assertGreater(compact["pooled"]["gbdt"]["auroc"], compact["pooled"]["type_snp"]["auroc"])
        else:
            self.assertLessEqual(compact["pooled"]["gbdt"]["auroc"], compact["pooled"]["type_snp"]["auroc"])
        self.assertEqual(feasibility["human_m1"]["deployed"], compact["deployed"])
        self.assertEqual(models["metrics"]["human_m1"]["deployed"], compact["deployed"])
        self.assertTrue(feasibility["gates"]["m1_train"])
        self.assertIn("window id", compact["features"])


if __name__ == "__main__":
    unittest.main()
