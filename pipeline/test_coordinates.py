import json
import unittest
from pathlib import Path

from coordinates import locate, position, window_half_open

ROOT = Path(__file__).resolve().parents[1]


class CoordinateTest(unittest.TestCase):
    def test_config_window_is_half_open_on_the_rGFA(self) -> None:
        self.assertEqual(window_half_open(31980000, 32050000), (31979999, 32050000))

    def test_backbone_bases_round_trip_on_C4(self) -> None:
        graph = json.loads((ROOT / "results" / "c4" / "graph.json").read_text(encoding="utf-8"))
        nodes = graph["nodes"]
        backbone = [node for node in nodes if node["backbone"]]
        for node in backbone:
            for offset in (0, node["length"] - 1):
                pos = position(nodes, node["id"], offset)
                self.assertEqual(locate(nodes, pos), (node["id"], offset))
        start = graph["start"]
        end = graph["end"]
        hits = 0
        for pos in range(start, end + 1, 1000):
            hit = locate(nodes, pos)
            if hit is None:
                continue
            hits += 1
            self.assertEqual(position(nodes, hit[0], hit[1]), pos)
        self.assertGreater(hits, 0)

    def test_off_backbone_nodes_do_not_map(self) -> None:
        graph = json.loads((ROOT / "results" / "c4" / "graph.json").read_text(encoding="utf-8"))
        alt = next(node for node in graph["nodes"] if not node["backbone"])
        self.assertIsNone(position(graph["nodes"], alt["id"], 0))


if __name__ == "__main__":
    unittest.main()
