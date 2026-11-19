import unittest

from wave_vcf_probe import match_contig, parse_header


class WaveHeaderTests(unittest.TestCase):
    def test_parse_header_counts_samples_and_contigs(self) -> None:
        text = "\n".join(
            [
                "##fileformat=VCFv4.2",
                "##contig=<ID=GRCh38#0#chr6,length=170805979>",
                "##FORMAT=<ID=GT,Number=1,Type=String,Description=\"Genotype\">",
                "##FORMAT=<ID=AD,Number=R,Type=Integer,Description=\"AD\">",
                "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tHG00438#1\tHG00438#2",
            ]
        )
        parsed = parse_header(text)
        self.assertEqual(parsed["fileformat"], "VCFv4.2")
        self.assertEqual(parsed["contigs"], ["GRCh38#0#chr6"])
        self.assertEqual(parsed["format_ids"], ["GT", "AD"])
        self.assertEqual(parsed["sample_count"], 2)
        self.assertEqual(parsed["samples"], ["HG00438#1", "HG00438#2"])

    def test_match_contig_prefers_pansn(self) -> None:
        contigs = ["GRCh38#0#chr1", "GRCh38#0#chr6", "chr6"]
        self.assertEqual(match_contig(contigs, "chr6"), "chr6")
        self.assertEqual(match_contig(["GRCh38#0#chr6"], "chr6"), "GRCh38#0#chr6")
        self.assertIsNone(match_contig(["chr1"], "chr6"))


if __name__ == "__main__":
    unittest.main()
