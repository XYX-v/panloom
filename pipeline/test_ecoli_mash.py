import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class EcoliMashTest(unittest.TestCase):
    def test_lockstep_does_not_deploy_a_loss(self) -> None:
        path = ROOT / "results" / "models" / "ecoli_mash.json"
        if not path.is_file():
            self.skipTest("ecoli_mash.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "ecoli_mash.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["beats_mlp_and_majority_non_core"], public["beats_mlp_and_majority_non_core"])
        self.assertEqual(payload["deployed_on_figure"], public["deployed_on_figure"])
        self.assertFalse(payload["beats_mlp_and_majority_non_core"])
        self.assertAlmostEqual(payload["mash"]["non_core_accuracy"], public["mash_non_core"])
        self.assertAlmostEqual(payload["mlp_gene_block"]["non_core_mlp"], public["mlp_non_core"])
        self.assertLess(payload["mash"]["non_core_accuracy"], payload["mlp_gene_block"]["non_core_mlp"])


if __name__ == "__main__":
    unittest.main()
