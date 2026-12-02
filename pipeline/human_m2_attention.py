"""Haplotype-attention candidate for human M2.

Softmax over other haplotypes by visible-site Hamming FRACTION distance.
Must beat both nearest-neighbor and majority on the same leave-individual-out
site-block split, with a positive paired CI vs NN, to replace the deployed NN.
This script does not retrain GRU and does not write ml_feasibility unless attention wins.
"""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

import numpy as np

import human_m2

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m2_attention.json"
PUBLIC = ROOT / "web" / "public" / "human_m2_attention.json"
TAU_GRID = (0.0005, 0.001, 0.002, 0.005, 0.01)
INNER_FOLDS = 3
TAU_GRID_NOTE = (
    "first grid 0.5-10 degenerate (collapsed to majority, 0.933); regrid 0.0005-0.01"
)


def pairwise_dist(train: np.ndarray, query: np.ndarray, mask: np.ndarray) -> np.ndarray:
    vis = np.where(~mask)[0]
    n_query = query.shape[0]
    n_train = train.shape[0]
    if vis.size == 0 or n_train == 0:
        return np.full((n_query, max(n_train, 1)), 1e9)
    t = train[:, vis]
    q = query[:, vis]
    mismatch = q[:, None, :] != t[None, :, :]
    valid = (q >= 0)[:, None, :] & (t >= 0)[None, :, :]
    dist = (mismatch & valid).sum(axis=2).astype(np.float64)
    n_valid = valid.sum(axis=2)
    return np.where(n_valid > 0, dist / np.maximum(n_valid, 1), 1e9)


def attention_from_dist(
    train: np.ndarray,
    query: np.ndarray,
    mask: np.ndarray,
    dist: np.ndarray,
    temperature: float,
) -> np.ndarray:
    logits = -dist / max(float(temperature), 1e-6)
    logits = logits - logits.max(axis=1, keepdims=True)
    weight = np.exp(logits)
    weight = weight / np.maximum(weight.sum(axis=1, keepdims=True), 1e-12)
    n_query, n_site = query.shape
    hat = np.full((n_query, n_site), human_m2.MISSING, dtype=np.int16)
    max_allele = int(max(int(train.max(initial=0)), 0))
    for site in np.where(mask)[0]:
        col = train[:, site]
        scores = np.full((n_query, max_allele + 1), -1.0)
        for allele in range(max_allele + 1):
            pick = col == allele
            if not np.any(pick):
                continue
            scores[:, allele] = weight[:, pick].sum(axis=1)
        hat[:, site] = scores.argmax(axis=1).astype(np.int16)
        empty = scores.max(axis=1) < 0
        hat[empty, site] = human_m2.MISSING
    return hat


def attention_batch(train: np.ndarray, query: np.ndarray, mask: np.ndarray, temperature: float) -> np.ndarray:
    dist = pairwise_dist(train, query, mask)
    return attention_from_dist(train, query, mask, dist, temperature)


def _score_attention(
    train: np.ndarray,
    query: np.ndarray,
    mask: np.ndarray,
    dist: np.ndarray,
    tau: float,
    maj: np.ndarray,
    freqs: list,
) -> list[float]:
    hat = human_m2.fill_with_majority(attention_from_dist(train, query, mask, dist, tau), maj)
    accs: list[float] = []
    for row_i, truth in enumerate(query):
        acc = human_m2.score_sites(truth, hat[row_i], freqs, mask)["accuracy"]
        if acc is not None:
            accs.append(float(acc))
    return accs


def choose_tau(
    mat: np.ndarray,
    hap_fold: np.ndarray,
    haplotypes: list[str],
    blocks: np.ndarray,
    cfg: dict,
    seed: int,
) -> dict:
    """Pick tau on C4 by nested inner-individual CV. Outer test haplotypes stay unused."""
    n_outer = int(cfg["n_folds"])
    n_blocks = int(cfg["n_site_blocks"])
    acc_by_tau: dict[float, list[float]] = {float(tau): [] for tau in TAU_GRID}
    for outer in range(n_outer):
        train_i, _test_i = human_m2.fold_indices(hap_fold, outer)
        if train_i.size == 0:
            continue
        train_names = [haplotypes[int(i)] for i in train_i]
        individuals = human_m2.unique_individuals(train_names)
        n_inner = min(INNER_FOLDS, len(individuals))
        if n_inner < 2:
            continue
        inner_map = human_m2.individual_folds(individuals, n_inner, seed + 31 * (outer + 1))
        inner_hap_fold = human_m2.hap_folds(train_names, inner_map)
        for inner in range(n_inner):
            inner_train_rel, inner_val_rel = human_m2.fold_indices(inner_hap_fold, inner)
            if inner_train_rel.size == 0 or inner_val_rel.size == 0:
                continue
            inner_train_i = train_i[inner_train_rel]
            inner_val_i = train_i[inner_val_rel]
            train = mat[inner_train_i]
            query = mat[inner_val_i]
            maj = human_m2.majority_row(train)
            freqs = human_m2.allele_frequency(train)
            for block in range(n_blocks):
                mask = blocks == block
                if not np.any(mask):
                    continue
                dist = pairwise_dist(train, query, mask)
                for tau in TAU_GRID:
                    acc_by_tau[float(tau)].extend(_score_attention(train, query, mask, dist, tau, maj, freqs))
        print(json.dumps({"event": "tau_outer", "outer": outer, "train": int(train_i.size), "n_inner": n_inner}), flush=True)
    grid = []
    best_tau = float(TAU_GRID[0])
    best_mean = -1.0
    for tau in TAU_GRID:
        accs = acc_by_tau[float(tau)]
        mean = float(np.mean(accs)) if accs else None
        grid.append({"tau": tau, "accuracy_mean": mean, "n": len(accs)})
        print(json.dumps({"event": "tau", "tau": tau, "accuracy_mean": mean, "n": len(accs)}), flush=True)
        if mean is not None and mean > best_mean:
            best_mean = mean
            best_tau = float(tau)
    return {
        "grid": grid,
        "chosen": best_tau,
        "accuracy_mean": None if best_mean < 0 else best_mean,
        "n_inner_folds": INNER_FOLDS,
        "selection": "nested inner-individual CV on outer-train haplotypes; C4 only; evaluation folds unused",
        "tau_grid_note": TAU_GRID_NOTE,
    }


def run_window(mat: np.ndarray, hap_fold: np.ndarray, blocks: np.ndarray, cfg: dict, tau: float) -> dict[str, list]:
    n_folds = int(cfg["n_folds"])
    bucket: dict[str, list] = defaultdict(list)
    for fold in range(n_folds):
        train_i, test_i = human_m2.fold_indices(hap_fold, fold)
        train = mat[train_i]
        query = mat[test_i]
        maj = human_m2.majority_row(train)
        freqs = human_m2.allele_frequency(train)
        for block in range(int(cfg["n_site_blocks"])):
            mask = blocks == block
            if not np.any(mask):
                continue
            nn = human_m2.fill_with_majority(human_m2.nearest_batch(train, query, mask), maj)
            att = human_m2.fill_with_majority(attention_batch(train, query, mask, tau), maj)
            maj_rows = np.repeat(maj[None, :], query.shape[0], axis=0)
            preds = {"majority": maj_rows, "nn": nn, "attention": att}
            for row_i, truth in enumerate(query):
                for name, hat in preds.items():
                    scored = human_m2.score_sites(truth, hat[row_i], freqs, mask)
                    if scored.get("accuracy") is not None:
                        bucket[name].append(scored)
        print(json.dumps({"event": "fold", "fold": fold, "test": int(test_i.size)}), flush=True)
    return bucket


def compact_paired(row: dict) -> dict:
    ci = row.get("ci")
    return {"mean": row.get("mean"), "ci": ci}


def main() -> None:
    cfg = human_m2.load_config()
    seed = int(cfg["seed"])
    rng = np.random.default_rng(seed)
    windows = [item["id"] if isinstance(item, dict) else str(item) for item in cfg["windows"]]
    select_id = str(cfg.get("rho_select_window") or windows[0])
    tau_sweep = {"window": select_id, "grid": [], "chosen": TAU_GRID[0], "tau_grid_note": TAU_GRID_NOTE}
    pooled: dict[str, list] = defaultdict(list)
    per_window = {}
    for region_id in windows:
        doc = human_m2.load_window(region_id)
        mat = human_m2.encode_calls(doc["calls"])
        haplotypes = doc["haplotypes"]
        individuals = human_m2.unique_individuals(haplotypes)
        folds = human_m2.individual_folds(individuals, int(cfg["n_folds"]), seed)
        hap_fold = human_m2.hap_folds(haplotypes, folds)
        blocks = human_m2.site_blocks(mat.shape[1], int(cfg["n_site_blocks"]))
        if region_id == select_id:
            tau_sweep = choose_tau(mat, hap_fold, haplotypes, blocks, cfg, seed)
            tau_sweep["window"] = select_id
        tau = float(tau_sweep["chosen"])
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
        bucket = run_window(mat, hap_fold, blocks, cfg, tau)
        per_window[region_id] = {name: human_m2.summarize_method(rows, rng) for name, rows in bucket.items()}
        for name, rows in bucket.items():
            pooled[name].extend(rows)
    site_block = {name: human_m2.summarize_method(rows, rng) for name, rows in pooled.items()}
    paired_vs_nn = human_m2.paired_against_majority(
        {"majority": pooled.get("nn") or [], "attention": pooled.get("attention") or []},
        rng,
    ).get("attention") or {"mean": None, "ci": None, "n": 0, "excludes_zero": False}
    paired_vs_majority = human_m2.paired_against_majority(
        {"majority": pooled.get("majority") or [], "attention": pooled.get("attention") or []},
        rng,
    ).get("attention") or {"mean": None, "ci": None, "n": 0, "excludes_zero": False}
    nn_mean = (site_block.get("nn") or {}).get("mean")
    att_mean = (site_block.get("attention") or {}).get("mean")
    maj_mean = (site_block.get("majority") or {}).get("mean")
    nn_ci = paired_vs_nn.get("ci")
    ci_pos_vs_nn = bool(nn_ci and nn_ci[0] > 0)
    beats = (
        att_mean is not None
        and nn_mean is not None
        and maj_mean is not None
        and att_mean > nn_mean
        and att_mean > maj_mean
        and ci_pos_vs_nn
    )
    payload = {
        "generated_by": "pipeline/human_m2_attention.py",
        "split": "leave-individual-out plus consecutive site blocks",
        "tau": tau_sweep,
        "tau_grid_note": TAU_GRID_NOTE,
        "site_block": site_block,
        "per_window": per_window,
        "paired": {
            "attention_minus_nn": paired_vs_nn,
            "attention_minus_majority": paired_vs_majority,
        },
        "beats_nn_and_majority": beats,
        "deployed_on_figure": "attention" if beats else "nn",
        "note": (
            "Attention is a softmax over other haplotypes by visible-site Hamming fraction distance. "
            "Tau is chosen by nested inner-individual CV on C4 train folds only. "
            "It replaces NN only if it beats both NN and majority and the paired CI vs NN is positive. "
            "GRU is not retrained."
        ),
    }
    if beats:
        feasibility = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
        feasibility["human_m2_attention"] = {
            "tau": tau_sweep["chosen"],
            "accuracy": att_mean,
            "nn": nn_mean,
            "majority": maj_mean,
        }
        feasibility["generated_by_human_m2_attention"] = "pipeline/human_m2_attention.py"
        notes = [item for item in (feasibility.get("notes") or []) if "haplotype attention" not in item]
        notes.insert(
            0,
            f"Haplotype attention AUROC/accuracy {att_mean} beat NN {nn_mean} and majority {maj_mean}; deployed attention.",
        )
        feasibility["notes"] = notes
        (ROOT / "results" / "ml_feasibility.json").write_text(json.dumps(feasibility, indent=2) + "\n", encoding="utf-8")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    compact = {
        "generated_by": payload["generated_by"],
        "split": payload["split"],
        "tau": tau_sweep["chosen"],
        "attention": att_mean,
        "nn": nn_mean,
        "majority": maj_mean,
        "beats_nn_and_majority": beats,
        "deployed_on_figure": payload["deployed_on_figure"],
        "paired_vs_nn": compact_paired(paired_vs_nn),
        "tau_grid_note": TAU_GRID_NOTE,
        "note": payload["note"],
    }
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    human_m2.apply_attention_and_write()
    print(
        json.dumps(
            {
                "beats": beats,
                "attention": att_mean,
                "nn": nn_mean,
                "majority": maj_mean,
                "tau": tau_sweep["chosen"],
                "paired_vs_nn": compact_paired(paired_vs_nn),
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
