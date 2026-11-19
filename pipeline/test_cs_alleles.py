import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from cs_alleles import alleles_from_cs, alleles_from_paf, coverage_from_paf, interval_covered
from reconcile import Allele


class CsAlleleTest(unittest.TestCase):
    def test_a_snp_insertion_and_deletion_keep_target_coordinates(self) -> None:
        alleles = alleles_from_cs(10, ":2*ag+tt-cc:1")
        self.assertEqual(
            alleles,
            [
                Allele(13, "A", "G"),
                Allele(14, "", "TT"),
                Allele(14, "CC", ""),
            ],
        )

    def test_secondary_and_low_mapq_alignments_are_dropped(self) -> None:
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "aln.paf"
            path.write_text(
                "\n".join(
                    [
                        "q\t100\t0\t10\t+\tNC_000913.3\t100\t0\t10\t10\t10\t60\ttp:A:P\tcs:Z:*ag",
                        "q\t100\t0\t10\t+\tNC_000913.3\t100\t0\t10\t10\t10\t60\ttp:A:S\tcs:Z:*tc",
                        "q\t100\t0\t10\t+\tNC_000913.3\t100\t0\t10\t10\t10\t10\ttp:A:P\tcs:Z:*cg",
                        "plasmid\t100\t0\t10\t+\tNC_000913.3\t100\t0\t10\t10\t10\t60\ttp:A:P\tcs:Z:*at",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            alleles = alleles_from_paf(path, "NC_000913.3", queries={"q"})
            self.assertEqual(alleles, [Allele(1, "A", "G")])
            covered = coverage_from_paf(path, "NC_000913.3", queries={"q"})
            self.assertEqual(covered, [(0, 10)])
            self.assertTrue(interval_covered(covered, 0, 10))
            self.assertFalse(interval_covered(covered, 40, 50))


if __name__ == "__main__":
    unittest.main()
