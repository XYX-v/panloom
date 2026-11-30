import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class EcoliGeneTest(unittest.TestCase):
    def test_named_genes_partition_into_core_shell_cloud(self) -> None:
        full = json.loads((ROOT / "results" / "ecoli" / "pangenome.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(full["strains"]), 5)
        self.assertEqual(full["core"] + full["shell"] + full["cloud"], full["named_gene_count"])
        self.assertEqual(full["core"] + full["shell"] + full["cloud"], len(full["genes"]))
        lacZ = next(gene for gene in full["genes"] if gene["name"] == "lacZ")
        self.assertEqual(lacZ["class"], "core")
        self.assertEqual(sum(lacZ["present"]), len(full["strains"]))
        stx = next(gene for gene in full["genes"] if gene["name"] == "stx2A")
        self.assertEqual(stx["class"], "cloud")
        self.assertEqual(sum(stx["present"]), 1)
        self.assertEqual(full["strains"][stx["present"].index(True)]["strain"], "Sakai")

    def test_the_public_file_keeps_examples_and_drops_the_full_matrix(self) -> None:
        public = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.json").read_text(encoding="utf-8"))
        self.assertEqual(public["core"] + public["shell"] + public["cloud"], public["named_gene_count"])
        names = [gene["name"] for gene in public["examples"]]
        self.assertIn("stx2A", names)
        self.assertIn("lacZ", names)
        self.assertNotIn("genes", public)
        self.assertNotIn("sequence", public)
        self.assertEqual(public["graph"]["path_count"], len(public["strains"]))
        self.assertEqual(public["graph"]["minigraph"], "0.21-r606")
        classes = public["graph"]["node_classes"]
        self.assertEqual(classes["core"] + classes["shell"] + classes["cloud"] + classes["unassigned"], public["graph"]["node_count"])
        stx = next(gene for gene in public["examples"] if gene["name"] == "stx2A")
        self.assertTrue(stx["nodes"])
        sakai = next(i for i, row in enumerate(public["strains"]) if row["strain"] == "Sakai")
        self.assertEqual(stx["status"][sakai], "mapped")
        self.assertEqual(sum(item == "mapped" for item in stx["status"]), 1)


if __name__ == "__main__":
    unittest.main()
