import json
import unittest
from pathlib import Path

from wave_alleles import bubble_char, haplotype_names, parse_query, site_overlaps_bubble, split_gt, summarize_bubbles, token

ROOT = Path(__file__).resolve().parents[1]


class WaveAlleleParseTests(unittest.TestCase):
    def test_missing_stays_unknown(self) -> None:
        self.assertEqual(split_gt("."), (".", "."))
        self.assertEqual(split_gt("./."), (".", "."))
        self.assertEqual(split_gt("0|."), ("0", "."))
        self.assertEqual(token(""), ".")

    def test_multiallelic_keeps_the_alt_index(self) -> None:
        self.assertEqual(split_gt("2|0"), ("2", "0"))
        self.assertEqual(split_gt("1|2"), ("1", "2"))
        self.assertEqual(token("10"), "A")
        self.assertEqual(len(token("12")), 1)

    def test_phased_gt_does_not_swap_haplotypes(self) -> None:
        self.assertEqual(split_gt("1|0"), ("1", "0"))
        self.assertNotEqual(split_gt("1|0"), split_gt("0|1"))

    def test_query_rows_match_sample_slots(self) -> None:
        text = "10\tA\tG,T\t0|.,1|2,\n"
        sites, calls = parse_query(text, ["CHM13", "HG00097"])
        self.assertEqual(len(sites), 1)
        self.assertEqual(sites[0]["alt"], ["G", "T"])
        self.assertEqual(haplotype_names(["CHM13", "HG00097"]), ["CHM13#1", "CHM13#2", "HG00097#1", "HG00097#2"])
        self.assertEqual(calls, ["0", ".", "1", "2"])

    def test_bubble_overlap_uses_zero_based_so(self) -> None:
        bubble = {"id": "b:a", "start": 100, "end": 110}
        self.assertTrue(site_overlaps_bubble(101, bubble))
        self.assertTrue(site_overlaps_bubble(110, bubble))
        self.assertFalse(site_overlaps_bubble(100, bubble))
        self.assertFalse(site_overlaps_bubble(111, bubble))

    def test_unmapped_and_mixed_bubble_chars(self) -> None:
        self.assertEqual(bubble_char([]), "u")
        self.assertEqual(bubble_char([".", "."]), ".")
        self.assertEqual(bubble_char(["0", "0"]), "0")
        self.assertEqual(bubble_char(["0", "1"]), "x")
        bubbles = [{"id": "b:in", "start": 10, "end": 20}, {"id": "b:out", "start": 50, "end": 60}]
        sites = [{"pos": 15, "ref": "A", "alt": ["G"]}, {"pos": 40, "ref": "C", "alt": ["T"]}]
        calls = ["0.", "1."]
        rows = summarize_bubbles(calls, sites, bubbles)
        self.assertEqual(sites[0]["mapping"], "overlap")
        self.assertEqual(sites[1]["mapping"], "unmapped")
        self.assertEqual(rows, ["0u", "1u"])


class WaveAlleleProductTests(unittest.TestCase):
    def test_c4_rows_match_bcftools_window_counts(self) -> None:
        counts = json.loads((ROOT / "results" / "human" / "wave_window_counts.json").read_text(encoding="utf-8"))
        alleles = json.loads((ROOT / "results" / "c4" / "alleles.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        window = next(item for item in counts["windows"] if item["id"] == "c4")
        self.assertEqual(alleles["site_count"], window["site_count"])
        self.assertEqual(len(alleles["calls"]), alleles["haplotype_count"])
        self.assertEqual(len(alleles["calls"][0]), alleles["site_count"])
        self.assertGreaterEqual(alleles["haplotype_count"], 40)
        self.assertGreaterEqual(alleles["individual_count"], 20)
        self.assertFalse(feasibility["gates"]["m1_train"])
        self.assertFalse(feasibility["gates"]["m2_train"])
        self.assertTrue(feasibility["gates"]["m2_preconditions"])
