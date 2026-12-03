import json
import unittest
from pathlib import Path

import numpy as np
import yaml

from human_m2 import (
    CONFIG_PATH,
    blend_nn_ls,
    choose_rho,
    encode_calls,
    hap_folds,
    individual_folds,
    individual_of,
    li_stephens_batch,
    majority_row,
    nearest_batch,
    nearest_k_individuals,
    pairwise_dist,
    random_or_contig_mask,
    rare_variant_sites,
    site_blocks,
    unique_individuals,
)

ROOT = Path(__file__).resolve().parents[1]


class HumanM2SplitTests(unittest.TestCase):
    def test_config_records_retrain_tolerance(self) -> None:
        cfg = yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))
        self.assertEqual(cfg["seed"], 0)
        self.assertEqual(cfg["n_folds"], 5)
        self.assertEqual(cfg["n_site_blocks"], 5)
        self.assertEqual(cfg["repeats"], 5)
        self.assertIn(0.05, cfg["masks"])
        self.assertIn(0.20, cfg["masks"])
        self.assertIn(0.50, cfg["masks"])
        self.assertLessEqual(cfg["repeats"], 5)
        self.assertGreater(cfg["gru"]["retrain_tol"], 0)
        self.assertGreaterEqual(cfg["gru"]["epochs"], 10)
        self.assertGreaterEqual(len(cfg["rho_grid"]), 3)
        self.assertEqual(cfg["rho_select_window"], "c4")
        self.assertEqual(cfg["maf_cut"], 0.05)
        self.assertEqual(cfg["leakage_k"], [1, 3, 5])

    def test_leave_individual_out_keeps_both_haplotypes(self) -> None:
        alleles = json.loads((ROOT / "results" / "c4" / "alleles.json").read_text(encoding="utf-8"))
        haplotypes = alleles["haplotypes"]
        people = unique_individuals(haplotypes)
        folds = individual_folds(people, 5, 0)
        hap_fold = hap_folds(haplotypes, folds)
        self.assertEqual(len(people), alleles["individual_count"])
        self.assertEqual(len(haplotypes), alleles["haplotype_count"])
        self.assertGreaterEqual(len(people), 20)
        for fold in range(5):
            train_people = {individual_of(name) for name, value in zip(haplotypes, hap_fold) if value != fold}
            test_people = {individual_of(name) for name, value in zip(haplotypes, hap_fold) if value == fold}
            self.assertTrue(train_people.isdisjoint(test_people))
            self.assertTrue(train_people)
            self.assertTrue(test_people)
        for person in people:
            slots = {int(hap_fold[i]) for i, name in enumerate(haplotypes) if individual_of(name) == person}
            self.assertEqual(slots, {folds[person]})

    def test_site_blocks_are_consecutive(self) -> None:
        blocks = site_blocks(11, 5)
        self.assertEqual(len(blocks), 11)
        self.assertEqual(sorted(set(blocks.tolist())), [0, 1, 2, 3, 4])
        for fold in range(5):
            idx = np.where(blocks == fold)[0]
            if idx.size:
                self.assertEqual(int(idx.max() - idx.min() + 1), int(idx.size))


class HumanM2ModelTests(unittest.TestCase):
    def test_encode_keeps_missing_unknown(self) -> None:
        mat = encode_calls(["0.1", "A.0"])
        self.assertEqual(mat.shape, (2, 3))
        self.assertEqual(int(mat[0, 1]), -1)
        self.assertEqual(int(mat[1, 0]), 10)

    def test_nn_beats_majority_when_a_relative_remains(self) -> None:
        # Four people, two shared haplotypes. Hold out person 0: majority is the
        # other group's allele; nearest neighbor copies the remaining relative.
        pattern_a = np.zeros((2, 12), dtype=np.int16)
        pattern_b = np.ones((6, 12), dtype=np.int16)
        train = np.vstack([pattern_a, pattern_b])
        query = np.zeros((2, 12), dtype=np.int16)
        mask = np.zeros(12, dtype=bool)
        mask[6:] = True
        maj = np.repeat(majority_row(train)[None, :], 2, axis=0)
        nn = nearest_batch(train, query, mask)
        ls = li_stephens_batch(train, query, mask, 0.02)
        self.assertTrue(np.all(maj[:, 6:] == 1))
        self.assertTrue(np.all(nn[:, 6:] == 0))
        self.assertTrue(np.all(ls[:, 6:] == 0))

    def test_li_stephens_does_not_copy_a_missing_template(self) -> None:
        missing = np.full((1, 8), -1, dtype=np.int16)
        good = np.zeros((3, 8), dtype=np.int16)
        train = np.vstack([missing, good])
        query = np.zeros((1, 8), dtype=np.int16)
        mask = np.zeros(8, dtype=bool)
        mask[4:] = True
        hat = li_stephens_batch(train, query, mask, 0.02)
        self.assertTrue(np.all(hat[:, 4:] == 0))

    def test_choose_rho_returns_a_grid_value(self) -> None:
        train = np.zeros((6, 10), dtype=np.int16)
        query_like = np.vstack([train, np.ones((2, 10), dtype=np.int16)])
        hap_fold = np.array([0, 0, 1, 1, 2, 2, 0, 1], dtype=np.int16)
        blocks = site_blocks(10, 5)
        cfg = {"n_folds": 3, "n_site_blocks": 5, "rho": 0.02}
        sweep = choose_rho(query_like, hap_fold, blocks, cfg, [0.02, 0.2])
        self.assertIn(sweep["chosen"], {0.02, 0.2})
        self.assertEqual(len(sweep["grid"]), 2)

    def test_blend_uses_ls_only_on_rare_variant_sites(self) -> None:
        nn = np.zeros((1, 6), dtype=np.int16)
        ls = np.ones((1, 6), dtype=np.int16)
        freqs = [
            {0: 1.0},
            {0: 0.99, 1: 0.01},
            {0: 0.7, 1: 0.3},
            {0: 0.98, 1: 0.02},
            {0: 1.0},
            {0: 0.5, 1: 0.5},
        ]
        rare = rare_variant_sites(freqs, 0.05)
        self.assertEqual(rare.tolist(), [False, True, False, True, False, False])
        blended = blend_nn_ls(nn, ls, freqs, 0.05)
        self.assertEqual(blended.tolist(), [[0, 1, 0, 1, 0, 0]])

    def test_nearest_k_individuals_are_unique_people(self) -> None:
        train = np.vstack([np.zeros((2, 8), dtype=np.int16), np.ones((4, 8), dtype=np.int16)])
        query = np.zeros((1, 8), dtype=np.int16)
        mask = np.zeros(8, dtype=bool)
        mask[4:] = True
        dist = pairwise_dist(train, query, mask)
        people = nearest_k_individuals(dist, np.array(["A", "A", "B", "B", "C", "C"]), 2)
        self.assertEqual(people, [["A", "B"]])

    def test_contiguous_mask_is_one_span(self) -> None:
        rng = np.random.default_rng(0)
        mask = random_or_contig_mask(20, 0.25, rng, True)
        idx = np.where(mask)[0]
        self.assertEqual(int(idx.max() - idx.min() + 1), int(idx.size))
        self.assertEqual(int(mask.sum()), 5)


class HumanM2ProductTests(unittest.TestCase):
    def test_written_scores_keep_the_split_and_majority_bar(self) -> None:
        path = ROOT / "results" / "models" / "human_m2.json"
        if not path.is_file():
            self.skipTest("human_m2 scores are not on disk yet")
        doc = json.loads(path.read_text(encoding="utf-8"))
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        nn = doc["site_block"]["nn"]["accuracy_mean"]
        maj = doc["site_block"]["majority"]["accuracy_mean"]
        self.assertGreater(nn, maj)
        self.assertEqual(feasibility["gates"]["m2_train"], doc["beats_majority"])
        self.assertIn("m1_train", feasibility["gates"])
        self.assertIn("leave-individual-out", doc["split"])
        self.assertEqual(doc["repeats"], 5)
        self.assertGreaterEqual(doc["gru_epochs"], 10)
        self.assertEqual(sorted(doc["mask_windows"]), sorted(doc["windows"]))
        self.assertEqual(doc["rho"], doc["rho_sweep"]["chosen"])
        self.assertIsNotNone(doc["retrain"]["within_tol"])
        self.assertIn("nn_ls", doc["site_block"])
        self.assertIn("rare", doc["site_block"]["nn"]["bins"])
        self.assertGreater(doc["site_block"]["nn"]["bins"]["rare"]["n_scored"], 0)
        self.assertEqual(sorted(doc["leakage"]["by_k"]), ["1", "3", "5"])
        self.assertIn("accuracy_drop", doc["leakage"]["by_k"]["5"]["nn"])
        delta = doc["paired"]["nn"]
        self.assertTrue(delta["excludes_zero"])
        self.assertGreater(delta["mean"], 0)
        att_path = ROOT / "results" / "models" / "human_m2_attention.json"
        hyb_path = ROOT / "results" / "models" / "human_m2_hybrid.json"
        v2_path = ROOT / "results" / "models" / "human_m2_attention_v2.json"
        models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
        hybrid_wins = False
        v2_wins = False
        if hyb_path.is_file():
            hyb = json.loads(hyb_path.read_text(encoding="utf-8"))
            hybrid_wins = bool(
                hyb.get("beats_attention_and_nn")
                and hyb.get("no_bin_loss")
                and hyb.get("deployed_on_figure") == "hybrid"
            )
            if hybrid_wins:
                self.assertEqual(doc["deployed"], "hybrid")
                self.assertIn("hybrid", doc["site_block"])
                self.assertEqual(models["metrics"]["human_m2"]["deployed"], "hybrid")
        if v2_path.is_file():
            v2 = json.loads(v2_path.read_text(encoding="utf-8"))
            v2_wins = bool((v2.get("deploy_rule") or {}).get("deploy") and v2.get("deployed_on_figure") == "attention_v2")
            if v2_wins:
                self.assertEqual(doc["deployed"], "attention_v2")
                self.assertIn("attention_v2", doc["site_block"])
                self.assertEqual(models["metrics"]["human_m2"]["deployed"], "attention_v2")
        if att_path.is_file() and not hybrid_wins and not v2_wins:
            att = json.loads(att_path.read_text(encoding="utf-8"))
            if att.get("beats_nn_and_majority") and att.get("deployed_on_figure") == "attention":
                self.assertEqual(doc["deployed"], "attention")
                self.assertIn("attention", doc["site_block"])
                self.assertEqual(models["metrics"]["human_m2"]["deployed"], "attention")


if __name__ == "__main__":
    unittest.main()
