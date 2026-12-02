import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import gbz_walk_methods


class GbzWalkMethodsTest(unittest.TestCase):
    def test_three_named_methods(self) -> None:
        self.assertEqual(
            gbz_walk_methods.method_ids()[:3],
            ["chunk_t", "chunk_paths", "gbwt_samples"],
        )
        for method_id in ("paths_list_metadata", "gbwt_path_names", "chunk_gbwt_name", "find_paths_by"):
            self.assertIn(method_id, gbz_walk_methods.method_ids())
        text = " ".join(item["command"] for item in gbz_walk_methods.METHODS)
        self.assertIn("vg chunk", text)
        self.assertIn("-T", text)
        self.assertIn("vg paths", text)
        self.assertIn("vg gbwt -S -L -Z", text)
        self.assertIn("--haplotype-paths", text)
        self.assertIn("-T", " ".join(item["command"] for item in gbz_walk_methods.METHODS if item["id"] == "gbwt_path_names"))
        self.assertNotIn("sv.gfa", text)


if __name__ == "__main__":
    unittest.main()
