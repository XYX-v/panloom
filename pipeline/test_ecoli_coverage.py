import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import ecoli_coverage


class EcoliCoverageTest(unittest.TestCase):
    def test_complement_and_overlap(self) -> None:
        gaps = ecoli_coverage.complement([(10, 20), (30, 40)], 50)
        self.assertEqual(gaps, [(0, 10), (20, 30), (40, 50)])
        self.assertEqual(ecoli_coverage.uncovered_bp(gaps, 0, 10), 10)
        self.assertEqual(ecoli_coverage.uncovered_bp(gaps, 12, 18), 0)
        self.assertEqual(ecoli_coverage.uncovered_bp(gaps, 8, 12), 2)

    def test_occ_mean_weights_by_overlap(self) -> None:
        rows = [(0, 10, 18.0), (10, 20, 2.0)]
        self.assertEqual(ecoli_coverage.occ_mean(rows, 0, 10), 18.0)
        self.assertEqual(ecoli_coverage.occ_mean(rows, 5, 15), 10.0)

    def test_lockstep_keeps_event_gate_closed(self) -> None:
        path = ROOT / "results" / "models" / "ecoli_coverage.json"
        if not path.is_file():
            self.skipTest("ecoli_coverage.json not written yet")
        import json

        payload = json.loads(path.read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "ecoli_coverage.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["n"], public["n"])
        self.assertEqual(payload["n_pos"], public["n_pos"])
        self.assertEqual(payload["n_neg"], public["n_neg"])
        self.assertFalse(payload["ecoli_m1_train"])
        self.assertGreaterEqual(payload["n_neg"], 300)
        self.assertGreaterEqual(payload["n_pos"], 300)


if __name__ == "__main__":
    unittest.main()
