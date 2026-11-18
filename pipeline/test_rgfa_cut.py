import unittest

from rgfa_cut import cut_lines


def lines(*rows: str) -> list[str]:
    return list(rows)


class CutTest(unittest.TestCase):
    def test_keeps_the_bubble_and_stops_at_the_backbone(self) -> None:
        graph = cut_lines(
            lines(
                "S\ts1\tAC\tLN:i:2\tSN:Z:GRCh38#0#chr6\tSO:i:10\tSR:i:0",
                "S\ts2\tGT\tLN:i:2\tSN:Z:GRCh38#0#chr6\tSO:i:12\tSR:i:0",
                "S\ts3\tTT",
                "S\ts4\tAA\tLN:i:2\tSN:Z:GRCh38#0#chr6\tSO:i:100\tSR:i:0",
                "S\ts5\tCC",
                "L\ts1\t+\ts2\t+\t0M",
                "L\ts1\t+\ts3\t+\t0M",
                "L\ts3\t+\ts2\t+\t0M",
                "L\ts2\t+\ts4\t+\t0M",
                "L\ts4\t+\ts5\t+\t0M",
                "L\ts5\t+\ts4\t+\t0M",
            ),
            reference="GRCh38#0#chr6",
            start=11,
            end=13,
        )
        self.assertEqual([node["id"] for node in graph["nodes"]], ["s1", "s2", "s3"])
        self.assertEqual(graph["backbone"], ["s1", "s2"])
        self.assertEqual(len(graph["edges"]), 3)
        self.assertNotIn("s5", {node["id"] for node in graph["nodes"]})

    def test_uses_sequence_length_when_ln_is_absent(self) -> None:
        graph = cut_lines(
            lines(
                "S\ta\tACGT\tSN:Z:GRCh38#0#chr6\tSO:i:0\tSR:i:0",
                "L\ta\t+\ta\t+\t0M",
            ),
            reference="GRCh38#0#chr6",
            start=2,
            end=3,
        )
        self.assertEqual(graph["nodes"][0]["length"], 4)

    def test_rejects_a_window_with_no_backbone(self) -> None:
        with self.assertRaises(ValueError):
            cut_lines(
                lines("S\ta\tAC\tSN:Z:GRCh38#0#chr6\tSO:i:0\tSR:i:0"),
                reference="GRCh38#0#chr6",
                start=50,
                end=60,
            )

    def test_follows_an_alt_chain(self) -> None:
        graph = cut_lines(
            lines(
                "S\tr\tAAAA\tLN:i:4\tSN:Z:GRCh38#0#chr1\tSO:i:0\tSR:i:0",
                "S\ta\tT",
                "S\tb\tG",
                "L\tr\t+\ta\t+\t0M",
                "L\ta\t+\tb\t+\t0M",
            ),
            reference="GRCh38#0#chr1",
            start=1,
            end=4,
        )
        self.assertEqual({node["id"] for node in graph["nodes"]}, {"r", "a", "b"})


if __name__ == "__main__":
    unittest.main()
