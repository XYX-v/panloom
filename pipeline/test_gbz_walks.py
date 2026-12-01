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
        self.assertIn("web/public/regions/*.gbz.json", workflow)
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

    def test_thread_names_are_not_sample_ids(self) -> None:
        self.assertEqual(gbz_walks.classify_path("thread_12"), "thread")
        self.assertEqual(gbz_walks.classify_path("CHM13#0#chr6[31833023-31837608]"), "fragment")
        self.assertEqual(gbz_walks.classify_path("GRCh38#0#chr6"), "reference")
        summary = gbz_walks.summarize_paths(
            ["thread_0", "thread_1", "GRCh38#0#chr6", "CHM13#0#chr6[1-8]"],
            {"thread_0": 10, "thread_1": 2},
        )
        self.assertEqual(summary["thread_count"], 2)
        self.assertEqual(summary["fragment_count"], 1)
        self.assertEqual(summary["haplotype_sum"], 12)

    def test_occupancy_counts_thread_visits_on_gbz_nodes(self) -> None:
        gfa = "S\t1\tAC\nS\t2\tGT\nS\t3\tNN\nP\tthread_0\t1+,2+\t*\nP\tGRCh38#0#chr6\t1+,2+,3+\t*\n"
        counts, n_nodes = gbz_walks.occupancy_from_gfa(gfa, {"thread_0": 3})
        self.assertEqual(n_nodes, 3)
        self.assertEqual(counts["1"], 3)
        self.assertEqual(counts["2"], 3)
        self.assertEqual(counts["3"], 0)
        classes = gbz_walks.occupancy_classes(counts, 3)
        self.assertEqual(classes["core"], 2)
        self.assertEqual(classes["unassigned"], 1)
        self.assertEqual(classes["graph"], "gbz-window")

    def test_missing_gbz_keeps_an_existing_compared_report(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "hprc"
            raw.mkdir()
            out = Path(tmp) / "gbz_walks.json"
            out.write_text(json.dumps({"status": "compared", "windows": {"c4": {"path_count": 2}}}) + "\n", encoding="utf-8")
            walks = Path(tmp) / "walks"
            walks.mkdir()
            (walks / "c4.paths.json").write_text(
                json.dumps({"region_id": "c4", "chrom": "chr6", "start": 1, "end": 2, "path_count": 2, "paths": ["thread_0", "GRCh38#0#chr6"]}) + "\n",
                encoding="utf-8",
            )
            public = Path(tmp) / "public"
            with mock.patch.object(gbz_walks, "RAW", raw), mock.patch.object(gbz_walks, "GBZ", raw / "hprc-v2.1-mc-grch38.gbz"), mock.patch.object(gbz_walks, "walks_report", return_value=out), mock.patch.object(gbz_walks, "WALKS", walks), mock.patch.object(gbz_walks, "PUBLIC", public):
                gbz_walks.main()
            payload = json.loads(out.read_text(encoding="utf-8"))
            compact = json.loads((public / "regions" / "c4.gbz.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["status"], "compared")
        self.assertEqual(compact["thread_count"], 1)
        self.assertEqual(compact["sv_path_count"], 0)
        self.assertEqual(compact["occupancy"]["status"], "not_obtained")


if __name__ == "__main__":
    unittest.main()
