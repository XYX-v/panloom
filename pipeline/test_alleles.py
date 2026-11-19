import json
import unittest

from alleles import REFERENCE, UNKNOWN, call_matrix, call_walk
from bubbles import find_bubbles


class AlleleTest(unittest.TestCase):
    def setUp(self) -> None:
        self.nodes = [
            {"id": "s1", "length": 2, "so": 10, "backbone": True},
            {"id": "s2", "length": 2, "so": 12, "backbone": True},
            {"id": "a", "length": 3, "so": None, "backbone": False},
        ]
        self.edges = [
            {"from": "s1", "to": "s2"},
            {"from": "s1", "to": "a"},
            {"from": "a", "to": "s2"},
        ]
        self.bubbles = find_bubbles(self.nodes, self.edges)
        self.bubble = self.bubbles[0]

    def test_the_synthetic_graph_has_one_bubble(self) -> None:
        self.assertEqual(len(self.bubbles), 1)
        self.assertEqual(self.bubble["members"], ["a"])
        self.assertEqual(self.bubble["touches"], ["s1", "s2"])

    def test_the_backbone_walk_is_the_reference_allele(self) -> None:
        self.assertEqual(call_walk(self.bubble, ["s1", "s2"]), REFERENCE)

    def test_the_alt_walk_records_the_member(self) -> None:
        self.assertEqual(call_walk(self.bubble, ["s1", "a", "s2"]), "a")

    def test_a_walk_that_misses_the_bubble_is_unknown(self) -> None:
        self.assertEqual(call_walk(self.bubble, ["x", "y"]), UNKNOWN)

    def test_a_walk_that_only_hits_one_end_is_unknown(self) -> None:
        self.assertEqual(call_walk(self.bubble, ["s1"]), UNKNOWN)

    def test_the_matrix_keeps_unknown_instead_of_filling_the_reference(self) -> None:
        rows = call_matrix(
            self.bubbles,
            {
                "hap1": ["s1", "s2"],
                "hap2": ["s1", "a", "s2"],
                "hap3": ["left"],
            },
        )
        by_hap = {row["haplotype"]: row["allele"] for row in rows}
        self.assertEqual(by_hap["hap1"], REFERENCE)
        self.assertEqual(by_hap["hap2"], "a")
        self.assertEqual(by_hap["hap3"], UNKNOWN)

    def test_cut_windows_keep_graph_walks_out_of_the_wave_matrix(self) -> None:
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        for region in ("c4", "mhc-ii", "amy1", "lpa", "kir"):
            disk = json.loads((root / "results" / region / "alleles.json").read_text(encoding="utf-8"))
            public = json.loads((root / "web" / "public" / "regions" / f"{region}.alleles.json").read_text(encoding="utf-8"))
            graph = json.loads((root / "results" / region / "graph.json").read_text(encoding="utf-8"))
            self.assertEqual(public["haplotypes"], disk["haplotypes"])
            self.assertGreaterEqual(disk["haplotype_count"], 40)
            self.assertEqual(graph.get("paths"), [])
            self.assertIn("wave VCF", disk["note"])


if __name__ == "__main__":
    unittest.main()
