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
            public = Path(tmp) / "public"
            public.mkdir()
            with mock.patch.object(gbz_walks, "RAW", raw), mock.patch.object(gbz_walks, "GBZ", raw / "hprc-v2.1-mc-grch38.gbz"), mock.patch.object(gbz_walk_extract, "WALKS", walks), mock.patch.object(gbz_walk_extract, "PUBLIC_REGIONS", public):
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

    def test_gfa_parser_reads_nodes_edges_and_walks_from_fixture(self) -> None:
        fixture = ROOT / "pipeline" / "fixtures" / "tiny_window.gfa"
        text = fixture.read_text(encoding="utf-8")
        unnamed = gbz_walk_extract.parse_window_gfa(text)
        self.assertEqual(unnamed["status"], "obtained")
        self.assertEqual(unnamed["path_status"], "obtained")
        self.assertEqual(unnamed["node_count"], 3)
        self.assertEqual(unnamed["edge_count"], 2)
        self.assertEqual(unnamed["nodes"][0]["id"], "1")
        self.assertEqual(unnamed["nodes"][0]["length"], 52)
        self.assertEqual(unnamed["nodes"][0]["so"], 100)
        self.assertEqual(unnamed["nodes"][0]["preview"], "ACGTACGTACGTACGTACGTACGTACGTACGTACGTACGTACGTACGT")
        self.assertEqual(len(unnamed["nodes"][0]["preview"]), 48)
        self.assertNotIn("sequence", unnamed["nodes"][0])
        self.assertEqual(unnamed["nodes"][1]["length"], 8)
        self.assertNotIn("so", unnamed["nodes"][1])
        self.assertEqual(unnamed["nodes"][2]["length"], 50)
        self.assertEqual(unnamed["nodes"][2]["so"], 200)
        self.assertNotIn("preview", unnamed["nodes"][2])
        self.assertEqual(unnamed["edges"], [{"from": "1", "to": "2"}, {"from": "2", "to": "3"}])
        names = [path["name"] for path in unnamed["paths"]]
        self.assertIn("thread_0", names)
        self.assertIn("thread_1", names)
        self.assertIn("HG002#1#chr6#0", names)
        self.assertNotIn("empty_star", names)
        thread0 = next(path for path in unnamed["paths"] if path["name"] == "thread_0")
        self.assertEqual(thread0["nodes"], ["1", "2", "3"])
        self.assertNotIn("sample", thread0)
        thread1 = next(path for path in unnamed["paths"] if path["name"] == "thread_1")
        self.assertEqual(thread1["nodes"], ["1", "2"])
        hg002 = next(path for path in unnamed["paths"] if path["name"] == "HG002#1#chr6#0")
        self.assertNotIn("sample", hg002)
        self.assertEqual(unnamed["named_sample_paths"], 0)
        wline = next(path for path in unnamed["paths"] if path["name"].startswith("CHM13"))
        self.assertEqual(wline["nodes"], ["1", "2"])
        mapped = gbz_walk_extract.parse_window_gfa(text, {"HG002#1#chr6#0": "HG002"})
        hg002_mapped = next(path for path in mapped["paths"] if path["name"] == "HG002#1#chr6#0")
        self.assertEqual(hg002_mapped["sample"], "HG002")
        self.assertEqual(mapped["named_sample_paths"], 1)
        thread_still = next(path for path in mapped["paths"] if path["name"] == "thread_0")
        self.assertNotIn("sample", thread_still)

    def test_gfa_without_paths_keeps_nodes_and_marks_paths_not_obtained(self) -> None:
        text = "S\t1\tACGT\tSO:i:10\nS\t2\tTT\nL\t1\t+\t2\t+\t0M\n"
        parsed = gbz_walk_extract.parse_window_gfa(text)
        self.assertEqual(parsed["status"], "obtained")
        self.assertEqual(parsed["path_status"], "not_obtained")
        self.assertEqual(parsed["node_count"], 2)
        self.assertEqual(parsed["edge_count"], 1)
        self.assertEqual(parsed["path_count"], 0)
        self.assertEqual(parsed["paths"], [])
        self.assertEqual(parsed["path_error"], "GFA had no P or W lines")

    def test_metadata_sample_map_ignores_empty_sample(self) -> None:
        text = "#NAME\tSAMPLE\nthread_0\tNO_SAMPLE_NAME\nHG002#1#chr6#0\tHG002\nCHM13#0#chr6\tCHM13\norphan#1#chr6\t\n"
        mapping = gbz_walk_extract.metadata_name_to_sample(text)
        self.assertEqual(mapping, {"HG002#1#chr6#0": "HG002"})

    def test_write_graph_drops_previews_before_size_guard(self) -> None:
        region = {"id": "tiny", "chrom": "chr6", "start": 1, "end": 2}
        fixture = (ROOT / "pipeline" / "fixtures" / "tiny_window.gfa").read_text(encoding="utf-8")
        with tempfile.TemporaryDirectory() as tmp:
            walks = Path(tmp) / "walks"
            public = Path(tmp) / "public"
            walks.mkdir()
            public.mkdir()
            with mock.patch.object(gbz_walk_extract, "WALKS", walks), mock.patch.object(gbz_walk_extract, "PUBLIC_REGIONS", public), mock.patch.object(gbz_walk_extract, "MAX_OUTPUT_BYTES", 80):
                payload = gbz_walk_extract.write_graph_from_gfa(region, fixture, {"HG002#1#chr6#0": "HG002"})
            dest = walks / "tiny.graph.json"
            on_disk = json.loads(dest.read_text(encoding="utf-8"))
            public_doc = json.loads((public / "tiny.gbz.json").read_text(encoding="utf-8"))
            packed = json.loads((public / "tiny.walks.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["status"], "obtained")
        self.assertEqual(payload["path_status"], "obtained")
        self.assertEqual(on_disk["path_count"], payload["path_count"])
        self.assertTrue(all("sequence" not in node for node in on_disk["nodes"]))
        self.assertEqual(on_disk["paths"][0]["name"], "thread_0")
        self.assertEqual(public_doc["graph_status"], "obtained")
        self.assertEqual(public_doc["node_count"], on_disk["node_count"])
        self.assertEqual(on_disk.get("sequences"), "dropped_over_size")
        self.assertTrue(all("preview" not in node for node in on_disk["nodes"]))
        self.assertIn(packed.get("walks"), ("obtained", "deferred"))
        self.assertGreater(packed.get("path_walks") or 0, 0)
        self.assertTrue(any(node.get("occupancy", 0) > 0 for node in packed.get("nodes") or []))

    def test_shrink_drops_walk_lists_only_after_sequences_if_still_over(self) -> None:
        payload = {
            "window": "huge",
            "status": "obtained",
            "path_status": "obtained",
            "nodes": [{"id": "1", "length": 4, "preview": "ACGT"}],
            "edges": [{"from": "1", "to": "1"}],
            "paths": [{"name": "thread_0", "nodes": ["1"] * 50}, {"name": "thread_1", "nodes": ["1"] * 50}],
            "node_count": 1,
            "edge_count": 1,
            "path_count": 2,
            "named_sample_paths": 0,
        }
        gbz_walk_extract.shrink_graph_payload(payload, 80)
        self.assertEqual(payload.get("sequences"), "dropped_over_size")
        self.assertTrue(all("preview" not in node for node in payload["nodes"]))
        self.assertEqual(payload.get("walks"), "dropped_over_size")
        self.assertEqual([path["name"] for path in payload["paths"]], ["thread_0", "thread_1"])
        self.assertTrue(all("nodes" not in path for path in payload["paths"]))
        self.assertEqual(payload["path_count"], 2)
        self.assertEqual(payload["path_status"], "obtained")

    def test_missing_gbz_writes_not_obtained_graph_without_invented_walks(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "hprc"
            raw.mkdir()
            walks = Path(tmp) / "walks"
            walks.mkdir()
            public = Path(tmp) / "public"
            public.mkdir()
            with mock.patch.object(gbz_walks, "RAW", raw), mock.patch.object(gbz_walks, "GBZ", raw / "hprc-v2.1-mc-grch38.gbz"), mock.patch.object(gbz_walk_extract, "WALKS", walks), mock.patch.object(gbz_walk_extract, "PUBLIC_REGIONS", public):
                payload = gbz_walk_extract.extract_window_methods("c4")
            graph = json.loads((walks / "c4.graph.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["graph"]["status"], "not_obtained")
        self.assertEqual(graph["status"], "not_obtained")
        self.assertEqual(graph["path_status"], "not_obtained")
        self.assertEqual(graph["nodes"], [])
        self.assertEqual(graph["paths"], [])
        self.assertEqual(graph["node_count"], 0)
        self.assertEqual(graph["path_count"], 0)


if __name__ == "__main__":
    unittest.main()
