import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from call_bed import alleles_from_call_bed
from reconcile import Allele


class CallBedTest(unittest.TestCase):
    def test_reference_path_calls_are_dropped_and_alts_keep_sequences(self) -> None:
        nodes = {
            "s1": {"sequence": "AAAA"},
            "s2": {"sequence": "GG"},
            "s3": {"sequence": "TTTT"},
            "s9": {"sequence": "CC"},
        }
        backbone = ["s1", "s2", "s3"]
        reference = "AAAAGGTTTT"
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "call.bed"
            path.write_text(
                "\n".join(
                    [
                        "NC_000913.3\t4\t6\t>s1\t>s3\t>s2:2:+:q:0:2",
                        "NC_000913.3\t4\t6\t>s1\t>s3\t>s9:2:+:q:0:2",
                        "NC_000913.3\t4\t6\t>s1\t>s3\t*:0:+:q:0:0",
                        "NC_000913.3\t6\t6\t>s2\t>s3\t>s9:2:+:q:0:2",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            alleles = alleles_from_call_bed(path, reference, nodes, backbone)
        self.assertEqual(
            alleles,
            [
                Allele(5, "GG", ""),
                Allele(5, "GG", "CC"),
                Allele(7, "", "CC"),
            ],
        )


if __name__ == "__main__":
    unittest.main()
