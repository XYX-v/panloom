import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

from export_bundle import export_region


class ExportBundleTest(unittest.TestCase):
    def test_c4_writes_html_bed_gfa(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "c4"
            self.assertEqual(export_region("c4", dest), 0)
            html = (dest / "report.html").read_text(encoding="utf-8")
            self.assertIn("path_count", html)
            self.assertTrue((dest / "bubbles.bed").is_file())
            self.assertTrue((dest / "subgraph.gfa").is_file())
            self.assertTrue((dest / "reproduce.sh").is_file())
            self.assertTrue((dest / "reconcile.vcf").is_file())
            vcf = (dest / "reconcile.vcf").read_text(encoding="utf-8")
            self.assertIn("##fileformat=VCFv4.2", vcf)
            self.assertIn("CAT=", vcf)
            self.assertIn("##panloom_records_listed: 1238 of 1238", vcf)
            gfa = (dest / "subgraph.gfa").read_text(encoding="utf-8")
            self.assertTrue(gfa.startswith("H\tVN:Z:1.0"))
            graph = json.loads((ROOT / "results" / "c4" / "graph.json").read_text(encoding="utf-8"))
            self.assertNotIn("\tN\t", gfa)
            first = graph["nodes"][0]
            self.assertIn(f"S\t{first['id']}\t{first['sequence']}\tLN:i:{first['length']}", gfa)
            script = (dest / "reproduce.sh").read_text(encoding="utf-8")
            self.assertIn('-m panloom export --region c4 --out "$OUT"/bundle', script)
            self.assertIn("pipeline/decision_verify.py c4", script)
            self.assertEqual(len(graph.get("paths") or []), 0)
            self.assertIn("path_count 0", html)
            reconcile = json.loads((ROOT / "results" / "c4" / "reconcile.json").read_text(encoding="utf-8"))
            self.assertIn(f"n_records {reconcile['n_records']}", html)
            self.assertIn("Totals are complete", html)
            walks = json.loads((ROOT / "results" / "human" / "walks" / "c4.paths.json").read_text(encoding="utf-8"))
            occupancy = walks.get("occupancy") or {}
            self.assertIn(f"gbz_threads {walks['thread_count']}", html)
            self.assertIn(f"gbz_occupancy {occupancy.get('status')}", html)
            self.assertIn("not occupancy of the SV rGFA", html)
            self.assertIn(f"<td>core</td><td>{int(occupancy.get('core') or 0)}</td>", html)


if __name__ == "__main__":
    unittest.main()
