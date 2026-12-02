import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import giab_highconf
import remote_probe


class GiabHighconfTest(unittest.TestCase):
    def test_probe_lists_highconf_bed(self) -> None:
        ids = [item["id"] for item in remote_probe.URLS]
        self.assertIn("giab-hg002-highconf-bed", ids)
        self.assertIn("giab-hg002-highconf-readme", ids)
        self.assertIn("giab-hg002-smallvar-vcf", ids)
        self.assertIn("giab-hg002-smallvar-tbi", ids)
        bed = next(item for item in remote_probe.URLS if item["id"] == "giab-hg002-highconf-bed")
        self.assertIn("NISTv4.2.1", bed["url"])
        self.assertIn("benchmark_noinconsistent.bed", bed["url"])

    def test_window_is_one_based_inclusive(self) -> None:
        w0, w1 = giab_highconf.window_half_open(31980000, 32050000)
        self.assertEqual(w0, 31979999)
        self.assertEqual(w1, 32050000)
        self.assertEqual(w1 - w0, 70001)
        self.assertEqual(giab_highconf.overlap_bp(w0, w1, 31980000, 31980100), 100)
        self.assertEqual(giab_highconf.overlap_bp(w0, w1, 0, 10), 0)

    def test_merged_contains_uses_zero_based_point(self) -> None:
        intervals = giab_highconf.merge_intervals([(10, 20), (20, 25), (40, 50)])
        self.assertEqual(intervals, [(10, 25), (40, 50)])
        self.assertTrue(giab_highconf.contains(intervals, 11))
        self.assertTrue(giab_highconf.contains(intervals, 25))
        self.assertFalse(giab_highconf.contains(intervals, 10))
        self.assertFalse(giab_highconf.contains(intervals, 26))
        self.assertTrue(giab_highconf.contains(intervals, 41))

    def test_chrom_key(self) -> None:
        self.assertEqual(giab_highconf.chrom_key("6"), "chr6")
        self.assertEqual(giab_highconf.chrom_key("chr6"), "chr6")
        self.assertEqual(giab_highconf.chrom_key("CHR6"), "chr6")

    def test_cut_window_clips_intervals(self) -> None:
        bed = {"chr6": [(31979000, 31980100), (32049000, 32060000)]}
        window = {"id": "c4", "chrom": "chr6", "start": 31980000, "end": 32050000}
        cut = giab_highconf.cut_window(window, bed)
        self.assertEqual(cut["window_bp"], 70001)
        self.assertEqual(cut["n_intervals"], 2)
        self.assertEqual(cut["intervals"][0], [31979999, 31980100])
        self.assertEqual(cut["overlap_bp"], 101 + 1000)

    def test_compact_public_drops_interval_lists(self) -> None:
        compact = giab_highconf.compact_public(
            {
                "generated_by": "pipeline/giab_highconf.py",
                "status": "compared",
                "note": "test",
                "source": {"id": "giab-hg002-highconf-bed", "url": "x", "bytes": 12, "present": True, "sha256": "abc"},
                "windows": {
                    "c4": {
                        "chrom": "chr6",
                        "start": 1,
                        "end": 10,
                        "window_bp": 10,
                        "overlap_bp": 4,
                        "fraction": 0.4,
                        "n_intervals": 1,
                        "intervals": [[1, 5]],
                    }
                },
                "m1": {"status": "labeled", "n": 3, "n_in": 2, "n_out": 1, "n_pos_in": 1, "n_neg_in": 1, "coverage_m1_train": False},
            }
        )
        self.assertNotIn("intervals", compact["windows"]["c4"])
        self.assertNotIn("sha256", compact["source"])
        self.assertEqual(compact["m1"]["coverage_m1_train"], False)

    def test_public_lockstep_when_compared(self) -> None:
        disk = ROOT / "results" / "human" / "giab_highconf.json"
        public = ROOT / "web" / "public" / "giab_highconf.json"
        if not disk.is_file() or not public.is_file():
            self.skipTest("giab_highconf.json not written yet")
        left = json.loads(disk.read_text(encoding="utf-8"))
        right = json.loads(public.read_text(encoding="utf-8"))
        self.assertEqual(left["status"], right["status"])
        if left["status"] != "compared":
            return
        for region_id, row in left["windows"].items():
            self.assertEqual(right["windows"][region_id]["overlap_bp"], row["overlap_bp"])
            self.assertEqual(right["windows"][region_id]["window_bp"], row["window_bp"])
        self.assertEqual(left["m1"].get("n_in"), right["m1"].get("n_in"))
        self.assertEqual(left["m1"].get("coverage_m1_train"), right["m1"].get("coverage_m1_train"))
        features_path = ROOT / "results" / "models" / "human_m1_features.json"
        models_path = ROOT / "results" / "models.json"
        if features_path.is_file() and models_path.is_file():
            features = json.loads(features_path.read_text(encoding="utf-8"))
            models = json.loads(models_path.read_text(encoding="utf-8"))
            self.assertEqual(models["gates"].get("coverage_m1_train"), features.get("coverage_m1_train"))


if __name__ == "__main__":
    unittest.main()
