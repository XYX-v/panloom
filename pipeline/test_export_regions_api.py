import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in sys.path:
    sys.path.insert(0, str(ROOT / "pipeline"))

from export_regions_api import build_failures, build_regions, export_api


class ExportRegionsApiTest(unittest.TestCase):
    def test_c4_gbz_count_is_not_the_sv_schematic(self) -> None:
        doc = build_regions()
        c4 = next(item for item in doc["regions"] if item["id"] == "c4")
        self.assertGreaterEqual(c4["gbz"]["node_count"], 1000)
        self.assertEqual(c4["sv"]["node_count"], 35)
        self.assertEqual(c4["sv"]["path_count"], 0)
        self.assertEqual(c4["gbz"]["walks"], "inline")
        self.assertEqual(c4["gbz"]["named_sample_paths"], 0)
        self.assertEqual(c4["node_count"], c4["gbz"]["node_count"])
        self.assertGreaterEqual(c4["gbz"]["path_count"], 1)
        amy1 = next(item for item in doc["regions"] if item["id"] == "amy1")
        self.assertEqual(amy1["gbz"]["walks"], "deferred")
        self.assertGreater(amy1["gbz"]["path_count"], 0)
        self.assertEqual(amy1["gbz"]["named_sample_paths"], 0)
        kir = next(item for item in doc["regions"] if item["id"] == "kir")
        self.assertEqual(kir["gbz"]["walks"], "deferred")
        self.assertGreater(kir["gbz"]["path_count"], 0)
        self.assertEqual(kir["gbz"]["named_sample_paths"], 0)
        ecoli = next(item for item in doc["regions"] if item["id"] == "ecoli")
        self.assertEqual(ecoli["gbz"]["walks"], "none")
        self.assertGreater(ecoli["sv"]["node_count"], 1000)

    def test_failures_copy_examples_without_inventing(self) -> None:
        doc = build_failures()
        c4 = doc["regions"]["c4"]["records"]
        self.assertTrue(c4)
        self.assertLessEqual(len(c4), 80)
        self.assertTrue(all(row.get("category") != "match" for row in c4))
        self.assertIn("pos", c4[0])
        ecoli = doc["regions"]["ecoli"]
        self.assertTrue(ecoli["records"])
        self.assertTrue(all("reason" in row for row in ecoli["records"]))
        self.assertTrue(ecoli["m1"])
        self.assertTrue(all("reason" in row for row in ecoli["m1"]))

    def test_write_roundtrip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = export_api(Path(tmp))
            regions = json.loads((Path(tmp) / "regions.json").read_text(encoding="utf-8"))
            c4 = next(item for item in regions["regions"] if item["id"] == "c4")
            self.assertGreaterEqual(c4["gbz"]["node_count"], 1000)
            self.assertTrue((Path(tmp) / "failures.json").is_file())
            self.assertIn("regions", out)


if __name__ == "__main__":
    unittest.main()
