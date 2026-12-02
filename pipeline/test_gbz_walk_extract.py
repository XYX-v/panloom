import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import gbz_walk_extract
import gbz_walk_methods
import gbz_walks


class GbzWalkExtractTests(unittest.TestCase):
    def test_missing_gbz_writes_not_obtained_for_three_methods(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "hprc"
            raw.mkdir()
            walks = Path(tmp) / "walks"
            walks.mkdir()
            with mock.patch.object(gbz_walks, "RAW", raw), mock.patch.object(gbz_walks, "GBZ", raw / "hprc-v2.1-mc-grch38.gbz"), mock.patch.object(gbz_walk_extract, "WALKS", walks):
                payload = gbz_walk_extract.extract_window_methods("c4")
            dest = walks / "c4.methods.json"
            on_disk = json.loads(dest.read_text(encoding="utf-8"))
        self.assertEqual(payload["status"], "not_obtained")
        self.assertEqual(set(payload["methods"]), set(gbz_walk_methods.method_ids()))
        for method_id, row in on_disk["methods"].items():
            self.assertEqual(row["status"], "not_obtained")
            self.assertEqual(row["sample_names"], [])
            self.assertTrue(row.get("error"))
            self.assertIn(method_id, gbz_walk_methods.method_ids())

    def test_size_guard_constant(self) -> None:
        self.assertEqual(gbz_walk_extract.MAX_OUTPUT_BYTES, 20 * 1024 * 1024)
        with tempfile.TemporaryDirectory() as tmp:
            walks = Path(tmp)
            small = walks / "ok.json"
            small.write_text("{}\n", encoding="utf-8")
            with mock.patch.object(gbz_walk_extract, "WALKS", walks):
                self.assertEqual(gbz_walk_extract.oversized_outputs(walks), [])

    def test_sample_names_stay_empty_without_tool_output(self) -> None:
        row = gbz_walk_extract.empty_method("chunk_t", "GBZ is not on disk")
        self.assertEqual(row["sample_names"], [])
        self.assertEqual(row["status"], "not_obtained")


if __name__ == "__main__":
    unittest.main()
