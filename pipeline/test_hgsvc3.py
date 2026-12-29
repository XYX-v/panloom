import json
import unittest
from pathlib import Path

from hgsvc3 import (
    CATEGORIES,
    EXPECTED_TBI_BYTES,
    EXPECTED_VCF_BYTES,
    graph_alleles,
    is_sv_scale,
    linear_allele,
    overlap_samples,
    overlaps_window,
    parse_samples,
    parse_sv_row,
    pooled_totals,
    record_row,
)
from event_reconcile import reconcile_events
from reconcile import Allele, Record

ROOT = Path(__file__).resolve().parents[1]
REGIONS = ("c4", "mhc-ii", "amy1", "lpa", "kir")


class Hgsvc3UnitTests(unittest.TestCase):
    def test_overlap_counts_direct_and_public_alias_only(self) -> None:
        wave = ["HG002", "HG00733", "HG02818", "NA19036", "NA19240"] + [f"W{i}" for i in range(227)]
        linear = ["HG00733", "HG02818", "NA19036", "NA19240", "NA24385", "NA12878"]
        overlap = overlap_samples(wave, linear)
        self.assertEqual(overlap["direct"], ["HG00733", "HG02818", "NA19036", "NA19240"])
        self.assertEqual(overlap["aliases"], [{"linear": "NA24385", "wave": "HG002"}])
        self.assertEqual(overlap["shared_count"], 5)
        self.assertEqual(overlap["wave_count"], 232)
        self.assertFalse(overlap["high_overlap"])

    def test_zero_shared_is_not_high_overlap(self) -> None:
        overlap = overlap_samples(["HG002"], ["NA12878"])
        self.assertEqual(overlap["shared_count"], 0)
        self.assertFalse(overlap["high_overlap"])

    def test_header_samples_start_after_format(self) -> None:
        header = "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tHG00733\tNA24385\n"
        self.assertEqual(parse_samples(header), ["HG00733", "NA24385"])

    def test_del_interval_uses_svlen_not_alt_sequence(self) -> None:
        site = parse_sv_row("chr1\t103620513\tDEL\t-94204")
        self.assertIsNotNone(site)
        assert site is not None
        self.assertEqual(site["pos"], 103620513)
        self.assertEqual(site["svtype"], "DEL")
        self.assertEqual(site["svlen"], -94204)
        self.assertEqual(site["ref_len"], 94205)
        self.assertTrue(overlaps_window(site, 103690000, 103780000))
        self.assertFalse(overlaps_window(site, 1, 100))
        allele = linear_allele(site)
        self.assertEqual(allele.pos, 103620513)
        self.assertGreater(len(allele.ref), 1)
        self.assertEqual(allele.alt, "")

    def test_equal_length_wave_sites_are_incomparable_against_sv_callset(self) -> None:
        self.assertFalse(is_sv_scale("A", "G"))
        self.assertTrue(is_sv_scale("A", "AT"))
        alleles, blocked = graph_alleles(
            [
                {"pos": 10, "ref": "A", "alt": ["G"]},
                {"pos": 20, "ref": "AC", "alt": ["A"]},
                {"pos": 30, "ref": "N", "alt": ["<DEL>"]},
            ]
        )
        self.assertEqual(len(alleles), 1)
        self.assertEqual(alleles[0].pos, 20)
        self.assertEqual([item.category for item in blocked], ["incomparable", "incomparable"])

    def test_event_reconcile_pairs_overlapping_spans(self) -> None:
        graph = [Allele(100, "AAAA", "")]
        linear = [Allele(100, "NNNN", "")]
        records = reconcile_events(graph, linear)
        self.assertEqual([item.category for item in records], ["allele_mismatch"])

    def test_record_row_does_not_keep_long_alleles(self) -> None:
        row = record_row(Record("linear_only", 10, "N" * 40, "N", "linear"))
        self.assertEqual(row["ref"], "N:40")
        self.assertEqual(row["alt"], "N")


class Hgsvc3ProductTests(unittest.TestCase):
    def test_sv_stays_closed_and_snv_opens_m1(self) -> None:
        overlap = json.loads((ROOT / "results" / "human" / "hgsvc3_overlap.json").read_text(encoding="utf-8"))
        snv = json.loads((ROOT / "results" / "human" / "hgsvc3_snv.json").read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        public_models = json.loads((ROOT / "web" / "public" / "models.json").read_text(encoding="utf-8"))
        self.assertEqual(overlap["files"]["vcf_bytes"], EXPECTED_VCF_BYTES)
        self.assertEqual(overlap["files"]["tbi_bytes"], EXPECTED_TBI_BYTES)
        self.assertEqual(overlap["overlap"]["direct"], ["HG00733", "HG02818", "NA19036", "NA19240"])
        self.assertEqual(overlap["overlap"]["aliases"], [{"linear": "NA24385", "wave": "HG002"}])
        self.assertEqual(overlap["overlap"]["shared_count"], 5)
        self.assertFalse(overlap["overlap"]["high_overlap"])
        self.assertFalse(overlap["m1"]["open"])
        self.assertFalse(overlap["m1"]["uncovered_defined"])
        self.assertEqual(overlap["m1"]["uncovered"], 0)
        self.assertTrue(snv["m1"]["open"])
        self.assertGreaterEqual(snv["m1"]["positive"], 300)
        self.assertGreaterEqual(snv["m1"]["negative"], 300)
        self.assertTrue(feasibility["gates"]["m1_train"])
        self.assertTrue(feasibility["gates"]["m2_train"])
        self.assertEqual(models["gates"], feasibility["gates"])
        self.assertEqual(models, public_models)
        self.assertEqual(feasibility["reconcile_counts"], snv["pooled"])
        self.assertEqual(sum(feasibility["reconcile_counts"].values()), sum(snv["pooled"][key] for key in CATEGORIES))
        for region_id in REGIONS:
            linear = json.loads((ROOT / "results" / region_id / "linear.json").read_text(encoding="utf-8"))
            reconcile = json.loads((ROOT / "results" / region_id / "reconcile.json").read_text(encoding="utf-8"))
            public = json.loads((ROOT / "web" / "public" / "regions" / f"{region_id}.reconcile.json").read_text(encoding="utf-8"))
            window = next(item for item in json.loads((ROOT / "results" / "human" / "wave_window_counts.json").read_text(encoding="utf-8"))["windows"] if item["id"] == region_id)
            self.assertEqual(reconcile["status"], "compared")
            self.assertEqual(public["totals"], reconcile["totals"])
            self.assertEqual(len(public["records"]), reconcile["n_records"])
            self.assertEqual(public["records"][: len(reconcile["records"])], reconcile["records"])
            self.assertEqual(public["records_clipped"], 0)
            self.assertEqual(sum(reconcile["totals"].values()), reconcile.get("n_records") or len(reconcile["records"]))
            self.assertGreater(linear["site_count"], 0)
            self.assertLessEqual(len(linear["sites"]), linear["site_count"])
            self.assertEqual(linear["start"], window["start"])
            self.assertEqual(linear["end"], window["end"])
            self.assertEqual(reconcile.get("unit"), "wave_site")
            for site in linear["sites"]:
                self.assertIn("pos", site)
                self.assertLessEqual(site["pos"], window["end"])
                self.assertGreaterEqual(site["pos"], window["start"])
            self.assertIn("HGSVC3", reconcile["linear_method"])
            self.assertNotIn("Minigraph-Cactus", reconcile["linear_method"])
            for record in reconcile["records"]:
                self.assertIn(record["category"], CATEGORIES)
                self.assertNotIn("<", record.get("ref", ""))
                self.assertTrue(len(str(record["ref"])) <= 20)
                self.assertTrue(len(str(record["alt"])) <= 20)


if __name__ == "__main__":
    unittest.main()
