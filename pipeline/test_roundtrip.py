import json
import unittest
from pathlib import Path

from roundtrip import N, OUT, run_roundtrip

ROOT = Path(__file__).resolve().parents[1]


class RoundtripTest(unittest.TestCase):
    def test_one_hundred_thousand_points(self) -> None:
        payload = run_roundtrip()
        self.assertEqual(payload["n"], N)
        self.assertGreaterEqual(payload["n"], 100_000)
        self.assertEqual(payload["n_mismatch"], 0)
        self.assertEqual(payload["n"], payload["n_mapped"] + payload["n_unmapped"])
        self.assertEqual(payload["consistent_rate"], 1.0)
        stored = json.loads(OUT.read_text(encoding="utf-8"))
        self.assertEqual(stored["n"], payload["n"])
        self.assertEqual(stored["n_mismatch"], 0)
        self.assertTrue((ROOT / "results" / "coordinates_roundtrip.json").is_file())


if __name__ == "__main__":
    unittest.main()
