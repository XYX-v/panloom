"""Masking curves and drop-nearest leakage for deployed haplotype attention.

Same leave-individual-out folds as pipeline/human_m2.py. Methods are majority,
nearest neighbor, and attention at tau from human_m2_attention.json.
Does not retrain GRU. Does not invent scores.
"""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

import numpy as np

import human_m2
import human_m2_attention

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m2_attention_masks.json"
PUBLIC = ROOT / "web" / "public" / "human_m2_attention_masks.json"
ATTENTION = ROOT / "results" / "models" / "human_m2_attention.json"
PROTOCOLS = (
    ("random:0.05", 0.05, False),
    ("random:0.20", 0.20, False),
    ("random:0.50", 0.50, False),
    ("contiguous:0.20", 0.20, True),
)
METHODS = ("majority", "nn", "attention")


def load_tau() -> float:
    if not ATTENTION.is_file():
        raise SystemExit("results/models/human_m2_attention.json is missing")
    doc = json.loads(ATTENTION.read_text(encoding="utf-8"))
    tau = (doc.get("tau") or {}).get("chosen")
    if tau is None:
        raise SystemExit("attention json has no chosen tau")
    return float(tau)


def predict_three(train: np.ndarray, query: np.ndarray, mask: np.ndarray, tau: float) -> dict[str, np.ndarray]:
    maj = human_m2.majority_row(train)
    nn = human_m2.fill_with_majority(human_m2.nearest_batch(train, query, mask), maj)
    att = human_m2.fill_with_majority(human_m2_attention.attention_batch(train, query, mask, tau), maj)
    return {
        "majority": np.repeat(maj[None, :], query.shape[0], axis=0),
        "nn": nn,
        "attention": att,
    }


def run_masks(mat: np.ndarray, hap_fold: np.ndarray, cfg: dict, seed: int, tau: float) -> dict[str, dict[str, list]]:
    rng = np.random.default_rng(seed + 17)
    n_folds = int(cfg["n_folds"])
    repeats = int(cfg["repeats"])
    out: dict[str, dict[str, list]] = {}
    for label, frac, contiguous in PROTOCOLS:
        bucket: dict[str, list] = defaultdict(list)
        for fold in range(n_folds):
            train_i, test_i = human_m2.fold_indices(hap_fold, fold)
            train = mat[train_i]
            query = mat[test_i]
            freqs = human_m2.allele_frequency(train)
            for repeat in range(repeats):
                mask = human_m2.random_or_contig_mask(mat.shape[1], float(frac), rng, contiguous)
                preds = predict_three(train, query, mask, tau)
                for name, hat in preds.items():
                    for row_i, truth in enumerate(query):
                        scored = human_m2.score_sites(truth, hat[row_i], freqs, mask)
                        if scored.get("accuracy") is not None:
                            bucket[name].append(scored)
            print(
                json.dumps({"event": "mask_fold", "label": label, "fold": fold, "test": int(test_i.size)}),
                flush=True,
            )
        out[label] = {name: rows for name, rows in bucket.items()}
    return out


def run_leakage(mat: np.ndarray, haplotypes: list[str], hap_fold: np.ndarray, blocks: np.ndarray, cfg: dict, tau: float) -> dict:
    ks = [int(item) for item in (cfg.get("leakage_k") or [1, 3, 5])]
    inds = np.array([human_m2.individual_of(name) for name in haplotypes])
    full: dict[str, list] = defaultdict(list)
    dropped: dict[int, dict[str, list]] = {k: defaultdict(list) for k in ks}
    for fold in range(int(cfg["n_folds"])):
        train_i, test_i = human_m2.fold_indices(hap_fold, fold)
        train = mat[train_i]
        query = mat[test_i]
        train_ind = inds[train_i]
        for block in range(int(cfg["n_site_blocks"])):
            mask = blocks == block
            if not np.any(mask):
                continue
            dist = human_m2.pairwise_dist(train, query, mask)
            freqs = human_m2.allele_frequency(train)
            preds = predict_three(train, query, mask, tau)
            for row_i, truth in enumerate(query):
                for name in METHODS:
                    full[name].append(human_m2.score_sites(truth, preds[name][row_i], freqs, mask))
            for k in ks:
                nearest = human_m2.nearest_k_individuals(dist, train_ind, k)
                for row_i, truth in enumerate(query):
                    drop_set = set(nearest[row_i])
                    keep = np.array([person not in drop_set for person in train_ind])
                    if not np.any(keep):
                        keep = np.ones(train.shape[0], dtype=bool)
                    reduced = train[keep]
                    freqs_r = human_m2.allele_frequency(reduced)
                    hats = predict_three(reduced, truth[None, :], mask, tau)
                    for name in METHODS:
                        dropped[k][name].append(human_m2.score_sites(truth, hats[name][0], freqs_r, mask))
        print(json.dumps({"event": "leak_fold", "fold": fold, "test": int(test_i.size)}), flush=True)
    rng = np.random.default_rng(int(cfg["seed"]) + 31)
    full_sum = {name: human_m2.summarize_method(rows, rng) for name, rows in full.items()}
    by_k = {}
    for k in ks:
        row = {}
        for name in METHODS:
            drop_sum = human_m2.summarize_method(dropped[k][name], rng)
            delta = None
            if full_sum[name]["mean"] is not None and drop_sum["mean"] is not None:
                delta = full_sum[name]["mean"] - drop_sum["mean"]
            row[name] = {"full_panel": full_sum[name], "drop_nearest_k": drop_sum, "accuracy_drop": delta, "k": k}
        by_k[str(k)] = row
    return {
        "window": "c4",
        "by_k": by_k,
        "note": "Nearest k individuals by Hamming distance on unmasked sites. Both haplotypes of a dropped person leave the panel. Attention uses the same drop set as NN.",
    }


def compact_mask_row(row: dict) -> dict:
    out = {}
    for name in METHODS:
        item = row.get(name) or {}
        out[name] = item.get("accuracy_mean")
        out[f"{name}_ci"] = item.get("ci")
        bins = item.get("bins") or {}
        for bin_name in human_m2.BINS:
            bin_row = bins.get(bin_name) or {}
            out[f"{name}_{bin_name}"] = bin_row.get("mean")
    return out


def main() -> None:
    cfg = human_m2.load_config()
    seed = int(cfg["seed"])
    rng = np.random.default_rng(seed)
    tau = load_tau()
    windows = [item["id"] if isinstance(item, dict) else str(item) for item in cfg["windows"]]
    mask_pool: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    per_window = {}
    leakage = {}
    for region_id in windows:
        doc = human_m2.load_window(region_id)
        mat = human_m2.encode_calls(doc["calls"])
        haplotypes = doc["haplotypes"]
        individuals = human_m2.unique_individuals(haplotypes)
        folds = human_m2.individual_folds(individuals, int(cfg["n_folds"]), seed)
        hap_fold = human_m2.hap_folds(haplotypes, folds)
        print(
            json.dumps(
                {
                    "event": "window",
                    "id": region_id,
                    "tau": tau,
                    "n_hap": int(mat.shape[0]),
                    "n_site": int(mat.shape[1]),
                }
            ),
            flush=True,
        )
        masks = run_masks(mat, hap_fold, cfg, seed, tau)
        per_window[region_id] = {
            label: {name: human_m2.summarize_method(rows, rng) for name, rows in methods.items()}
            for label, methods in masks.items()
        }
        for label, methods in masks.items():
            for name, rows in methods.items():
                mask_pool[label][name].extend(rows)
        if region_id == windows[0]:
            blocks = human_m2.site_blocks(mat.shape[1], int(cfg["n_site_blocks"]))
            leakage = run_leakage(mat, haplotypes, hap_fold, blocks, cfg, tau)
    pooled = {
        label: {name: human_m2.summarize_method(rows, rng) for name, rows in methods.items()}
        for label, methods in mask_pool.items()
    }
    payload = {
        "generated_by": "pipeline/human_m2_attention_masks.py",
        "split": "leave-individual-out",
        "tau": tau,
        "tau_source": "results/models/human_m2_attention.json",
        "windows": windows,
        "repeats": int(cfg["repeats"]),
        "protocols": [label for label, _frac, _contig in PROTOCOLS],
        "methods": list(METHODS),
        "masks": pooled,
        "per_window": per_window,
        "leakage": leakage,
        "note": (
            "Random 5/20/50% and one contiguous 20% mask, repeats=5, same individual folds as human_m2. "
            "Attention temperature is the nested-CV tau. Leakage is C4 only, matching human_m2.py."
        ),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    public = {
        "generated_by": payload["generated_by"],
        "tau": tau,
        "repeats": payload["repeats"],
        "windows": windows,
        "masks": {label: compact_mask_row(row) for label, row in pooled.items()},
        "leakage": {
            str(k): {
                "nn_drop": ((leakage.get("by_k") or {}).get(str(k), {}).get("nn") or {}).get("accuracy_drop"),
                "attention_drop": ((leakage.get("by_k") or {}).get(str(k), {}).get("attention") or {}).get("accuracy_drop"),
            }
            for k in ("1", "3", "5")
        },
        "note": payload["note"],
    }
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(public, indent=2) + "\n", encoding="utf-8")
    human_m2.apply_attention_and_write()
    print(
        json.dumps(
            {
                "tau": tau,
                "masks": {label: {name: (row.get(name) or {}).get("accuracy_mean") for name in METHODS} for label, row in pooled.items()},
                "leakage": public["leakage"],
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
