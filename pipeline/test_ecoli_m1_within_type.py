import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import ecoli_m1_within_type


class EcoliM1WithinTypeTests(unittest.TestCase):
    def test_nontype_row_has_no_type_indicator(self) -> None:
        sample = {
            "ref": "AAAA",
            "alt": "A",
            "in_repeat": True,
            "x": [4, 1, 3, 3, 1, 1, 0.4, 0.2, 0.5, 0.3, 0.0, 1.0, 0.0, 1.3, 1.6, 2.0],
            "kind": "del",
        }
        row = ecoli_m1_within_type.nontype_row(sample)
        self.assertEqual(len(row), 8)
        self.assertEqual(row[4], 1.0)
        self.assertGreater(ecoli_m1_within_type.homopolymer_run("AAAAC"), 3)
        self.assertEqual(ecoli_m1_within_type.gc_frac("GC"), 1.0)
        self.assertEqual(ecoli_m1_within_type.KINDS, ("ins", "del", "sub", "complex"))

    def test_written_json_keeps_event_gate_closed(self) -> None:
        path = ROOT / "results" / "models" / "ecoli_m1_within_type.json"
        if not path.is_file():
            self.skipTest("ecoli_m1_within_type.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "ecoli_m1_within_type.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        self.assertFalse(payload["ecoli_m1_train"])
        self.assertFalse(feasibility["gates"]["ecoli_m1_train"])
        self.assertEqual(public["ecoli_m1_train"], False)
        self.assertEqual(public["signal_survives"], payload["signal_survives"])
        self.assertEqual(public["n"], payload["n"])
        for kind in ecoli_m1_within_type.KINDS:
            self.assertIn(kind, payload["by_type"])
            row = payload["by_type"][kind]
            self.assertIn("gbdt", row)
            self.assertIn("type_only", row)
            self.assertIn("nontype", row)
            self.assertIn("majority", row)
        self.assertIn("nontype", payload["pooled"])
        self.assertNotIn("is_ins", payload["features_nontype"])
        self.assertNotIn("is_del", payload["features_nontype"])
        card = (ROOT / "docs" / "model-card-m1.md").read_text(encoding="utf-8")
        self.assertIn("## 大肠杆菌类型内", card)


if __name__ == "__main__":
    unittest.main()
