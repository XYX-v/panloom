import unittest

from event_reconcile import label_graph_events, label_m1_events, reconcile_events
from reconcile import Allele, reconcile


class EventReconcileTest(unittest.TestCase):
    def test_keeps_a_three_base_substitution_as_one_match(self) -> None:
        reference = "ACGTACGT"
        allele = Allele(3, "GTA", "ACG")
        records = reconcile_events([allele], [allele])
        self.assertEqual([record.category for record in records], ["match"])
        split = reconcile(reference, [allele], [allele])
        self.assertGreater(len(split), 1)

    def test_overlap_without_the_same_allele_is_a_mismatch(self) -> None:
        records = reconcile_events([Allele(3, "GT", "AA")], [Allele(4, "T", "C")])
        self.assertEqual([record.category for record in records], ["allele_mismatch"])

    def test_indexed_labels_match_the_small_reconcile(self) -> None:
        graph = [Allele(3, "GTA", "ACG")]
        linear = [Allele(3, "GTA", "ACG")]
        self.assertEqual(label_graph_events(graph, linear)[(3, "GTA", "ACG")], "match")
        self.assertEqual(label_graph_events([Allele(3, "GT", "AA")], [Allele(4, "T", "C")])[(3, "GT", "AA")], "allele_mismatch")

    def test_covered_unmatched_events_are_writing_diff_not_blind_spots(self) -> None:
        graph = [Allele(5, "AAAA", "")]
        linear: list[Allele] = []
        spans = {(5, "AAAA", ""): (4, 8)}
        labels = label_m1_events(graph, linear, coverage=[(0, 100)], spans=spans)
        self.assertEqual(labels[(5, "AAAA", "")], "writing_diff")
        labels = label_m1_events(graph, linear, coverage=[(80, 90)], spans=spans)
        self.assertEqual(labels[(5, "AAAA", "")], "uncovered")


if __name__ == "__main__":
    unittest.main()
