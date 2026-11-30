import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ReconcileStrataTest(unittest.TestCase):
    def test_window_totals_match_snv_file(self) -> None:
        snv = json.loads((ROOT / "results" / "human" / "hgsvc3_snv.json").read_text(encoding="utf-8"))
        strata = json.loads((ROOT / "results" / "human" / "reconcile_strata.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "reconcile_strata.json").read_text(encoding="utf-8"))
        self.assertEqual(strata["pooled"], snv["pooled"])
        self.assertEqual(strata, public)
        kind_n = sum(strata["by_kind"]["snp"].values()) + sum(strata["by_kind"]["indel"].values())
        self.assertEqual(kind_n, strata["by_kind_n"])
        self.assertEqual(kind_n, strata["m1"]["n"])
        self.assertEqual(strata["m1"]["n_pos"] + strata["m1"]["n_neg"], strata["m1"]["n"])
        window_kind = 0
        window_m1 = 0
        for region_id, window in snv["windows"].items():
            row = strata["by_window"][region_id]
            self.assertEqual(row["totals"], window["totals"])
            self.assertEqual(row["n_records"], window["n_records"])
            disk = json.loads((ROOT / "results" / region_id / "reconcile.json").read_text(encoding="utf-8"))
            public_rec = json.loads((ROOT / "web" / "public" / "regions" / f"{region_id}.reconcile.json").read_text(encoding="utf-8"))
            self.assertEqual(disk["totals"], window["totals"])
            self.assertEqual(public_rec["totals"], window["totals"])
            self.assertEqual(disk["n_records"], window["n_records"])
            self.assertEqual(disk["records_listed"], len(disk["records"]))
            self.assertEqual(disk["records_listed"] + disk["records_clipped"], disk["n_records"])
            self.assertEqual(public_rec["records_listed"] + public_rec["records_clipped"], public_rec["n_records"])
            window_kind += sum(row["by_kind"]["snp"].values()) + sum(row["by_kind"]["indel"].values())
            window_m1 += row["m1"]["n"]
        self.assertEqual(window_kind, kind_n)
        self.assertEqual(window_m1, strata["m1"]["n"])
        size = json.loads((ROOT / "results" / "human" / "reconcile_by_size.json").read_text(encoding="utf-8"))
        size_n = sum(int(row["comparable"]) for row in size["pooled"].values())
        self.assertEqual(size_n, kind_n)


class EcoliGrowthTest(unittest.TestCase):
    def test_full_k_matches_pangenome(self) -> None:
        pangenome = json.loads((ROOT / "results" / "ecoli" / "pangenome.json").read_text(encoding="utf-8"))
        growth = json.loads((ROOT / "results" / "ecoli" / "growth.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "web" / "public" / "ecoli_growth.json").read_text(encoding="utf-8"))
        self.assertEqual(growth, public)
        last = growth["series"][-1]
        self.assertEqual(last["k"], len(pangenome["strains"]))
        self.assertEqual(round(last["core_mean"]), pangenome["core"])
        self.assertEqual(round(last["pan_mean"]), pangenome["named_gene_count"])


if __name__ == "__main__":
    unittest.main()
