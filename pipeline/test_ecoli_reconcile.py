import json
import unittest
from pathlib import Path

from ecoli_reconcile import is_snv
from reconcile import Allele

ROOT = Path(__file__).resolve().parents[1]


class EcoliReconcileTest(unittest.TestCase):
    def test_single_base_substitutions_are_snvs(self) -> None:
        self.assertTrue(is_snv(Allele(1, "A", "G")))
        self.assertFalse(is_snv(Allele(1, "A", "")))
        self.assertFalse(is_snv(Allele(1, "", "T")))
        self.assertFalse(is_snv(Allele(1, "AT", "GC")))

    def test_results_compare_ecoli_and_leave_human_windows_empty(self) -> None:
        doc = json.loads((ROOT / "results" / "ecoli" / "reconcile.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.reconcile.json").read_text(encoding="utf-8"))
        human = json.loads((ROOT / "results" / "c4" / "reconcile.json").read_text(encoding="utf-8"))
        gates = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        self.assertEqual(doc["status"], "compared")
        self.assertEqual(public["totals"], doc["totals"])
        self.assertEqual(human["status"], "compared")
        self.assertGreater(len(human["records"]), 0)
        self.assertIn("m1_train", gates["gates"])
        self.assertIn("m2_train", gates["gates"])
        for key in ("match", "graph_only", "linear_only", "allele_mismatch", "incomparable"):
            self.assertIn(key, doc["totals"])
        self.assertGreaterEqual(len(doc["strains"]), 4)
        summed = {key: 0 for key in doc["totals"]}
        for row in doc["strains"]:
            self.assertGreater(row["linear_snv"], 0)
            for key, value in row["counts"].items():
                summed[key] += value
        self.assertEqual(summed, doc["totals"])
        self.assertEqual(sum(doc["totals"].values()), len(doc["records"]))
        self.assertGreater(len(doc["records"]), 0)
        self.assertEqual(public["records"], doc["records"])


if __name__ == "__main__":
    unittest.main()
