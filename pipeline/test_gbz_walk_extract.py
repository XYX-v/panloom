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

    def test_flag_in_help_does_not_treat_list_names_as_list(self) -> None:
        help_text = "    -L, --list-names        list contig/sample names (use with -C or -S)\n"
        self.assertTrue(gbz_walk_extract.flag_in_help(help_text, "--list-names"))
        self.assertFalse(gbz_walk_extract.flag_in_help(help_text, "--list"))
        self.assertTrue(gbz_walk_extract.flag_in_help("    -L, --list               print names\n", "--list"))

    def test_thread_sample_pairs_come_from_tool_text_only(self) -> None:
        empty = gbz_walk_extract.parse_thread_samples("thread_0\nHG002\nGRCh38#0#chr6\n", "chr6")
        self.assertEqual(empty["n_mapped"], 0)
        empty_names = gbz_walk_extract.parse_thread_samples("", "chr6")
        self.assertEqual(empty_names["sample_names"], [])
        meta = gbz_walk_extract.parse_thread_samples(
            "#NAME\tSENSE\tSAMPLE\nthread_0\tGENERIC\tNO_SAMPLE_NAME\nHG00438#1#chr6#0\tHAPLOTYPE\tHG00438\nNA18989#2#chr1\tHAPLOTYPE\tNA18989\n",
            "chr6",
        )
        self.assertEqual(meta["n_mapped"], 1)
        self.assertEqual(meta["sample_names"], ["HG00438"])
        self.assertEqual(meta["preview"][0]["thread"], "HG00438#1#chr6#0")
        listed = gbz_walk_extract.parse_thread_samples("HG002#1#chr6\nHG003#2#chr6\nHG002#1#chr6\n", "chr6")
        self.assertEqual(listed["n_samples"], 2)
        self.assertEqual(listed["n_mapped"], 2)
        window = gbz_walk_extract.parse_thread_samples(
            "#NAME\tSAMPLE\nthread_0\tHG00438\n",
            "chr6",
            require_chrom=False,
        )
        self.assertEqual(window["n_mapped"], 1)
        self.assertEqual(window["preview"][0]["thread"], "thread_0")
        skipped = gbz_walk_extract.parse_thread_samples("#NAME\tSAMPLE\nthread_0\tHG00438\n", "chr6")
        self.assertEqual(skipped["n_mapped"], 0)
        refs = gbz_walk_extract.parse_thread_samples(
            "#NAME\tSAMPLE\nCHM13#0#chr6[1-2]\tCHM13\nGRCh38#0#chr6[1-2]\tGRCh38\nHG00438#1#chr6#0\tHG00438\n",
            "chr6",
            require_chrom=False,
        )
        self.assertEqual(refs["sample_names"], ["HG00438"])
        self.assertEqual(refs["n_mapped"], 1)


if __name__ == "__main__":
    unittest.main()
