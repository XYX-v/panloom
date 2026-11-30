import json
import tempfile
import unittest
from pathlib import Path

from ecoli_gaf import allele_nodes, jaccard, map_interval, parse_gaf_path, walk_from_gaf
from ecoli_view import walk_nodes

ROOT = Path(__file__).resolve().parents[1]


class EcoliWalkTest(unittest.TestCase):
    def test_allele_nodes_split_minigraph_call_fields(self) -> None:
        self.assertEqual(allele_nodes("*:0:+:NC_000913.3:10:20"), [])
        self.assertEqual(allele_nodes(">s2:193:+:NC_000913.3:0:193"), ["s2"])
        self.assertEqual(allele_nodes(">s11>s1855>s13:6901:+:NC_000913.3:1:2"), ["s11", "s1855", "s13"])
        self.assertEqual(allele_nodes("<s2071<s2592:10:-:NC_011750.1:1:2"), ["s2071", "s2592"])
        self.assertEqual(allele_nodes(">s90<s2623>s91:2105:-:NC_011750.1:1:2"), ["s90", "s2623", "s91"])

    def test_a_star_call_drops_backbone_between_source_and_sink(self) -> None:
        backbone = ["s1", "s2", "s3", "s4", "s5"]
        bed = Path(tempfile.gettempdir()) / "panloom-ecoli-walk.bed"
        bed.write_text(
            "NC_000913.3\t0\t1\t>s1\t>s3\t>s2:1:+:q:0:1\n"
            "NC_000913.3\t1\t2\t>s3\t>s5\t*:0:+:q:1:2\n",
            encoding="utf-8",
        )
        self.assertEqual(walk_nodes(backbone, bed), {"s1", "s2", "s3", "s5"})

    def test_an_alt_allele_replaces_the_open_backbone_interval(self) -> None:
        backbone = ["s10", "s11", "s12", "s13", "s14"]
        bed = Path(tempfile.gettempdir()) / "panloom-ecoli-alt.bed"
        bed.write_text(
            "NC_000913.3\t0\t1\t>s10\t>s14\t>s11>s1855>s13:1:+:q:0:1\n",
            encoding="utf-8",
        )
        present = walk_nodes(backbone, bed)
        self.assertIn("s1855", present)
        self.assertNotIn("s12", present)
        self.assertTrue({"s10", "s11", "s13", "s14"} <= present)


class EcoliGafTest(unittest.TestCase):
    def test_parse_keeps_reverse_orientation(self) -> None:
        self.assertEqual(parse_gaf_path(">s1<s2>s3"), [("s1", ">"), ("s2", "<"), ("s3", ">")])

    def test_walk_and_interval_use_path_coordinates(self) -> None:
        lengths = {"s1": 10, "s2": 10, "s3": 10}
        records = [
            {
                "query": "chr",
                "qstart": 0,
                "qend": 30,
                "strand": "+",
                "path": [("s1", ">"), ("s2", ">"), ("s3", ">")],
                "pstart": 0,
                "pend": 30,
                "mapq": 60,
            }
        ]
        self.assertEqual(walk_from_gaf(records, lengths), {"s1", "s2", "s3"})
        self.assertEqual(map_interval(records, lengths, "chr", 12, 18), ["s2"])
        minus = [
            {
                "query": "chr",
                "qstart": 0,
                "qend": 30,
                "strand": "-",
                "path": [("s1", ">"), ("s2", ">"), ("s3", ">")],
                "pstart": 0,
                "pend": 30,
                "mapq": 60,
            }
        ]
        self.assertEqual(map_interval(minus, lengths, "chr", 0, 10), ["s3"])

    def test_jaccard_is_one_on_equal_sets(self) -> None:
        self.assertEqual(jaccard({"a", "b"}, {"b", "a"}), 1.0)
        self.assertEqual(jaccard({"a"}, {"a", "b"}), 0.5)


class EcoliGraphProductTest(unittest.TestCase):
    def test_public_graph_counts_match_results_and_five_walks(self) -> None:
        full = json.loads((ROOT / "results" / "ecoli" / "graph.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.graph.json").read_text(encoding="utf-8"))
        genes = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.json").read_text(encoding="utf-8"))
        classes = full["node_classes"]
        self.assertEqual(classes["core"] + classes["shell"] + classes["cloud"] + classes["unassigned"], len(full["nodes"]))
        self.assertEqual(public["node_classes"], classes)
        self.assertEqual(public["path_count"], len(full["paths"]))
        self.assertGreaterEqual(len(full["paths"]), 5)
        self.assertNotIn("sequence", public)
        self.assertNotIn("sequence", genes)
        self.assertEqual(genes["graph"]["path_count"], len(full["paths"]))
        self.assertEqual(genes["graph"]["minigraph"], "0.21-r606")
        self.assertEqual(genes["graph"]["node_classes"]["unassigned"], classes["unassigned"])
        k12 = next(path for path in full["paths"] if path["accession"] == "GCF_000005845.2")
        self.assertGreater(len(k12["nodes"]), 0)
        self.assertGreaterEqual(full["walk_compare"]["GCF_000005845.2"]["jaccard"], 0)
        self.assertLessEqual(full["walk_compare"]["GCF_000005845.2"]["jaccard"], 1)
        self.assertEqual(full["gaf_filter"]["min_mapq"], 30)
        sakai = next(path for path in full["paths"] if path["accession"] == "GCF_000008865.2")
        self.assertGreater(len(set(sakai["nodes"]) - set(full["backbone"])), 0)
        unassigned = json.loads((ROOT / "results" / "ecoli" / "unassigned.json").read_text(encoding="utf-8"))
        self.assertEqual(unassigned["count"], classes["unassigned"])
        self.assertTrue(all(not row["in_any_gaf"] for row in unassigned["nodes"]))

    def test_example_genes_map_onto_gaf_nodes(self) -> None:
        mapped = json.loads((ROOT / "results" / "ecoli" / "gene_nodes.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.json").read_text(encoding="utf-8"))
        by_name = {gene["name"]: gene for gene in mapped["examples"]}
        lacZ = by_name["lacZ"]
        self.assertTrue(all(len(nodes) > 0 for nodes in lacZ["by_strain"]))
        stx = by_name["stx2A"]
        strains = json.loads((ROOT / "results" / "ecoli" / "pangenome.json").read_text(encoding="utf-8"))["strains"]
        sakai = next(i for i, row in enumerate(strains) if row["strain"] == "Sakai")
        self.assertEqual(stx["status"][sakai], "mapped")
        self.assertEqual(sum(item == "mapped" for item in stx["status"]), 1)
        public_stx = next(gene for gene in public["examples"] if gene["name"] == "stx2A")
        self.assertEqual(public_stx["nodes"], stx["nodes"])
        self.assertEqual(public_stx["status"], stx["status"])
        self.assertTrue(public_stx["nodes"])
        counts = mapped["counts"]
        self.assertEqual(counts["present_mapped"] + counts["present_unmapped"] + counts["absent"], counts["named_genes"] * len(strains))
        self.assertGreater(len(mapped["genes"]), 3)


if __name__ == "__main__":
    unittest.main()
