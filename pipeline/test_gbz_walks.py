import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import gbz_walks


class GbzWalksTest(unittest.TestCase):
    def test_missing_gbz_writes_not_obtained(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "hprc"
            raw.mkdir()
            out = Path(tmp) / "gbz_walks.json"
            with mock.patch.object(gbz_walks, "RAW", raw), mock.patch.object(gbz_walks, "GBZ", raw / "hprc-v2.1-mc-grch38.gbz"), mock.patch.object(gbz_walks, "walks_report", return_value=out):
                gbz_walks.main()
            payload = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual(payload["status"], "not_obtained")
        self.assertEqual(payload["windows"], {})
        self.assertIsNone(payload["gbz_bytes"])
        self.assertTrue(payload["reason"])

    def test_actions_env_name(self) -> None:
        self.assertEqual(os.environ.get("PANLOOM_HPRC_UNSET", None), None)
        workflow = (ROOT / ".github" / "workflows" / "gbz-walks.yml").read_text(encoding="utf-8")
        self.assertIn("PANLOOM_HPRC=$RUNNER_TEMP/hprc", workflow)
        self.assertIn("Commit walk slices", workflow)
        self.assertIn("git pull --rebase", workflow)
        self.assertIn("fetch-depth: 0", workflow)
        self.assertIn("swapon", workflow)
        self.assertNotIn("overnight_raw/hprc/walks", workflow)

    def test_annotate_txt_is_the_walk_source(self) -> None:
        names = gbz_walks.paths_from_annotate("# header\nHG00438#1#chr6#0\t12\nGRCh38#0#chr6\t1\nGRCh38#0#chr6\t1\n")
        self.assertEqual(names, ["HG00438#1#chr6#0", "GRCh38#0#chr6"])
        self.assertEqual(gbz_walks.paths_from_annotate(""), [])

    def test_bed_is_zero_based_half_open(self) -> None:
        self.assertEqual(gbz_walks.bed_interval(31980000, 32050000), (31979999, 32050000))

    def test_pick_grch38_path(self) -> None:
        listed = ["GRCh38#0#chr1", "GRCh38#0#chr6", "CHM13#0#chr6"]
        self.assertEqual(gbz_walks.pick_reference_path("chr6", listed), "GRCh38#0#chr6")
        self.assertEqual(gbz_walks.pick_reference_path("chr6", []), "GRCh38#0#chr6")
        self.assertEqual(gbz_walks.pick_reference_path("chr19", ["GRCh38.chr19"]), "GRCh38.chr19")


if __name__ == "__main__":
    unittest.main()
