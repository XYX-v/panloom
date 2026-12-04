import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
GBZ = ROOT / ".github" / "workflows" / "gbz-walks.yml"
ECOLI = ROOT / ".github" / "workflows" / "ecoli-ext.yml"
PAGES = ROOT / ".github" / "workflows" / "pages.yml"


def load(path: Path) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def on_block(doc: dict):
    """PyYAML 1.1 treats the Actions key `on` as boolean True."""
    return doc.get("on", doc.get(True))


class WorkflowGuardTests(unittest.TestCase):
    def test_gbz_walks_dispatch_env_and_size_guard(self) -> None:
        text = GBZ.read_text(encoding="utf-8")
        doc = load(GBZ)
        trigger = on_block(doc)
        self.assertIn("workflow_dispatch", trigger)
        inputs = trigger["workflow_dispatch"]["inputs"]
        self.assertIn("window", inputs)
        self.assertEqual(inputs["window"]["options"], ["c4", "all"])
        self.assertIn("PANLOOM_HPRC=$RUNNER_TEMP/hprc", text)
        self.assertNotIn("secrets.", text)
        self.assertNotRegex(text, r"secrets\.")
        self.assertIn("Size guard 20 MB", text)
        self.assertIn("20 * 1024 * 1024", text)
        self.assertNotIn("if bad else None", text)
        self.assertIn("if bad:", text)
        self.assertIn("pipeline/gbz_walk_extract.py", text)
        extract = (ROOT / "pipeline" / "gbz_walk_extract.py").read_text(encoding="utf-8")
        self.assertIn("methods.json", extract)
        self.assertIn("graph.json", extract)
        self.assertIn("parse_window_gfa", extract)
        self.assertIn("vg convert", extract)
        self.assertIn("vg view", extract)
        self.assertIn("chunk_paths", extract)
        self.assertIn("gbwt_samples", extract)
        self.assertIn("paths_list_metadata", extract)
        self.assertIn("gbwt_path_names", extract)
        self.assertIn("find_paths_by", extract)
        self.assertIn("Commit walk slices", text)
        self.assertIn("git pull --rebase", text)
        self.assertIn("fetch-depth: 0", text)
        self.assertIn("swapon", text)
        self.assertIn("results/human/gbz_samples.json", text)
        self.assertNotIn("overnight_raw/hprc/walks", text)

    def test_ecoli_ext_dispatch_no_secret_size_guard(self) -> None:
        text = ECOLI.read_text(encoding="utf-8")
        doc = load(ECOLI)
        self.assertIn("workflow_dispatch", on_block(doc))
        self.assertNotIn("secrets.", text)
        self.assertIn("Size guard 20 MB", text)
        self.assertIn("20 * 1024 * 1024", text)
        self.assertNotIn("if n > 20*1024*1024 else None", text)
        self.assertIn("if n > 20 * 1024 * 1024:", text)
        self.assertIn("pipeline/ecoli_ext.py --graph40", text)
        self.assertIn("pip install pyyaml numpy scikit-learn xgboost", text)
        self.assertIn("quay.io/biocontainers/minimap2:2.28--h577a1d6_4", text)
        self.assertNotIn("he4a0461_4", text)
        self.assertIn("FATAL: Python imports failed before graph40", text)
        self.assertIn("FATAL: docker image tag not found", text)
        self.assertIn("Fail early if imports or images missing", text)
        self.assertIn("graph40_summary.json", text)
        self.assertIn("PANLOOM_ECOLI_EXT=$RUNNER_TEMP/ecoli_ext", text)
        self.assertNotIn("results/ecoli/reconcile.json", text)
        self.assertIn("ecoli-ext-graph40", text)
        self.assertEqual(doc["permissions"]["contents"], "read")

    def test_extract_size_constant(self) -> None:
        import sys

        sys.path.insert(0, str(ROOT / "pipeline"))
        import gbz_walk_extract

        self.assertEqual(gbz_walk_extract.MAX_OUTPUT_BYTES, 20 * 1024 * 1024)

    def test_pages_workflow_uses_vite_base(self) -> None:
        text = PAGES.read_text(encoding="utf-8")
        doc = load(PAGES)
        trigger = on_block(doc)
        self.assertIn("workflow_dispatch", trigger)
        self.assertIn("push", trigger)
        self.assertIn("VITE_BASE: /panloom/", text)
        self.assertIn("npm ci", text)
        self.assertIn("npm run build", text)
        self.assertIn("actions/upload-pages-artifact", text)
        self.assertIn("actions/deploy-pages", text)
        self.assertIn("web/dist", text)
        self.assertNotIn("secrets.", text)
        self.assertEqual(doc["permissions"]["pages"], "write")


if __name__ == "__main__":
    unittest.main()
