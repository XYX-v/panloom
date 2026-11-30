import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ReproduceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.doc = json.loads((ROOT / "results" / "reproduce.json").read_text(encoding="utf-8"))
        cls.public = json.loads((ROOT / "web" / "public" / "regions" / "reproduce.json").read_text(encoding="utf-8"))
        cls.literature = json.loads((ROOT / "config" / "literature.json").read_text(encoding="utf-8"))
        cls.pangenome = json.loads((ROOT / "results" / "ecoli" / "pangenome.json").read_text(encoding="utf-8"))
        cls.genes = json.loads((ROOT / "results" / "c4" / "genes.json").read_text(encoding="utf-8"))
        cls.by_id = {item["id"]: item for item in cls.doc["items"]}

    def test_three_items_are_written(self) -> None:
        self.assertEqual([item["id"] for item in self.doc["items"]], ["ecoli-core", "stx2a", "c4-rccx"])
        self.assertEqual([item["id"] for item in self.public["items"]], ["ecoli-core", "stx2a", "c4-rccx"])

    def test_core_counts_come_from_pangenome_json(self) -> None:
        item = self.by_id["ecoli-core"]
        self.assertEqual(item["ours"]["core"], self.pangenome["core"])
        self.assertEqual(item["ours"]["pan"], self.pangenome["named_gene_count"])
        self.assertEqual(item["ours"]["genomes"], len(self.pangenome["strains"]))
        self.assertEqual(item["published"]["core"], self.literature["touchon_2009"]["core_genes"])
        self.assertEqual(item["published"]["pan"], self.literature["touchon_2009"]["pan_genes"])
        self.assertEqual(item["published"]["genomes"], 20)
        self.assertEqual(item["verdict"], "same_order_different_method")

    def test_stx2a_is_only_in_sakai(self) -> None:
        item = self.by_id["stx2a"]
        self.assertEqual(item["ours"]["sakai"], True)
        self.assertEqual(item["ours"]["k12"], False)
        self.assertEqual(sum(item["ours"]["present"]), 1)
        self.assertEqual(item["verdict"], "agrees")
        self.assertTrue(item["citation"]["doi"].startswith("10.1093/"))

    def test_c4_window_has_the_bimodular_rccx_genes(self) -> None:
        item = self.by_id["c4-rccx"]
        order = self.literature["banlaki_2021"]["bimodular_order"]
        symbols = {gene["symbol"] for gene in self.genes["genes"]}
        self.assertEqual(item["ours"]["rccx_present"], order)
        self.assertEqual(item["ours"]["rccx_missing"], [])
        self.assertTrue(set(order).issubset(symbols))
        self.assertIsNone(item["ours"]["copy_number"])
        self.assertGreaterEqual(item["ours"]["nested_bubbles"], 1)

    def test_figures_are_svg(self) -> None:
        for item in self.doc["items"]:
            path = ROOT / item["figure"]
            self.assertTrue(path.is_file(), item["figure"])
            text = path.read_text(encoding="utf-8")
            self.assertTrue(text.startswith("<svg"))
            self.assertIn("</svg>", text)


if __name__ == "__main__":
    unittest.main()
