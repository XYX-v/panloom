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
        self.assertIn("PANLOOM_HPRC: ${{ runner.temp }}/hprc", workflow)
        self.assertIn("Commit walk slices", workflow)
        self.assertNotIn("overnight_raw/hprc/walks", workflow)


if __name__ == "__main__":
    unittest.main()
