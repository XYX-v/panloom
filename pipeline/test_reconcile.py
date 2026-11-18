import unittest

from reconcile import Allele, reconcile


class ReconcileTest(unittest.TestCase):
    def test_same_single_base_change_matches(self) -> None:
        reference = "ACGTACGT"
        allele = Allele(3, "G", "T")
        records = reconcile(reference, [allele], [allele])
        self.assertEqual([record.category for record in records], ["match"])

    def test_unmatched_sides_stay_on_their_own_side(self) -> None:
        reference = "ACGTACGT"
        records = reconcile(
            reference,
            [Allele(3, "G", "T")],
            [Allele(7, "G", "A")],
        )
        self.assertEqual(
            sorted(record.category for record in records),
            ["graph_only", "linear_only"],
        )

    def test_same_position_with_a_different_base_is_a_mismatch(self) -> None:
        reference = "ACGTACGT"
        records = reconcile(
            reference,
            [Allele(3, "G", "T")],
            [Allele(3, "G", "A")],
        )
        self.assertEqual([record.category for record in records], ["allele_mismatch"])

    def test_left_aligns_an_insertion_written_at_two_places(self) -> None:
        reference = "GGGGC"
        records = reconcile(
            reference,
            [Allele(1, "G", "GG")],
            [Allele(4, "G", "GG")],
        )
        self.assertEqual([record.category for record in records], ["match"])
        self.assertEqual(records[0].pos, 1)
        self.assertEqual(records[0].alt, "G")

    def test_left_aligns_a_deletion_in_a_homopolymer(self) -> None:
        reference = "AAAAT"
        records = reconcile(
            reference,
            [Allele(1, "AA", "A")],
            [Allele(3, "AA", "A")],
        )
        self.assertEqual([record.category for record in records], ["match"])
        self.assertEqual(records[0].pos, 1)

    def test_splits_a_multi_base_substitution_into_single_bases(self) -> None:
        reference = "AAAAACTAAA"
        records = reconcile(
            reference,
            [Allele(5, "A", "G"), Allele(6, "C", "T")],
            [Allele(5, "ACT", "GTT")],
        )
        self.assertEqual([record.category for record in records], ["match", "match"])

    def test_symbolic_allele_is_incomparable(self) -> None:
        reference = "ACGTACGT"
        records = reconcile(
            reference,
            [Allele(3, "G", "<DEL>")],
            [Allele(3, "G", "T")],
        )
        self.assertEqual(
            sorted(record.category for record in records),
            ["incomparable", "linear_only"],
        )

    def test_ref_that_disagrees_with_the_sequence_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            reconcile("ACGT", [Allele(1, "T", "A")], [])


if __name__ == "__main__":
    unittest.main()
