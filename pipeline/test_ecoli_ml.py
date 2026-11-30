import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class EcoliMlTest(unittest.TestCase):
    def test_human_gates_stay_closed_and_ecoli_metrics_are_finite(self) -> None:
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "models.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        metrics = json.loads((ROOT / "results" / "models" / "ecoli_metrics.json").read_text(encoding="utf-8"))
        human = json.loads((ROOT / "results" / "c4" / "reconcile.json").read_text(encoding="utf-8"))
        self.assertEqual(models, public)
        self.assertEqual(models["gates"]["m1_train"], feasibility["gates"]["m1_train"])
        self.assertEqual(models["gates"]["m2_train"], feasibility["gates"]["m2_train"])
        self.assertTrue(models["gates"]["ecoli_m1_explore"])
        self.assertTrue(models["gates"]["ecoli_m2_train"])
        self.assertEqual(models["gates"]["ecoli_m1_train"], not feasibility["ecoli"]["below_human_line"])
        self.assertEqual(human["status"], "compared")
        self.assertEqual(feasibility["gates"], models["gates"])
        self.assertIn("uncovered", feasibility["ecoli"]["m1_categories"])
        self.assertIn("writing_diff", feasibility["ecoli"]["m1_categories"])
        auroc = metrics["m1"]["gbdt"]["auroc"]
        self.assertIsInstance(auroc, float)
        self.assertGreater(auroc, 0.0)
        self.assertLess(auroc, 1.0)
        self.assertIn("auprc_neg", metrics["m1"]["gbdt"])
        self.assertIn("gbdt_no_size", metrics["m1"])
        self.assertIn("gbdt_no_occ", metrics["m1"])
        self.assertIn("no_occ", metrics["m1_ablation_auroc"])
        acc = metrics["m2"]["random:0.2"]["nn"]["accuracy_mean"]
        self.assertGreater(acc, 0.0)
        self.assertLessEqual(acc, 1.0)
        self.assertGreaterEqual(metrics["m2"]["random:0.2"]["nn"]["repeats"], 30)
        self.assertIn("contiguous:0.2", metrics["m2"])
        self.assertIn("balanced_accuracy_mean", metrics["m2"]["random:0.2"]["majority"])
        self.assertEqual(metrics["m2_examples"][0]["model"], "mlp")
        paired = metrics["m2_paired"]["random:0.2"]["accuracy"]
        self.assertIn("ci", paired)
        self.assertEqual(len(paired["ci"]), 2)
        self.assertIn("shell", metrics["m2_paired"]["random:0.2"])
        self.assertIn("cloud", metrics["m2_paired"]["random:0.2"])
        failures = json.loads((ROOT / "results" / "models" / "m1_failures.json").read_text(encoding="utf-8"))
        self.assertEqual(len(failures["examples"]), 30)
        self.assertFalse(models["gates"]["ecoli_m1_train"])
        self.assertTrue(any("300" in note for note in models["notes"]))
        self.assertIn("type_only", metrics["m1_audit"])
        self.assertIn("shuffled_labels", metrics["m1_audit"])
        self.assertIn("random_features", metrics["m1_audit"])
        self.assertIn("n_writing_diff", metrics["m1_covered"])
        self.assertIn("without_iai39", metrics["m1_no_iai39"])
        self.assertIn("by_method", metrics["m2_gene_block"])
        self.assertIn("non_core", metrics["m2_gene_block"]["by_method"]["mlp"]["bins"])
        paper = (ROOT / "docs" / "paper.md").read_text(encoding="utf-8")
        self.assertIn("## 4 结果", paper)
        self.assertIn("## 5 讨论", paper)
        self.assertGreater(len(paper), 5000)


if __name__ == "__main__":
    unittest.main()
