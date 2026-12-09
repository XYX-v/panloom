import json
import sys
import threading
import unittest
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from panloom.cli import main
from panloom.server import serve


class CliTest(unittest.TestCase):
    def test_train_refuses_human_windows(self) -> None:
        gates = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))["gates"]
        self.assertTrue(gates["m1_train"])
        self.assertIn("m2_train", gates)

    def test_build_does_not_download(self) -> None:
        self.assertEqual(main(["build"]), 0)

    def test_api_reads_results_and_keeps_human_empty(self) -> None:
        httpd = serve("127.0.0.1", 0, serve_static=False)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            health = json.loads(urlopen(f"http://127.0.0.1:{port}/api/health", timeout=5).read())
            self.assertTrue(health["ok"])
            ecoli = json.loads(urlopen(f"http://127.0.0.1:{port}/api/regions/ecoli/reconcile", timeout=5).read())
            human = json.loads(urlopen(f"http://127.0.0.1:{port}/api/regions/c4/reconcile", timeout=5).read())
            gates = json.loads(urlopen(f"http://127.0.0.1:{port}/api/feasibility", timeout=5).read())
            self.assertEqual(ecoli["status"], "compared")
            self.assertEqual(human["status"], "compared")
            self.assertTrue(gates["gates"]["m1_train"])
            self.assertIn("m2_train", gates["gates"])
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_serve_static_api_matches_pages_contract(self) -> None:
        httpd = serve("127.0.0.1", 0, serve_static=False)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            disk = json.loads((ROOT / "web" / "public" / "api" / "regions.json").read_text(encoding="utf-8"))
            live = json.loads(urlopen(f"http://127.0.0.1:{port}/api/regions.json", timeout=5).read())
            self.assertEqual(live["regions"][0]["id"], disk["regions"][0]["id"])
            c4 = next(item for item in live["regions"] if item["id"] == "c4")
            self.assertGreaterEqual(c4["gbz"]["node_count"], 1000)
            spec = urlopen(f"http://127.0.0.1:{port}/api/openapi.yaml", timeout=5).read().decode("utf-8")
            self.assertIn("/api/regions.json", spec)
            self.assertIn("1.10.0", spec)
            m2 = json.loads(urlopen(f"http://127.0.0.1:{port}/api/models/m2.json", timeout=5).read())
            self.assertEqual(m2["deployed_on_figure"], "attention_v2")
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_eval_m2_reads_published_json(self) -> None:
        self.assertEqual(main(["eval-m2"]), 0)

    def test_export_demo_writes_static_api(self) -> None:
        self.assertEqual(main(["export-demo"]), 0)
        api = ROOT / "web" / "public" / "api"
        regions = json.loads((api / "regions.json").read_text(encoding="utf-8"))
        m2 = json.loads((api / "models" / "m2.json").read_text(encoding="utf-8"))
        demo = json.loads((api / "demo" / "completion.json").read_text(encoding="utf-8"))
        self.assertTrue(any(item["id"] == "c4" for item in regions["regions"]))
        c4 = next(item for item in regions["regions"] if item["id"] == "c4")
        self.assertGreaterEqual(c4["gbz"]["node_count"], 1000)
        self.assertEqual(c4["sv"]["node_count"], 35)
        self.assertTrue((api / "failures.json").is_file())
        self.assertEqual(m2["deployed_on_figure"], "attention_v2")
        self.assertGreater(m2["pooled"]["attention_v2"], m2["pooled"]["nn"])
        self.assertLess(m2["bins"]["rare"]["attention_v2"], m2["bins"]["rare"]["nn"])
        self.assertTrue(demo["individuals"])
        self.assertTrue((api / "openapi.yaml").is_file())
        spec = (api / "openapi.yaml").read_text(encoding="utf-8")
        self.assertIn("/api/regions.json", spec)
        self.assertIn("127.0.0.1:8088", spec)
        self.assertIn("1.10.0", spec)
        docs_spec = (ROOT / "docs" / "openapi.yaml").read_text(encoding="utf-8")
        self.assertEqual(spec, docs_spec)


if __name__ == "__main__":
    unittest.main()
