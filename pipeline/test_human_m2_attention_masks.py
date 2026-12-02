import json
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import human_m2
import human_m2_attention
import human_m2_attention_masks


class AttentionMaskTests(unittest.TestCase):
    def test_protocols_match_spec(self) -> None:
        labels = [item[0] for item in human_m2_attention_masks.PROTOCOLS]
        self.assertEqual(labels, ["random:0.05", "random:0.20", "random:0.50", "contiguous:0.20"])
        fracs = [item[1] for item in human_m2_attention_masks.PROTOCOLS]
        self.assertEqual(fracs, [0.05, 0.20, 0.50, 0.20])
        self.assertEqual([item[2] for item in human_m2_attention_masks.PROTOCOLS], [False, False, False, True])
        self.assertEqual(human_m2_attention_masks.METHODS, ("majority", "nn", "attention"))

    def test_tau_comes_from_attention_file(self) -> None:
        path = ROOT / "results" / "models" / "human_m2_attention.json"
        if not path.is_file():
            self.skipTest("human_m2_attention.json not written yet")
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(human_m2_attention_masks.load_tau(), doc["tau"]["chosen"])

    def test_three_methods_on_a_synthetic_mask(self) -> None:
        train = np.array([[0, 1, 0, 1], [1, 1, 1, 0], [0, 0, 0, 0]], dtype=np.int16)
        query = np.array([[0, 1, 0, 9]], dtype=np.int16)
        mask = np.array([False, False, False, True])
        hats = human_m2_attention_masks.predict_three(train, query, mask, 0.01)
        self.assertEqual(set(hats), {"majority", "nn", "attention"})
        nn = human_m2.nearest_batch(train, query, mask)
        hard = human_m2_attention.attention_batch(train, query, mask, 0.01)
        self.assertEqual(int(hats["nn"][0, 3]), int(nn[0, 3]))
        self.assertEqual(int(hats["attention"][0, 3]), int(hard[0, 3]))

    def test_lockstep_public_matches_results(self) -> None:
        path = ROOT / "results" / "models" / "human_m2_attention_masks.json"
        public_path = ROOT / "web" / "public" / "human_m2_attention_masks.json"
        if not path.is_file() or not public_path.is_file():
            self.skipTest("human_m2_attention_masks.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads(public_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["generated_by"], public["generated_by"])
        self.assertEqual(payload["tau"], public["tau"])
        self.assertEqual(payload["repeats"], 5)
        self.assertEqual(payload["repeats"], public["repeats"])
        self.assertEqual(sorted(payload["windows"]), sorted(public["windows"]))
        for label in ("random:0.05", "random:0.20", "random:0.50", "contiguous:0.20"):
            self.assertIn(label, payload["masks"])
            self.assertIn(label, public["masks"])
            for name in ("majority", "nn", "attention"):
                self.assertAlmostEqual(payload["masks"][label][name]["accuracy_mean"], public["masks"][label][name])
                self.assertIn("rare", payload["masks"][label][name]["bins"])
                self.assertIn("mid", payload["masks"][label][name]["bins"])
                self.assertIn("common", payload["masks"][label][name]["bins"])
        for k in ("1", "3", "5"):
            self.assertIn(k, payload["leakage"]["by_k"])
            self.assertAlmostEqual(
                payload["leakage"]["by_k"][k]["attention"]["accuracy_drop"],
                public["leakage"][k]["attention_drop"],
            )
            self.assertAlmostEqual(
                payload["leakage"]["by_k"][k]["nn"]["accuracy_drop"],
                public["leakage"][k]["nn_drop"],
            )
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        public_models = json.loads((ROOT / "web" / "public" / "models.json").read_text(encoding="utf-8"))
        self.assertEqual(public_models, models)
        if models.get("metrics", {}).get("human_m2", {}).get("deployed") == "attention":
            self.assertIn("attention", (models["metrics"]["human_m2"].get("site_block") or {}))
            self.assertIn("random:0.05", (models["metrics"]["human_m2"].get("attention_masks") or {}))


if __name__ == "__main__":
    unittest.main()
