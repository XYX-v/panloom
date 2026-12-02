import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m1_features


class HumanM1FeatureTests(unittest.TestCase):
    def test_feature_names_exclude_window_and_label_source(self) -> None:
        names = human_m1_features.FEATURE_NAMES
        joined = " ".join(names)
        self.assertNotIn("region_id", names)
        self.assertNotIn("window", joined)
        self.assertNotIn("category", names)
        self.assertNotIn("y", names)
        self.assertIn("wave_af", names)
        self.assertIn("missing_rate", names)
        self.assertIn("in_giab_highconf", names)
        rows = [
            {
                "ref_len": 1,
                "alt_len": 1,
                "span": 0,
                "snp": 1,
                "ins": 0,
                "deletion": 0,
                "y": 0,
                "wave_af": 0.1,
                "missing_rate": 0.0,
                "n_alleles": 2,
                "site_density_500": 3,
                "edge_distance": 10,
                "bubble_member_bp": 4,
                "bubble_n_members": 1,
                "bubble_is_tip": 0,
                "gc_frac": 0.5,
                "in_giab_highconf": 1,
            }
        ]
        x, y = human_m1_features.matrix(rows)
        self.assertEqual(x.shape, (1, len(names)))
        self.assertEqual(y.tolist(), [0])

    def test_gc_frac_on_short_alleles(self) -> None:
        self.assertEqual(human_m1_features.gc_frac("AT", ""), 0.0)
        self.assertEqual(human_m1_features.gc_frac("G", "C"), 1.0)

    def test_ablation_sets_drop_frequency_features(self) -> None:
        self.assertEqual(human_m1_features.DECISION_SET, "minus_freq")
        minus = human_m1_features.ABLATIONS["minus_freq"]
        for name in human_m1_features.FREQ_FEATURES:
            self.assertNotIn(name, minus)
        self.assertEqual(human_m1_features.ABLATIONS["wave_af_only"], ("wave_af",))
        self.assertEqual(human_m1_features.ABLATIONS["freq_only"], human_m1_features.FREQ_FEATURES)
        self.assertEqual(
            human_m1_features.ABLATIONS["type_only"],
            ("log_ref_len", "log_alt_len", "log_span", "snp", "ins", "deletion"),
        )

    def test_written_scores_follow_reduced_feature_rule(self) -> None:
        path = ROOT / "results" / "models" / "human_m1_features.json"
        if not path.is_file():
            self.skipTest("human_m1_features.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        compact = json.loads((ROOT / "results" / "models" / "human_m1.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "models.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["full"]["n"], compact["n"])
        self.assertEqual(payload["features"], list(human_m1_features.FEATURE_NAMES))
        self.assertEqual(payload["full"]["split"], "leave-window-out")
        self.assertNotIn("window id", " ".join(payload["features"]))
        self.assertIn("ablation", payload)
        self.assertIn("wave_af_bins", payload)
        sets = payload["ablation"]["sets"]
        for key in human_m1_features.ABLATIONS:
            self.assertIn(key, sets)
            self.assertIn("full", sets[key])
            self.assertIn("in_bed", sets[key])
            self.assertIn("gbdt", sets[key]["full"]["pooled"])
            self.assertIn("type_snp", sets[key]["full"]["pooled"])
        minus = sets["minus_freq"]["full"]
        minus_bed = sets["minus_freq"]["in_bed"]
        self.assertEqual(payload["graph_side_signal"], bool(minus["beats_type_snp"]))
        if not minus["beats_type_snp"]:
            self.assertFalse(payload["deployed_full"])
            self.assertEqual(payload["deployed_method"], "type_snp")
            self.assertEqual(compact["deployed"], "type_snp")
            self.assertEqual(feasibility["human_m1"]["deployed"], "type_snp")
            self.assertFalse(payload["coverage_m1_train"])
        else:
            self.assertTrue(payload["deployed_full"])
            delta = minus["delta_vs_type_snp"][minus["deployed"]]["auroc"]
            self.assertGreater(delta["mean"], 0)
            self.assertGreater(delta["ci"][0], 0)
            self.assertEqual(compact["deployed"], minus["deployed"])
        if not payload["deployed_full"] or not payload["in_bed_ready"] or not minus_bed["beats_type_snp"]:
            self.assertFalse(payload["coverage_m1_train"])
        self.assertEqual(bool(feasibility["gates"].get("coverage_m1_train")), bool(payload["coverage_m1_train"]))
        self.assertEqual(models["gates"].get("coverage_m1_train"), payload["coverage_m1_train"])
        self.assertEqual(public["gates"].get("coverage_m1_train"), payload["coverage_m1_train"])
        self.assertEqual(models["metrics"]["human_m1"]["deployed"], compact["deployed"])
        bins = payload["wave_af_bins"]
        self.assertEqual(bins["bins"], list(human_m1_features.AF_BINS))
        for name in human_m1_features.AF_BINS:
            row = bins["pooled"][name]
            self.assertIn("frac_pos", row)
            self.assertEqual(row["n"], row["n_pos"] + row["n_neg"])


if __name__ == "__main__":
    unittest.main()
