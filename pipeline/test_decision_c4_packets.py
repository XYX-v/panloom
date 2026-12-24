"""Protocol §11 checks on the frozen C4 decision packets. No retraining."""

from __future__ import annotations

import json
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEC = ROOT / "results" / "decision" / "c4"
PUBLIC = ROOT / "web" / "public" / "decision" / "c4"
ALLELES = ROOT / "results" / "c4" / "alleles.json"
POOLED_RARE = "0.4951964670510289"


class DecisionPacketTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.samples = json.loads((DEC / "c4.samples.json").read_text(encoding="utf-8"))
        cls.labels = json.loads((DEC / "c4.labels.json").read_text(encoding="utf-8"))
        cls.panel = json.loads((DEC / "c4.typing_panel.json").read_text(encoding="utf-8"))
        cls.loo = json.loads((DEC / "c4.loo.json").read_text(encoding="utf-8"))
        cls.genes = json.loads((DEC / "c4.genes.json").read_text(encoding="utf-8"))
        cls.prov = json.loads((DEC / "c4.provenance.json").read_text(encoding="utf-8"))
        cls.alleles = json.loads(ALLELES.read_text(encoding="utf-8"))

    def test_public_copy_matches_results(self) -> None:
        for name in ("c4.samples.json", "c4.labels.json", "c4.summary.json", "c4.cells.json", "c4.typing_panel.json", "c4.loo.json", "c4.genes.json", "c4.provenance.json"):
            a = (DEC / name).read_bytes()
            b = (PUBLIC / name).read_bytes()
            self.assertEqual(a, b, name)

    def test_cells_match_labels(self) -> None:
        cells = json.loads((DEC / "c4.cells.json").read_text(encoding="utf-8"))
        self.assertEqual(cells["haplotypes"], self.labels["cells"]["haplotypes"])
        self.assertEqual(cells["labels"], self.labels["cells"]["labels"])
        self.assertEqual(cells["reasons"], self.labels["cells"]["reasons"])
        self.assertTrue((PUBLIC / "c4.cells.json").exists())

    def test_summary_carries_allele_stats(self) -> None:
        summary = json.loads((DEC / "c4.summary.json").read_text(encoding="utf-8"))
        self.assertEqual(summary["counts"]["I"], 437686)
        self.assertTrue(summary["sites"][0]["alleles"])
        self.assertIn("accuracy", summary["sites"][0]["alleles"][0])

    def test_shape_and_alphabet(self) -> None:
        rows = self.labels["cells"]["labels"]
        self.assertEqual(len(rows), 464)
        self.assertTrue(all(len(row) == 970 for row in rows))
        counts = Counter()
        for row in rows:
            counts.update(row)
        self.assertEqual(set(counts), {"I", "R", "A", "?"})
        self.assertEqual(sum(counts.values()), 464 * 970)

    def test_missing_is_not_absent(self) -> None:
        calls = self.alleles["calls"]
        rows = self.labels["cells"]["labels"]
        reasons = self.labels["cells"]["reasons"]
        absent = 0
        for i, call in enumerate(calls):
            for j, ch in enumerate(call):
                lab = rows[i][j]
                if ch in {".", "u"}:
                    self.assertEqual(lab, "?", msg=f"{self.alleles['haplotypes'][i]} site {j}")
                if ch == "*":
                    self.assertEqual(lab, "?")
                    self.assertEqual(reasons[i][j], "*")
                if lab == "A":
                    self.assertNotIn(ch, {".", "u", "*"})
                    absent += 1
        self.assertGreater(absent, 0)

    def test_absent_is_zero_in_leaveout_panel(self) -> None:
        calls = self.alleles["calls"]
        haps = self.alleles["haplotypes"]
        rows = self.labels["cells"]["labels"]
        by_person: dict[str, list[int]] = {}
        for i, name in enumerate(haps):
            person = name.rsplit("#", 1)[0]
            by_person.setdefault(person, []).append(i)
        checked = 0
        for i, name in enumerate(haps):
            person = name.rsplit("#", 1)[0]
            skip = set(by_person[person])
            for j, lab in enumerate(rows[i]):
                if lab != "A":
                    continue
                allele = calls[i][j]
                others = 0
                for k, other in enumerate(calls):
                    if k in skip:
                        continue
                    if other[j] == allele:
                        others += 1
                self.assertEqual(others, 0, msg=f"{name} site {j} allele {allele}")
                checked += 1
        self.assertEqual(checked, sum(row.count("A") for row in rows))

    def test_imputable_meets_thresholds(self) -> None:
        rows = self.labels["cells"]["labels"]
        calls = self.alleles["calls"]
        sites = self.labels["sites"]
        lookup = [{item["allele"]: item for item in site["alleles"]} for site in sites]
        n_i = 0
        for i, lab_row in enumerate(rows):
            for j, lab in enumerate(lab_row):
                if lab != "I":
                    continue
                stats = lookup[j][calls[i][j]]
                self.assertGreaterEqual(stats["accuracy"], 0.95)
                self.assertGreaterEqual(stats["ci"][0], 0.90)
                n_i += 1
        self.assertGreater(n_i, 0)

    def test_c4_files_do_not_quote_pooled_rare(self) -> None:
        for path in DEC.glob("c4.*.json"):
            text = path.read_text(encoding="utf-8")
            self.assertNotIn(POOLED_RARE, text, path.name)
            if path.name != "c4.provenance.json":
                self.assertNotIn("0.495/0.541", text, path.name)

    def test_typing_panel_has_ci_and_both_rules(self) -> None:
        self.assertEqual(self.panel["model"]["name"], "attention_v2")
        self.assertFalse(self.panel["model"]["trained"])
        self.assertEqual(self.panel["default_target"], "rare-aware")
        for key in ("random", "selected_overall", "selected_rare_aware"):
            ks = [pt["k"] for pt in self.panel["curves"][key]]
            self.assertEqual(ks, [0, 10, 25, 50, 100, 200, 400, 800, 970])
            for pt in self.panel["curves"][key]:
                for bin_name in ("overall", "rare", "mid", "common"):
                    row = pt[bin_name]
                    self.assertIn("n", row)
                    self.assertIn("ci", row)
                    self.assertIn("accuracy", row)
        rec = self.panel["recommendations"]["rare-aware"]["k100"]
        self.assertEqual(len(rec["sites"]), 100)
        self.assertLessEqual(rec["n_must_type_in_panel"], rec["n_must_type_available"])
        self.assertEqual(self.panel["model"]["name"], "attention_v2")
        packed = json.dumps(self.panel)
        self.assertNotIn("li_stephens", packed)
        self.assertNotIn("\"hybrid\"", packed)

    def test_loo_is_frozen_targets_not_self(self) -> None:
        self.assertEqual(self.loo["name"], "reference_drop_on_frozen_targets")
        self.assertEqual(self.loo["n_target"], 64)
        self.assertEqual(len(self.loo["targets"]), 64)
        self.assertEqual(len(self.loo["individuals"]), 232)
        self.assertTrue(self.loo["targets"])
        for row in self.loo["individuals"]:
            self.assertIn("private_rare_alleles", row)
            self.assertIn("rare", row)
            if row["id"] in self.loo["targets"]:
                self.assertEqual(row["n_target"], 63)
            else:
                self.assertEqual(row["n_target"], 64)

    def test_samples_are_individuals(self) -> None:
        self.assertEqual(self.samples["n_samples"], 232)
        self.assertEqual(self.samples["n_haplotypes"], 464)
        self.assertEqual(sum(self.samples["population_counts"].values()), self.samples["n_with_population"])
        self.assertEqual(self.samples["n_matched_hprc"], 232)
        chm13 = next(row for row in self.samples["samples"] if row["id"] == "CHM13")
        self.assertEqual(chm13["match"], "matched")
        self.assertEqual(chm13["role"], "reference")
        self.assertIsNone(chm13["pop"])
        hg002 = next(row for row in self.samples["samples"] if row["id"] == "HG002")
        self.assertEqual(hg002["match"], "matched")
        self.assertEqual(hg002["role"], "giab")
        self.assertEqual(hg002["alternative_id"], "NA24385")

    def test_genes_cn_null_and_highlight(self) -> None:
        self.assertIsNone(self.genes["cn"])
        symbols = {gene["symbol"] for gene in self.genes["genes"]}
        for name in ("C4A", "C4B", "CYP21A2", "TNXB"):
            self.assertIn(name, symbols)
        self.assertGreater(len(symbols), 4)

    def test_provenance_untrained(self) -> None:
        self.assertFalse(self.prov["trained"])
        self.assertEqual(self.labels["holdout"], "single_site")
        self.assertEqual(self.labels["split"]["panel_after_leaveout"], 462)
        self.assertIn("HGSVC3", self.prov["external_validation"])


if __name__ == "__main__":
    unittest.main()
