import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import ecoli_ext
from ecoli_download import parse_assemblies


class EcoliExtTests(unittest.TestCase):
    def test_slug_fasta_includes_accession(self) -> None:
        a = ecoli_ext.slug_fasta({"strain": "97-3250", "accession": "GCF_003018455.1"})
        b = ecoli_ext.slug_fasta({"strain": "97_3250", "accession": "GCF_048568945.1"})
        self.assertNotEqual(a, b)
        self.assertIn("GCF_0030184551", a)
        self.assertIn("GCF_0485689451", b)

    def test_organism_filter_rejects_shigella_and_other_levels(self) -> None:
        ok, organism, level = ecoli_ext.is_ecoli_complete(
            {"organism": {"organism_name": "Escherichia coli K-12"}, "assembly_info": {"assembly_level": "Complete Genome"}}
        )
        self.assertTrue(ok)
        self.assertTrue(organism.startswith("Escherichia coli"))
        self.assertEqual(level, "Complete Genome")
        no, _, _ = ecoli_ext.is_ecoli_complete(
            {"organism": {"organism_name": "Shigella flexneri"}, "assembly_level": "Complete Genome"}
        )
        self.assertFalse(no)
        no2, _, _ = ecoli_ext.is_ecoli_complete(
            {"organism": {"organism_name": "Escherichia coli"}, "assembly_level": "Chromosome"}
        )
        self.assertFalse(no2)
        no3, _, _ = ecoli_ext.is_ecoli_complete(
            {"organism": {"organism_name": "Escherichia fergusonii"}, "assembly_level": "Complete Genome"}
        )
        self.assertFalse(no3)

    def test_yaml_eighteen_untouched_and_probe_is_script_written(self) -> None:
        assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
        self.assertEqual(len(assemblies), 18)
        self.assertEqual(assemblies[0]["accession"], "GCF_000005845.2")
        path = ROOT / "results" / "ecoli_ext" / "probe.json"
        extra = ROOT / "results" / "ecoli_ext" / "extra_accessions.json"
        if not path.is_file():
            self.skipTest("probe.json not written yet")
        payload = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(payload["generated_by"], "pipeline/ecoli_ext.py")
        self.assertLessEqual(payload["n_added"], 22)
        self.assertIn("coverage_bins", payload)
        self.assertIn("graph_rebuild", payload)
        self.assertNotIn("results/ecoli/reconcile.json", json.dumps(payload.get("note")))
        self.assertEqual(len(parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))), 18)
        if extra.is_file():
            doc = json.loads(extra.read_text(encoding="utf-8"))
            kept = {item["accession"] for item in doc.get("kept") or []}
            existing = {item["accession"] for item in assemblies}
            self.assertTrue(kept.isdisjoint(existing))
            for item in doc.get("kept") or []:
                self.assertTrue(item["organism"].startswith("Escherichia coli"))
                self.assertEqual(item["level"].replace("_", " "), "Complete Genome")
        names = [item.get("fasta") for item in payload.get("kept") or [] if item.get("fasta")]
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual(payload["n_added"], 22)

    def test_graph40_writes_ext_summary_not_shipped_ecoli(self) -> None:
        self.assertEqual(ecoli_ext.GRAPH40_OUT, ROOT / "results" / "ecoli_ext" / "graph40_summary.json")
        self.assertEqual(ecoli_ext.MAX_SUMMARY_BYTES, 20 * 1024 * 1024)
        self.assertTrue(hasattr(ecoli_ext, "graph40_main"))
        source = (ROOT / "pipeline" / "ecoli_ext.py").read_text(encoding="utf-8")
        self.assertIn("--graph40", source)
        self.assertIn("results/ecoli/ was not overwritten", source)
        extra = json.loads((ROOT / "results" / "ecoli_ext" / "extra_accessions.json").read_text(encoding="utf-8"))
        self.assertEqual(len(extra.get("kept") or []), 22)


if __name__ == "__main__":
    unittest.main()
