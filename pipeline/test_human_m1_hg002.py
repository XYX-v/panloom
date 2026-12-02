import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import hg002_truth_probe
import human_m1_hg002


class Hg002TruthProbeTests(unittest.TestCase):
    def test_find_hg002_is_exact(self) -> None:
        found = hg002_truth_probe.find_hg002(
            ["HG00146", "HG002", "HG00232", "NA24385", "HG00290"]
        )
        names = [item["sample"] for item in found["hits"]]
        self.assertEqual(names, ["HG002", "NA24385"])
        self.assertTrue(found["present"])
        self.assertEqual(found["hits"][0]["haplotypes"], ["HG002#1", "HG002#2"])
        self.assertEqual(found["hits"][0]["haplotype_call_indices"], [2, 3])

    def test_probe_json_lists_only_hg002(self) -> None:
        path = ROOT / "results" / "human" / "hg002_truth_probe.json"
        if not path.is_file():
            self.skipTest("hg002_truth_probe.json not written yet")
        doc = json.loads(path.read_text(encoding="utf-8"))
        hits = ((doc.get("wave") or {}).get("hg002") or {}).get("hits") or []
        names = [item["sample"] for item in hits]
        self.assertEqual(names, ["HG002"])
        self.assertTrue(((doc.get("wave") or {}).get("hg002") or {}).get("present"))
        self.assertEqual((doc.get("truth") or {}).get("url"), hg002_truth_probe.TRUTH_URL)
        self.assertIn((doc.get("slice_plan") or {}).get("method"), {"tabix_range", "local_download", "stop"})


class Hg002LabelTests(unittest.TestCase):
    def test_normalize_left_trims_indel_and_snp(self) -> None:
        self.assertEqual(human_m1_hg002.normalize_allele(10, "AC", "AT"), (11, "C", "T"))
        self.assertEqual(human_m1_hg002.normalize_allele(10, "GAT", "GT"), (10, "GA", "G"))
        self.assertEqual(human_m1_hg002.normalize_allele(5, "A", "G"), (5, "A", "G"))

    def test_het_hom_indel_and_missing_labels(self) -> None:
        intervals = [(99, 200)]
        truth = [
            {"chrom": "chr1", "pos": 100, "ref": "A", "alts": ["G"], "filter": "PASS", "gt": "0/1"},
            {"chrom": "chr1", "pos": 110, "ref": "C", "alts": ["T"], "filter": "PASS", "gt": "1/1"},
            {"chrom": "chr1", "pos": 120, "ref": "GAT", "alts": ["GT"], "filter": "PASS", "gt": "0|1"},
            {"chrom": "chr1", "pos": 130, "ref": "A", "alts": ["C"], "filter": "PASS", "gt": "0/1"},
            {"chrom": "chr1", "pos": 140, "ref": "G", "alts": ["A"], "filter": "PASS", "gt": "./."},
            {"chrom": "chr1", "pos": 150, "ref": "T", "alts": ["A"], "filter": "PASS", "gt": "0/1"},
            {"chrom": "chr1", "pos": 160, "ref": "A", "alts": ["G"], "filter": "LowQual", "gt": "0/1"},
            {"chrom": "chr1", "pos": 50, "ref": "A", "alts": ["G"], "filter": "PASS", "gt": "0/1"},
        ]
        wave = [
            {"chrom": "chr1", "pos": 100, "ref": "A", "alts": ["G"], "filter": "PASS", "gt": "0|1"},
            {"chrom": "chr1", "pos": 110, "ref": "C", "alts": ["T"], "filter": "PASS", "gt": "0/1"},
            {"chrom": "chr1", "pos": 120, "ref": "GA", "alts": ["G"], "filter": "PASS", "gt": "1|0"},
            {"chrom": "chr1", "pos": 140, "ref": "G", "alts": ["A"], "filter": "PASS", "gt": ".|."},
            {"chrom": "chr1", "pos": 150, "ref": "T", "alts": ["A"], "filter": "PASS", "gt": "./."},
        ]
        labeled, counts = human_m1_hg002.label_truth_rows(truth, wave, intervals, "c4")
        by_pos = {row["pos"]: row for row in labeled}
        self.assertEqual(by_pos[100]["y"], 0)
        self.assertEqual(by_pos[100]["category"], "match")
        self.assertEqual(by_pos[110]["y"], 0)
        self.assertEqual(by_pos[120]["y"], 0)
        self.assertEqual(by_pos[120]["norm_pos"], 120)
        self.assertEqual(by_pos[120]["norm_ref"], "GA")
        self.assertEqual(by_pos[120]["norm_alt"], "G")
        self.assertEqual(by_pos[130]["y"], 1)
        self.assertEqual(by_pos[130]["category"], "miss")
        self.assertNotIn(140, by_pos)
        self.assertNotIn(150, by_pos)
        self.assertNotIn(160, by_pos)
        self.assertNotIn(50, by_pos)
        self.assertGreaterEqual(counts["n_missing"], 2)
        self.assertEqual(counts["n_pos"], 1)
        self.assertEqual(counts["n_neg"], 3)

    def test_features_drop_frequency_and_label_source(self) -> None:
        for name in human_m1_hg002.FREQ_BANNED:
            self.assertNotIn(name, human_m1_hg002.FEATURE_NAMES)
        joined = " ".join(human_m1_hg002.FEATURE_NAMES)
        self.assertNotIn("wave_af", joined)
        self.assertNotIn("in_giab", joined)
        self.assertNotIn("category", human_m1_hg002.FEATURE_NAMES)
        self.assertIn("homopolymer_run", human_m1_hg002.FEATURE_NAMES)
        self.assertIn("site_density_500", human_m1_hg002.FEATURE_NAMES)
        rows = [
            {
                "ref_len": 1,
                "alt_len": 1,
                "span": 0,
                "snp": 1,
                "ins": 0,
                "deletion": 0,
                "site_density_500": 4,
                "edge_distance": 8,
                "bubble_member_bp": 2,
                "bubble_n_members": 1,
                "bubble_is_tip": 0,
                "gc_frac": 0.5,
                "homopolymer_run": 3,
                "dinuc_run": 2,
                "y": 1,
            }
        ]
        x, y = human_m1_hg002.matrix(rows)
        self.assertEqual(x.shape, (1, len(human_m1_hg002.FEATURE_NAMES)))
        self.assertEqual(y.tolist(), [1])

    def test_written_json_follows_gate_rule(self) -> None:
        path = ROOT / "results" / "models" / "human_m1_hg002.json"
        if not path.is_file():
            self.skipTest("human_m1_hg002.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "human_m1_hg002.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        labels_expanded = ROOT / "results" / "human" / "hg002_truth_labels_expanded.json"
        labels_five = ROOT / "results" / "human" / "hg002_truth_labels.json"
        generated = str(payload.get("generated_by") or "")
        self.assertEqual(public["hg002_m1_train"], payload["hg002_m1_train"])
        self.assertFalse(payload.get("coverage_m1_train"))
        clean_path = ROOT / "results" / "models" / "human_m1_hg002_clean.json"
        if clean_path.is_file():
            clean = json.loads(clean_path.read_text(encoding="utf-8"))
            self.assertEqual(bool(feasibility["gates"].get("hg002_m1_train")), bool(clean.get("hg002_m1_train")))
            self.assertFalse(clean.get("coverage_m1_train"))
        else:
            self.assertEqual(bool(feasibility["gates"].get("hg002_m1_train")), bool(payload["hg002_m1_train"]))
        if "expand" in generated:
            if labels_expanded.is_file():
                labels = json.loads(labels_expanded.read_text(encoding="utf-8"))
                self.assertEqual(labels.get("n_pos"), payload.get("n_pos"))
                self.assertEqual(labels.get("n_neg"), payload.get("n_neg"))
            else:
                five = json.loads(labels_five.read_text(encoding="utf-8"))
                self.assertIsNotNone(payload.get("n_pos"))
                self.assertNotEqual(
                    payload.get("n_pos"),
                    five.get("n_pos"),
                    "expand JSON must not be checked against five-window labels; expanded labels are gitignored",
                )
        else:
            labels = json.loads(labels_five.read_text(encoding="utf-8"))
            self.assertEqual(labels.get("n_pos"), payload.get("n_pos"))
            self.assertEqual(labels.get("n_neg"), payload.get("n_neg"))
        for name in human_m1_hg002.FREQ_BANNED:
            self.assertNotIn(name, payload.get("features") or [])
        if payload.get("hg002_m1_train"):
            self.assertTrue(payload.get("ready_300"))
            self.assertGreaterEqual(payload.get("n_pos") or 0, 300)
            self.assertGreaterEqual(payload.get("n_neg") or 0, 300)
            self.assertNotEqual(payload.get("deployed"), "type_snp")
            delta = ((payload.get("delta_vs_type_snp") or {}).get(payload.get("deployed")) or {}).get("auroc") or {}
            self.assertGreater(delta.get("mean") or 0, 0)
            self.assertGreater((delta.get("ci") or [0, 0])[0], 0)
        elif payload.get("status") == "compared":
            self.assertIn(payload.get("deployed"), {"type_snp", None})


if __name__ == "__main__":
    unittest.main()
