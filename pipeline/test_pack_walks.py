import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT / "pipeline"))

import pack_walks


TOY = {
    "window": "toy",
    "chrom": "chr6",
    "start": 100,
    "end": 200,
    "named_sample_paths": 0,
    "nodes": [
        {"id": "n1", "length": 10, "preview": "ACGTACGTACGTACGTXXXX"},
        {"id": "n2", "length": 5, "preview": "GGGGG"},
        {"id": "n3", "length": 7, "preview": "TTTTTTT"},
        {"id": "n4", "length": 3},
    ],
    "edges": [
        {"from": "n1", "to": "n2"},
        {"from": "n2", "to": "n3"},
        {"from": "n2", "to": "n4"},
    ],
    "paths": [
        {"name": "GRCh38#0#chr6:1-20", "nodes": ["n1", "n2", "n3"]},
        {"name": "thread_0", "nodes": ["n1", "n4"]},
        {"name": "thread_1", "nodes": ["n1", "n2", "n3"]},
    ],
}


class PackWalksTests(unittest.TestCase):
    def test_pack_unpack_roundtrip_on_toy_fixture(self) -> None:
        packed, deferred = pack_walks.pack_graph(TOY, inline_limit=64 * 1024)
        self.assertIsNone(deferred)
        self.assertEqual(packed["named_sample_paths"], 0)
        self.assertEqual(packed["sample_map"], "not_obtained")
        self.assertEqual(packed["path_count"], 3)
        self.assertEqual(packed["path_walks"], 3)
        self.assertEqual(packed["reference"], "GRCh38#0#chr6:1-20")
        unpacked = pack_walks.unpack_graph(packed)
        by_name = {path["name"]: path["nodes"] for path in unpacked["paths"]}
        self.assertEqual(by_name["GRCh38#0#chr6:1-20"], ["n1", "n2", "n3"])
        self.assertEqual(by_name["thread_0"], ["n1", "n4"])
        self.assertEqual(by_name["thread_1"], ["n1", "n2", "n3"])
        occ = {node["id"]: node["occupancy"] for node in unpacked["nodes"]}
        self.assertEqual(occ, {"n1": 3, "n2": 2, "n3": 2, "n4": 1})
        for node in unpacked["nodes"]:
            preview = node.get("preview")
            if preview:
                self.assertLessEqual(len(preview), 16)

    def test_encode_decode_uint16_and_json(self) -> None:
        small = [0, 1, 2]
        payload, enc = pack_walks.encode_indices(small, 16)
        self.assertEqual(pack_walks.decode_indices(payload, enc, 16), small)
        wide = list(range(400))
        payload, enc = pack_walks.encode_indices(wide, 16)
        self.assertEqual(enc, "u16")
        self.assertEqual(pack_walks.decode_indices(payload, enc, 16), wide)

    def test_does_not_invent_dropped_walks(self) -> None:
        src = {
            "window": "amy1",
            "named_sample_paths": 0,
            "walks": "dropped_over_size",
            "nodes": [{"id": "a", "length": 2}, {"id": "b", "length": 3}],
            "edges": [{"from": "a", "to": "b"}],
            "paths": [{"name": "thread_0"}, {"name": "CHM13#0#chr1:1-2"}],
        }
        packed, deferred = pack_walks.pack_graph(src)
        self.assertIsNone(deferred)
        self.assertEqual(packed["walks"], "dropped_over_size")
        self.assertEqual(packed["path_names"], ["thread_0", "CHM13#0#chr1:1-2"])
        self.assertEqual(packed["path_walks"], 0)
        unpacked = pack_walks.unpack_graph(packed)
        self.assertEqual(unpacked["paths"][0]["nodes"], [])
        self.assertTrue(all(node["occupancy"] == 0 for node in packed["nodes"]))

    def test_defers_paths_when_inline_budget_is_tiny(self) -> None:
        packed, deferred = pack_walks.pack_graph(TOY, inline_limit=200, defer_limit=64 * 1024)
        self.assertEqual(packed["walks"], "deferred")
        self.assertTrue(packed.get("paths_asset"))
        self.assertIsNotNone(deferred)
        unpacked = pack_walks.unpack_graph(packed, deferred)
        self.assertEqual(unpacked["paths"][1]["nodes"], ["n1", "n4"])
        occ = {node["id"]: node["occupancy"] for node in packed["nodes"]}
        self.assertEqual(occ["n1"], 3)

    def test_c4_packed_file_stays_under_budget_when_present(self) -> None:
        dest = ROOT / "web" / "public" / "regions" / "c4.walks.json"
        if not dest.is_file():
            self.skipTest("c4.walks.json not packed yet")
        size = dest.stat().st_size
        self.assertLess(size, pack_walks.C4_MAX_BYTES)
        packed = json.loads(dest.read_text(encoding="utf-8"))
        self.assertEqual(packed["named_sample_paths"], 0)
        self.assertGreaterEqual(packed["node_count"], 1000)
        self.assertEqual(packed["walks"], "obtained")
        unpacked = pack_walks.unpack_graph(packed)
        thread = next(path for path in unpacked["paths"] if path["name"] == "thread_0")
        self.assertGreater(len(thread["nodes"]), 0)
        self.assertTrue(all(name.startswith("thread_") or "#" in name for name in packed["path_names"]))
        self.assertFalse(any(name[:2] in {"HG", "NA"} and name[2:6].isdigit() for name in packed["path_names"] if not name.startswith("thread_")))


if __name__ == "__main__":
    unittest.main()
