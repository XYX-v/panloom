import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m1_features
import human_m1_matched


class HumanM1MatchedTests(unittest.TestCase):
    def test_match_features_drop_frequency_columns(self) -> None:
        for name in human_m1_features.FREQ_FEATURES:
            self.assertNotIn(name, human_m1_matched.MATCH_FEATURES)
        for name in (
            "log_ref_len",
            "snp",
            "site_density_500",
            "edge_distance",
            "bubble_member_bp",
            "gc_frac",
            "in_giab_highconf",
        ):
            self.assertIn(name, human_m1_matched.MATCH_FEATURES)
        self.assertEqual(human_m1_matched.AF_CUTS, (0.05, 0.10))
        self.assertEqual(human_m1_matched.MATCH_BINS, ("singleton", "lt_1pct", "1_to_5", "5_to_20", "gt_20"))

    def test_restrict_keeps_high_af_only(self) -> None:
        rows = [
            {"wave_af": 0.049, "y": 1},
            {"wave_af": 0.05, "y": 0},
            {"wave_af": 0.2, "y": 1},
        ]
        kept = human_m1_matched.restrict(rows, 0.05)
        self.assertEqual([row["wave_af"] for row in kept], [0.05, 0.2])
        tally = human_m1_matched.counts(kept)
        self.assertEqual(tally["n"], 2)
        self.assertEqual(tally["n_pos"], 1)
        self.assertFalse(tally["ready_300"])

    def test_written_json_follows_gate_rule(self) -> None:
        path = ROOT / "results" / "models" / "human_m1_matched.json"
        if not path.is_file():
            self.skipTest("human_m1_matched.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "human_m1_matched.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["features"], list(human_m1_matched.MATCH_FEATURES))
        self.assertIn("0.05", payload["restricted"])
        self.assertIn("0.10", payload["restricted"])
        self.assertIn("frequency_matched", payload)
        self.assertEqual(public["coverage_m1_train"], payload["coverage_m1_train"])
        self.assertEqual(public["n"], payload["restricted"]["0.05"]["all"]["n"])
        for key in ("0.05", "0.10"):
            for split in ("all", "in_bed"):
                block = payload["restricted"][key][split]
                self.assertIn("pooled", block)
                if block.get("opens_gate"):
                    self.assertTrue(block.get("ready_300") or (block.get("counts") or {}).get("ready_300"))
                    self.assertTrue(block.get("beats_type_snp"))
                    delta = ((block.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
                    self.assertGreater(delta.get("mean") or 0, 0)
                    self.assertGreater((delta.get("ci") or [0, 0])[0], 0)
        if not payload["coverage_m1_train"]:
            self.assertFalse(feasibility["gates"].get("coverage_m1_train"))
            self.assertEqual(payload["deployed_method"], "type_snp")
        self.assertEqual(bool(feasibility["gates"].get("coverage_m1_train")), bool(payload["coverage_m1_train"]))
        bins = payload["frequency_matched"]["all"]["within_bin"]["by_bin"]
        for name in human_m1_matched.MATCH_BINS:
            self.assertIn(name, bins)
            self.assertIn("minus_freq", bins[name])
            self.assertIn("type_snp", bins[name])


if __name__ == "__main__":
    unittest.main()
