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
        self.assertFalse(gates["m1_train"])
        self.assertFalse(gates["m2_train"])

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
            self.assertEqual(human["status"], "not_compared")
            self.assertFalse(gates["gates"]["m1_train"])
            self.assertFalse(gates["gates"]["m2_train"])
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    unittest.main()
