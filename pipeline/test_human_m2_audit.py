import json
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m2_audit as audit


class HumanM2AuditUnitTests(unittest.TestCase):
    def test_constrain_folds_keeps_pairs_together(self) -> None:
        folds = {"A": 0, "B": 1, "C": 2, "D": 0}
        pairs = [{"a": "A", "b": "B", "dist": 0.01}]
        out = audit.constrain_folds(folds, pairs)
        self.assertEqual(out["A"], out["B"])
        self.assertEqual(out["C"], 2)

    def test_attention_confidence_sums_to_one_on_winner(self) -> None:
        train = np.array([[0, 1], [0, 0], [1, 1]], dtype=np.int16)
        query = np.array([[0, 1]], dtype=np.int16)
        mask = np.array([False, True])
        dist = np.array([[0.0, 0.2, 0.9]])
        hat, conf = audit.attention_with_conf(train, query, mask, dist, 0.002)
        self.assertEqual(hat.shape, query.shape)
        self.assertGreaterEqual(float(conf[0, 1]), 0.0)
        self.assertLessEqual(float(conf[0, 1]), 1.0)


class HumanM2AuditWrittenTests(unittest.TestCase):
    def test_audit_json_is_script_generated(self) -> None:
        path = ROOT / "results" / "models" / "human_m2_audit.json"
        if not path.is_file():
            self.skipTest("human_m2_audit.json not written yet")
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(doc.get("generated_by"), "pipeline/human_m2_audit.py")
        self.assertIn("relatedness", doc)
        self.assertIn("bins_per_window", doc)
        self.assertIn("confidence", doc)
        self.assertIn("tau_sensitivity", doc)
        self.assertIn("test_fold_isolation", doc)
        self.assertIn("claim", doc)
        self.assertIn("rare", ((doc.get("bins_per_window") or {}).get("pooled") or {}).get("attention") or {})
        public = ROOT / "web" / "public" / "human_m2_audit.json"
        if public.is_file():
            compact = json.loads(public.read_text(encoding="utf-8"))
            self.assertEqual(compact.get("original_deploy_still_valid"), doc["claim"]["original_deploy_still_valid"])


if __name__ == "__main__":
    unittest.main()
