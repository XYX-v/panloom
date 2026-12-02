import json
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m1_hg002
import human_m1_hg002_expand as expand


class Hg002ExpandConfigTests(unittest.TestCase):
    def test_pilot_regions_live_in_config(self) -> None:
        cfg = yaml.safe_load((ROOT / "config" / "hg002_expand.yaml").read_text(encoding="utf-8"))
        regions = cfg.get("pilot_regions") or []
        self.assertGreaterEqual(len(regions), 1)
        ids = [item["id"] for item in regions]
        self.assertEqual(len(ids), len(set(ids)))
        bp = sum(expand.region_bp(item) for item in regions)
        self.assertEqual(bp, int(cfg.get("pilot_bp") or bp))
        for item in regions:
            self.assertIn("chrom", item)
            self.assertIn("start", item)
            self.assertIn("end", item)
            self.assertGreater(int(item["end"]), int(item["start"]))


class Hg002ExpandLabelTests(unittest.TestCase):
    def test_het_hom_indel_missing_match_base(self) -> None:
        intervals = [(99, 200)]
        truth = [
            {"chrom": "chr2", "pos": 100, "ref": "A", "alts": ["G"], "filter": "PASS", "gt": "0/1"},
            {"chrom": "chr2", "pos": 110, "ref": "C", "alts": ["T"], "filter": "PASS", "gt": "1/1"},
            {"chrom": "chr2", "pos": 120, "ref": "GAT", "alts": ["GT"], "filter": "PASS", "gt": "0|1"},
            {"chrom": "chr2", "pos": 130, "ref": "A", "alts": ["C"], "filter": "PASS", "gt": "0/1"},
            {"chrom": "chr2", "pos": 140, "ref": "G", "alts": ["A"], "filter": "PASS", "gt": "./."},
            {"chrom": "chr2", "pos": 150, "ref": "T", "alts": ["A"], "filter": "PASS", "gt": "0/1"},
            {"chrom": "chr2", "pos": 160, "ref": "A", "alts": ["G"], "filter": "LowQual", "gt": "0/1"},
        ]
        wave = [
            {"chrom": "chr2", "pos": 100, "ref": "A", "alts": ["G"], "filter": "PASS", "gt": "0|1"},
            {"chrom": "chr2", "pos": 110, "ref": "C", "alts": ["T"], "filter": "PASS", "gt": "1|1"},
            {"chrom": "chr2", "pos": 120, "ref": "GA", "alts": ["G"], "filter": "PASS", "gt": "1|0"},
            {"chrom": "chr2", "pos": 140, "ref": "G", "alts": ["A"], "filter": "PASS", "gt": ".|."},
            {"chrom": "chr2", "pos": 150, "ref": "T", "alts": ["A"], "filter": "PASS", "gt": "./."},
        ]
        labeled, counts = human_m1_hg002.label_truth_rows(truth, wave, intervals, "chr2_56")
        by_pos = {row["pos"]: row for row in labeled}
        self.assertEqual(by_pos[100]["y"], 0)
        self.assertEqual(by_pos[110]["y"], 0)
        self.assertEqual(by_pos[120]["y"], 0)
        self.assertEqual(by_pos[130]["y"], 1)
        self.assertNotIn(140, by_pos)
        self.assertNotIn(150, by_pos)
        self.assertNotIn(160, by_pos)
        self.assertEqual(counts["n_pos"], 1)
        self.assertEqual(counts["n_neg"], 3)
        self.assertGreaterEqual(counts["n_missing"], 2)

    def test_feature_groups_are_disjoint_and_gate_excludes_oracle(self) -> None:
        groups = {
            "A": set(expand.GROUP_A),
            "B": set(expand.GROUP_B),
            "C": set(expand.GROUP_C),
            "D": set(expand.GROUP_D),
        }
        names = [name for group in groups.values() for name in group]
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual(groups["A"], set(expand.TYPE_FEATURES))
        self.assertEqual(groups["B"], {"site_density_500", "nearest_truth_distance"})
        self.assertEqual(groups["C"], {"wave_density_500"})
        for banned in expand.FREQ_BANNED + expand.BUBBLE_BANNED + ("category", "in_giab_highconf"):
            for group in groups.values():
                self.assertNotIn(banned, group)
        self.assertNotIn("wave_density_500", expand.CLEAN_GATE_FEATURES)
        self.assertNotIn("site_density_500", expand.CLEAN_GATE_FEATURES)
        self.assertNotIn("nearest_truth_distance", expand.CLEAN_GATE_FEATURES)
        for name in expand.GROUP_A + expand.GROUP_D:
            self.assertIn(name, expand.CLEAN_GATE_FEATURES)
        self.assertEqual(expand.GROUP_ROLES["C"], "oracle/label-adjacent, report only, NEVER used for gate")

    def test_features_drop_frequency_bubbles_and_label_source(self) -> None:
        for name in expand.FREQ_BANNED:
            self.assertNotIn(name, expand.FEATURE_NAMES)
        for name in expand.BUBBLE_BANNED:
            self.assertNotIn(name, expand.FEATURE_NAMES)
        self.assertNotIn("category", expand.FEATURE_NAMES)
        self.assertNotIn("in_giab_highconf", expand.FEATURE_NAMES)
        rows = [
            {
                "region_id": "chr2_56",
                "chrom": "chr2",
                "pos": 100,
                "ref": "A",
                "alt": "G",
                "norm_ref": "A",
                "norm_alt": "G",
                "ref_len": 1,
                "alt_len": 1,
                "span": 0,
                "snp": 1,
                "ins": 0,
                "deletion": 0,
                "y": 1,
            },
            {
                "region_id": "chr2_56",
                "chrom": "chr2",
                "pos": 180,
                "ref": "AT",
                "alt": "A",
                "norm_ref": "AT",
                "norm_alt": "A",
                "ref_len": 2,
                "alt_len": 1,
                "span": 1,
                "snp": 0,
                "ins": 0,
                "deletion": 1,
                "y": 0,
            },
        ]
        featured = expand.attach_features(rows, {"chr2_56": [100, 120, 180, 400]}, radius=500)
        self.assertEqual(featured[0]["nearest_truth_distance"], 80)
        self.assertGreaterEqual(featured[0]["site_density_500"], 2)
        self.assertGreaterEqual(featured[0]["wave_density_500"], 3)
        x, y = expand.matrix(featured)
        self.assertEqual(x.shape, (2, len(expand.FEATURE_NAMES)))
        self.assertEqual(y.tolist(), [1, 0])

    def test_gate_requires_counts_ci_and_density_ablation(self) -> None:
        summary = {
            "n": 10,
            "n_pos": 4,
            "n_neg": 6,
            "line": 300,
            "by_region": {},
            "density_radius": 500,
            "wave_positions": {},
        }
        payload = expand.train_models(
            [
                {
                    "region_id": "chr2_56",
                    "chrom": "chr2",
                    "pos": 10,
                    "ref": "A",
                    "alt": "G",
                    "norm_ref": "A",
                    "norm_alt": "G",
                    "ref_len": 1,
                    "alt_len": 1,
                    "span": 0,
                    "snp": 1,
                    "ins": 0,
                    "deletion": 0,
                    "y": 1,
                }
            ],
            summary,
        )
        self.assertFalse(payload["hg002_m1_train"])
        self.assertFalse(payload["ready_300"])
        self.assertFalse(payload["coverage_m1_train"])
        self.assertIsNone(payload["deployed"])
        clean = expand.train_clean_models(
            [
                {
                    "region_id": "chr2_56",
                    "chrom": "chr2",
                    "pos": 10,
                    "ref": "A",
                    "alt": "G",
                    "norm_ref": "A",
                    "norm_alt": "G",
                    "ref_len": 1,
                    "alt_len": 1,
                    "span": 0,
                    "snp": 1,
                    "ins": 0,
                    "deletion": 0,
                    "y": 1,
                }
            ],
            summary,
            {"status": "skipped"},
        )
        self.assertFalse(clean["hg002_m1_train"])
        self.assertFalse(clean["ready_300"])
        self.assertFalse(clean["coverage_m1_train"])
        self.assertIsNone(clean["deployed"])
        self.assertNotIn("wave_density_500", expand.CLEAN_GATE_FEATURES)


class Hg002AnnotFeatureTests(unittest.TestCase):
    def test_reference_context_and_overlap(self) -> None:
        import hg002_annot

        dna = "N" * 10 + "AAAAACGCGT" + "N" * 10
        start0 = 1000
        pos_1 = 1013
        tables = {
            "simpleRepeat": [(1010, 1015, {"chromStart": 1010, "chromEnd": 1015})],
            "rmsk": [(1010, 1020, {"genoStart": 1010, "genoEnd": 1020, "repClass": "LINE"})],
            "genomicSuperDups": [],
        }
        feats = hg002_annot.d_features_at(dna, start0, pos_1, tables)
        self.assertGreaterEqual(feats["ref_homopolymer_run"], 5)
        self.assertEqual(feats["in_simple_repeat"], 1)
        self.assertEqual(feats["in_rmsk"], 1)
        self.assertEqual(feats["rmsk_class"], hg002_annot.RMSK_CLASS["LINE"])
        self.assertEqual(feats["in_segdup"], 0)
        self.assertGreater(feats["gc_50"], 0)
        self.assertGreaterEqual(feats["cpg_count_200"], 1)


class Hg002ExpandWrittenTests(unittest.TestCase):
    def test_pilot_json_is_script_generated(self) -> None:
        path = ROOT / "results" / "human" / "hg002_expand_pilot.json"
        if not path.is_file():
            self.skipTest("hg002_expand_pilot.json not written yet")
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(doc.get("generated_by"), "pipeline/human_m1_hg002_expand.py")
        self.assertIn("pos_per_mb", doc)
        self.assertIn("extrapolated_pos_60mb", doc)
        self.assertIn("stop", doc)
        self.assertIn("regions", doc)
        if doc.get("stop"):
            self.assertLess(float(doc.get("extrapolated_pos_60mb") or 0), int(doc.get("line") or 300))

    def test_expanded_labels_stay_small(self) -> None:
        path = ROOT / "results" / "human" / "hg002_truth_labels_expanded.json"
        if not path.is_file():
            self.skipTest("expanded labels not written yet")
        self.assertLessEqual(path.stat().st_size, expand.PUBLIC_LABELS_LIMIT)
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertIn(doc.get("row_storage"), {"all", "seeded_sample"})

    def test_annot_probe_is_script_generated(self) -> None:
        path = ROOT / "results" / "human" / "hg002_annot_probe.json"
        if not path.is_file():
            self.skipTest("hg002_annot_probe.json not written yet")
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(doc.get("generated_by"), "pipeline/human_m1_hg002_expand.py")
        self.assertIn("probe_tile", doc)
        self.assertIn("n_tiles", doc)
        self.assertIn("files", doc)
        self.assertIn("source", doc)

    def test_clean_json_gate_excludes_oracle_and_coverage(self) -> None:
        path = ROOT / "results" / "models" / "human_m1_hg002_clean.json"
        if not path.is_file():
            self.skipTest("human_m1_hg002_clean.json not written yet")
        old = json.loads((ROOT / "results" / "models" / "human_m1_hg002.json").read_text(encoding="utf-8"))
        doc = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "human_m1_hg002_clean.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        self.assertEqual(doc.get("generated_by"), "pipeline/human_m1_hg002_expand.py")
        self.assertFalse(doc.get("coverage_m1_train"))
        self.assertEqual(public["hg002_m1_train"], doc["hg002_m1_train"])
        v2_path = ROOT / "results" / "models" / "human_m1_hg002_v2.json"
        if v2_path.is_file():
            v2 = json.loads(v2_path.read_text(encoding="utf-8"))
            self.assertEqual(bool(feasibility["gates"].get("hg002_m1_train")), bool(v2.get("hg002_m1_train")))
        else:
            self.assertEqual(bool(feasibility["gates"].get("hg002_m1_train")), bool(doc["hg002_m1_train"]))
        self.assertEqual(bool(feasibility["gates"].get("coverage_m1_train")), bool(old.get("coverage_m1_train")))
        ad_names = ((doc.get("models") or {}).get("ad") or {}).get("features") or []
        self.assertNotIn("wave_density_500", ad_names)
        self.assertNotIn("site_density_500", ad_names)
        if doc.get("hg002_m1_train"):
            self.assertTrue(doc.get("ad_beats_type_snp"))
            self.assertTrue(doc.get("d_beats_a"))
            self.assertTrue(doc.get("ready_300"))
            self.assertNotEqual(doc.get("deployed"), "type_snp")
        elif doc.get("status") == "compared":
            self.assertIn(doc.get("deployed"), {"type_snp", None})


if __name__ == "__main__":
    unittest.main()
