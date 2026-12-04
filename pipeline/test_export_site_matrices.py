import json
import unittest
from pathlib import Path

from export_hierarchy import hierarchy_doc
from export_site_matrices import WINDOWS, compact_sites
from ecoli_gaf import ordered_walk_from_gaf

ROOT = Path(__file__).resolve().parents[1]


class SiteMatrixExportTest(unittest.TestCase):
    def test_compact_sites_drop_ref_alt_and_match_counts(self) -> None:
        for region_id in WINDOWS:
            disk = json.loads((ROOT / "results" / region_id / "alleles.json").read_text(encoding="utf-8"))
            payload = compact_sites(disk)
            self.assertEqual(payload["site_count"], disk["site_count"])
            self.assertEqual(len(payload["sites"]), disk["site_count"])
            self.assertEqual(len(payload["calls"]), len(disk["haplotypes"]))
            self.assertEqual(len(payload["calls"][0]), disk["site_count"])
            self.assertEqual(payload["haplotypes"], disk["haplotypes"])
            self.assertNotIn("ref", payload["sites"][0])
            self.assertNotIn("alt", payload["sites"][0])
            self.assertEqual(payload["sites"][0]["pos"], disk["sites"][0]["pos"])
            self.assertEqual(payload["sites"][0]["mapping"], disk["sites"][0]["mapping"])
            self.assertEqual(payload["sites"][0]["bubble_ids"], disk["sites"][0].get("bubble_ids") or [])

    def test_shipped_site_files_match_results(self) -> None:
        for region_id in WINDOWS:
            disk = json.loads((ROOT / "results" / region_id / "alleles.json").read_text(encoding="utf-8"))
            public = json.loads((ROOT / "web" / "public" / "regions" / f"{region_id}.sites.json").read_text(encoding="utf-8"))
            self.assertEqual(public["site_count"], disk["site_count"])
            self.assertEqual(len(public["calls"]), len(disk["haplotypes"]))
            self.assertEqual(len(public["calls"][0]), disk["site_count"])
            self.assertEqual(len(public["sites"]), disk["site_count"])
            self.assertEqual(public["calls"][0], disk["calls"][0])
            self.assertNotIn("ref", public["sites"][0])
            self.assertNotIn("alt", public["sites"][0])
            text = (ROOT / "web" / "public" / "regions" / f"{region_id}.sites.json").read_text(encoding="utf-8")
            self.assertFalse(text.startswith("{\n"))


class BubbleHierarchyTest(unittest.TestCase):
    def test_c4_has_nested_parent_and_counts_match_bubbles(self) -> None:
        bubbles = json.loads((ROOT / "results" / "c4" / "bubbles.json").read_text(encoding="utf-8"))["bubbles"]
        doc = hierarchy_doc("c4", bubbles)
        self.assertGreater(doc["n_nested"], 0)
        self.assertEqual(doc["n_root"] + doc["n_nested"], len(bubbles))
        self.assertGreaterEqual(doc["max_depth"], 1)
        nested = next(bubble for bubble in bubbles if bubble.get("parent"))
        self.assertIn(nested["id"], doc["ids"]["nested"])
        self.assertIn(nested["parent"], doc["ids"]["root"])
        shipped = json.loads((ROOT / "results" / "c4" / "bubbles.hierarchy.json").read_text(encoding="utf-8"))
        self.assertEqual(shipped["n_nested"], doc["n_nested"])
        self.assertEqual(shipped["n_root"], doc["n_root"])

    def test_every_window_hierarchy_sums_to_bubble_count(self) -> None:
        for region_id in WINDOWS:
            bubbles = json.loads((ROOT / "results" / region_id / "bubbles.json").read_text(encoding="utf-8"))["bubbles"]
            shipped = json.loads((ROOT / "results" / region_id / "bubbles.hierarchy.json").read_text(encoding="utf-8"))
            self.assertEqual(shipped["n_root"] + shipped["n_nested"], len(bubbles))
            self.assertEqual(len(shipped["ids"]["root"]), shipped["n_root"])
            self.assertEqual(len(shipped["ids"]["nested"]), shipped["n_nested"])


class OrderedEcoliWalkTest(unittest.TestCase):
    def test_ordered_walk_keeps_query_coordinate_order(self) -> None:
        lengths = {"s1": 10, "s2": 10, "s3": 10}
        records = [
            {
                "query": "chr",
                "qstart": 10,
                "qend": 20,
                "path": [("s2", ">")],
                "pstart": 0,
                "pend": 10,
            },
            {
                "query": "chr",
                "qstart": 0,
                "qend": 10,
                "path": [("s3", ">"), ("s1", ">")],
                "pstart": 0,
                "pend": 20,
            },
        ]
        nodes = ordered_walk_from_gaf(records, lengths)
        self.assertEqual(nodes, ["s3", "s1", "s2"])
        self.assertNotEqual(nodes, sorted(set(nodes)))

    def test_shipped_ecoli_graph_has_eighteen_nonempty_ordered_paths(self) -> None:
        full = json.loads((ROOT / "results" / "ecoli" / "graph.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.graph.json").read_text(encoding="utf-8"))
        self.assertEqual(public["path_count"], 18)
        self.assertEqual(len(full["paths"]), 18)
        self.assertEqual(len(public["paths"]), 18)
        for full_path, public_path in zip(full["paths"], public["paths"]):
            self.assertEqual(full_path["accession"], public_path["accession"])
            self.assertTrue(public_path["nodes"])
            self.assertEqual(public_path["nodes"], full_path["nodes"])
        self.assertTrue(any(path["nodes"] != sorted(set(path["nodes"])) for path in public["paths"]))


if __name__ == "__main__":
    unittest.main()
