import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import hg002_annot
import human_m1_hg002_expand as expand
import human_m1_hg002_v2 as v2


class Hg002V2FeatureTests(unittest.TestCase):
    def test_gate_features_exclude_neighbour_and_frequency(self) -> None:
        for banned in v2.BANNED:
            self.assertNotIn(banned, v2.AD_NAMES)
        self.assertEqual(len(v2.AD_NAMES), len(set(v2.AD_NAMES)))
        self.assertTrue(set(expand.GROUP_A).issubset(v2.AD_NAMES))
        self.assertIn("rmsk_family", v2.GROUP_D)
        self.assertIn("simple_period", v2.GROUP_D)
        self.assertIn("segdup_identity", v2.GROUP_D)
        self.assertIn("in_low_complexity", v2.GROUP_D)

    def test_richer_d_defaults_and_overlap(self) -> None:
        dna = "N" * 10 + "AAAAACGCGT" + "N" * 10
        tables = {
            "simpleRepeat": [(1010, 1015, {"chromStart": 1010, "chromEnd": 1015, "period": 2, "copyNum": 4.5})],
            "rmsk": [(1010, 1020, {"genoStart": 1010, "genoEnd": 1020, "repClass": "LINE", "repFamily": "L1"})],
            "genomicSuperDups": [(1010, 1020, {"chromStart": 1010, "chromEnd": 1020, "fracMatch": 0.98})],
        }
        feats = hg002_annot.d_features_at(dna, 1000, 1013, tables)
        self.assertEqual(feats["rmsk_family"], hg002_annot.RMSK_FAMILY["L1"])
        self.assertEqual(feats["simple_period"], 2)
        self.assertEqual(feats["simple_copies"], 4.5)
        self.assertEqual(feats["segdup_identity"], 0.98)
        self.assertEqual(feats["in_segdup"], 1)
        for key in hg002_annot.D_DEFAULTS:
            self.assertIn(key, feats)

    def test_gate_closed_when_counts_short(self) -> None:
        payload = v2.train(
            [{"region_id": "chr2_56", "chrom": "chr2", "pos": 10, "ref": "A", "alt": "G", "norm_ref": "A", "norm_alt": "G", "ref_len": 1, "alt_len": 1, "span": 0, "snp": 1, "ins": 0, "deletion": 0, "y": 1}],
            {"n": 1, "n_pos": 1, "n_neg": 0, "line": 300, "wave_positions": {}, "density_radius": 500, "annot": {}},
            {"status": "skipped"},
        )
        self.assertFalse(payload["hg002_m1_train"])
        self.assertFalse(payload["coverage_m1_train"])
        self.assertIsNone(payload["deployed"])


class Hg002V2WrittenTests(unittest.TestCase):
    def test_v2_json_owns_gate_when_present(self) -> None:
        path = ROOT / "results" / "models" / "human_m1_hg002_v2.json"
        if not path.is_file():
            self.skipTest("human_m1_hg002_v2.json not written yet")
        doc = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "human_m1_hg002_v2.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        self.assertEqual(doc.get("generated_by"), "pipeline/human_m1_hg002_v2.py")
        self.assertFalse(doc.get("coverage_m1_train"))
        self.assertEqual(public["hg002_m1_train"], doc["hg002_m1_train"])
        self.assertEqual(bool(feasibility["gates"].get("hg002_m1_train")), bool(doc["hg002_m1_train"]))
        self.assertNotIn("wave_density_500", doc.get("features") or [])
        self.assertNotIn("wave_af", doc.get("features") or [])
        if doc.get("hg002_m1_train"):
            self.assertTrue(doc.get("ad_beats_best_baseline") or doc.get("deployed_indel") or doc.get("deployed_snv"))
            self.assertTrue(doc.get("ready_300"))
        elif doc.get("status") == "compared":
            self.assertIn(doc.get("deployed"), {"type_snp", "gbdt", "indel_gbdt", None})


if __name__ == "__main__":
    unittest.main()
