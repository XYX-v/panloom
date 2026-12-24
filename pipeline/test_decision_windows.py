"""Shared schema checks for every M2 decision window. No retraining."""

from __future__ import annotations

import json
import sys
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "pipeline") not in sys.path:
    sys.path.insert(0, str(ROOT / "pipeline"))

import decision_c4 as decision

POOLED_RARE = "0.4951964670510289"
PUBLIC_NAMES = (
    "samples.json",
    "summary.json",
    "cells.json",
    "typing_panel.json",
    "loo.json",
    "genes.json",
    "provenance.json",
)


def _load(window: str, name: str) -> dict:
    return json.loads((ROOT / "results" / "decision" / window / f"{window}.{name}").read_text(encoding="utf-8"))


class DecisionWindowPacketTests(unittest.TestCase):
    def test_compare_file_matches_window_summaries(self) -> None:
        compare = json.loads((ROOT / "results" / "decision" / "compare.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "decision" / "compare.json").read_text(encoding="utf-8"))
        self.assertEqual(compare, public)
        self.assertFalse(compare["trained"])
        self.assertEqual(compare["model"], "attention_v2")
        self.assertEqual(compare["skipped"], [])
        self.assertEqual([row["id"] for row in compare["windows"]], list(decision.WINDOWS))
        self.assertNotIn(POOLED_RARE, json.dumps(compare))
        for row in compare["windows"]:
            summary = _load(row["id"], "summary.json")
            self.assertEqual(row["counts"], summary["counts"])
            self.assertEqual(row["n_sites"], summary["n_sites"])
            self.assertEqual(row["protocol_version"], decision.protocol_for(row["id"]))
            self.assertIsNone(row["cn"])

    def test_each_window_matches_protocol(self) -> None:
        for window in decision.WINDOWS:
            with self.subTest(window=window):
                self._check_window(window)

    def _check_window(self, window: str) -> None:
        protocol = decision.protocol_for(window)
        results = ROOT / "results" / "decision" / window
        public = ROOT / "web" / "public" / "decision" / window
        summary = _load(window, "summary.json")
        cells = _load(window, "cells.json")
        panel = _load(window, "typing_panel.json")
        loo = _load(window, "loo.json")
        samples = _load(window, "samples.json")
        genes = _load(window, "genes.json")
        prov = _load(window, "provenance.json")
        labels = json.loads((results / f"{window}.labels.json").read_text(encoding="utf-8"))
        alleles = json.loads((ROOT / "results" / window / "alleles.json").read_text(encoding="utf-8"))

        self.assertEqual(summary["protocol_version"], protocol)
        self.assertEqual(cells["protocol_version"], protocol)
        self.assertEqual(panel["protocol_version"], protocol)
        self.assertEqual(loo["protocol_version"], protocol)
        self.assertEqual(summary["region"], window)
        self.assertFalse(prov["trained"])
        self.assertFalse(panel["model"]["trained"])
        self.assertEqual(panel["model"]["name"], "attention_v2")
        self.assertEqual(labels["holdout"], "single_site")
        self.assertEqual(labels["split"]["panel_after_leaveout"], 462)

        n_hap = len(alleles["calls"])
        n_site = len(alleles["calls"][0])
        self.assertEqual(n_hap, 464)
        self.assertEqual(summary["n_haplotypes"], n_hap)
        self.assertEqual(summary["n_sites"], n_site)
        self.assertEqual(len(cells["labels"]), n_hap)
        self.assertTrue(all(len(row) == n_site for row in cells["labels"]))
        self.assertEqual(cells["haplotypes"], labels["cells"]["haplotypes"])
        self.assertEqual(cells["labels"], labels["cells"]["labels"])
        self.assertEqual(cells["reasons"], labels["cells"]["reasons"])

        counts = Counter()
        for row in cells["labels"]:
            counts.update(row)
        self.assertEqual(set(counts), {"I", "R", "A", "?"})
        self.assertEqual(sum(counts.values()), n_hap * n_site)
        self.assertEqual(dict(counts), summary["counts"])

        for stem in PUBLIC_NAMES:
            name = f"{window}.{stem}"
            self.assertEqual((results / name).read_bytes(), (public / name).read_bytes(), name)
        labels_name = f"{window}.labels.json"
        self.assertTrue((results / labels_name).is_file())
        if window == "c4":
            self.assertEqual((results / labels_name).read_bytes(), (public / labels_name).read_bytes())
        else:
            self.assertFalse((public / labels_name).exists(), labels_name)

        for path in results.glob(f"{window}.*.json"):
            text = path.read_text(encoding="utf-8")
            self.assertNotIn(POOLED_RARE, text, path.name)
            if path.name != f"{window}.provenance.json":
                self.assertNotIn("0.495/0.541", text, path.name)
        packed = json.dumps(panel)
        self.assertNotIn("li_stephens", packed)
        self.assertNotIn('"hybrid"', packed)

        self.assertEqual(panel["default_target"], "rare-aware")
        self.assertEqual(tuple(pt["k"] for pt in panel["curves"]["random"]), decision.k_grid_for(n_site))
        for key in ("random", "selected_overall", "selected_rare_aware"):
            for pt in panel["curves"][key]:
                for bin_name in ("overall", "rare", "mid", "common"):
                    row = pt[bin_name]
                    self.assertIn("n", row)
                    self.assertIn("ci", row)
                    self.assertIn("accuracy", row)
        rec = panel["recommendations"]["rare-aware"]["k100"]
        self.assertEqual(len(rec["sites"]), 100)

        self.assertEqual(loo["name"], "reference_drop_on_frozen_targets")
        self.assertEqual(loo["n_target"], 64)
        self.assertEqual(len(loo["targets"]), 64)
        self.assertEqual(len(loo["individuals"]), 232)
        self.assertEqual(loo["seed"], 20261217)
        sens = summary["sensitivity_090_080"]["counts"]
        self.assertEqual(sens["A"], summary["counts"]["A"])
        self.assertEqual(sens["?"], summary["counts"]["?"])
        self.assertGreaterEqual(sens["I"], summary["counts"]["I"])
        self.assertLessEqual(sens["R"], summary["counts"]["R"])
        self.assertEqual(loo["relatedness_sensitivity"]["n_flagged_pairs"], loo["relatedness_sensitivity"]["audit_n_flagged_pairs"])
        self.assertEqual(len(loo["haplotypes"]), 464)
        self.assertEqual(loo["hap_sort"], "secondary_to_individual")
        block = loo["sensitivity"]
        self.assertEqual(block["seed"], 20261218)
        self.assertEqual(len(block["targets"]), 64)
        self.assertEqual(len(set(block["targets"])), 64)
        self.assertNotEqual(set(block["targets"]), set(loo["targets"]))
        self.assertEqual(block["overlap_n"], len(set(loo["targets"]) & set(block["targets"])))
        self.assertLess(block["overlap_n"], 64)
        self.assertEqual(len(block["individuals"]), 232)
        pop_block = loo["population_stratified"]
        self.assertEqual(pop_block["target_rule"], "stratified_by_pop")
        self.assertEqual(len(pop_block["targets"]), 64)
        self.assertNotEqual(set(pop_block["targets"]), set(loo["targets"]))
        self.assertEqual(pop_block["overlap_n"], len(set(loo["targets"]) & set(pop_block["targets"])))
        self.assertLess(pop_block["overlap_n"], 64)
        self.assertEqual(len(pop_block["individuals"]), 232)
        for row in loo["individuals"]:
            self.assertIn("private_rare_alleles", row)
            expect = 63 if row["id"] in loo["targets"] else 64
            self.assertEqual(row["n_target"], expect)

        self.assertEqual(samples["n_samples"], 232)
        self.assertEqual(samples["n_haplotypes"], 464)
        self.assertEqual(sum(samples["population_counts"].values()), samples["n_with_population"])
        self.assertEqual(samples["n_matched_hprc"], 232)
        self.assertEqual(samples["n_matched"], 232)
        self.assertEqual(samples["n_matched_1000g"], 100)
        chm13 = next(row for row in samples["samples"] if row["id"] == "CHM13")
        self.assertEqual(chm13["match"], "matched")
        self.assertTrue(chm13["match_hprc"])
        self.assertFalse(chm13["match_1000g"])
        self.assertEqual(chm13["role"], "reference")
        self.assertIsNone(chm13["pop"])
        hg002 = next(row for row in samples["samples"] if row["id"] == "HG002")
        self.assertEqual(hg002["match"], "matched")
        self.assertTrue(hg002["match_hprc"])
        self.assertEqual(hg002["role"], "giab")
        self.assertEqual(hg002["alternative_id"], "NA24385")

        self.assertIsNone(genes["cn"])
        self.assertEqual(genes["highlight"], decision.HIGHLIGHT[window])

        self._missing_is_not_absent(alleles, cells)
        self._absent_is_zero(alleles, cells)
        self._imputable_meets_thresholds(alleles, cells, summary)

    def _missing_is_not_absent(self, alleles: dict, cells: dict) -> None:
        calls = alleles["calls"]
        rows = cells["labels"]
        reasons = cells["reasons"]
        absent = 0
        for i, call in enumerate(calls):
            for j, ch in enumerate(call):
                lab = rows[i][j]
                if ch in {".", "u"}:
                    self.assertEqual(lab, "?")
                if ch == "*":
                    self.assertEqual(lab, "?")
                    self.assertEqual(reasons[i][j], "*")
                if lab == "A":
                    self.assertNotIn(ch, {".", "u", "*"})
                    absent += 1
        self.assertGreater(absent, 0)

    def _absent_is_zero(self, alleles: dict, cells: dict) -> None:
        calls = alleles["calls"]
        haps = alleles["haplotypes"]
        rows = cells["labels"]
        by_person: dict[str, list[int]] = {}
        for i, name in enumerate(haps):
            by_person.setdefault(name.rsplit("#", 1)[0], []).append(i)
        checked = 0
        for i, name in enumerate(haps):
            skip = set(by_person[name.rsplit("#", 1)[0]])
            for j, lab in enumerate(rows[i]):
                if lab != "A":
                    continue
                allele = calls[i][j]
                others = sum(1 for k, other in enumerate(calls) if k not in skip and other[j] == allele)
                self.assertEqual(others, 0, msg=f"{name} site {j} allele {allele}")
                checked += 1
        self.assertEqual(checked, sum(row.count("A") for row in rows))

    def _imputable_meets_thresholds(self, alleles: dict, cells: dict, summary: dict) -> None:
        lookup = [{item["allele"]: item for item in site.get("alleles") or []} for site in summary["sites"]]
        n_i = 0
        for i, lab_row in enumerate(cells["labels"]):
            call = alleles["calls"][i]
            for j, lab in enumerate(lab_row):
                if lab != "I":
                    continue
                stats = lookup[j][call[j]]
                self.assertGreaterEqual(stats["accuracy"], 0.95)
                self.assertGreaterEqual(stats["ci"][0], 0.90)
                n_i += 1
        self.assertGreater(n_i, 0)


if __name__ == "__main__":
    unittest.main()
