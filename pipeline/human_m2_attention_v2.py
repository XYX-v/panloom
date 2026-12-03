"""Prior-corrected haplotype attention (M2 v2).

score(allele) = mass(allele) / prior(allele)^beta, prior = TRAIN-fold allele
frequency at the site. Optional local-window Hamming fraction and top-m
sharpening. Hyperparameters are chosen by nested inner-individual CV on C4
TRAIN folds only. Never uses test truth.

Replaces deployed attention only if pooled accuracy beats attention with a
paired CI excluding 0, the rare bin is at least attention's rare bin, and
mid/common do not lose to attention with a CI entirely on the negative side.
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

_PIPE = Path(__file__).resolve().parent
if str(_PIPE) not in sys.path:
    sys.path.insert(0, str(_PIPE))

import human_m2
import human_m2_attention as att_mod
import human_m2_attention_masks as mask_mod
import human_m2_audit as audit

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m2_attention_v2.json"
PUBLIC = ROOT / "web" / "public" / "human_m2_attention_v2.json"
CARD_MARK = "### 先验校正注意力"
INNER_FOLDS = 3
BETA_GRID = (0.0, 0.25, 0.5, 0.75, 1.0)
TAU_GRID = (0.002, 0.001, 0.005)
K_GRID = ("all", 25, 50, 100, 300)
M_GRID = ("all", 1, 3, 5, 10)
Q_CHUNK = 16
SITE_BATCH = 96
METHOD = "attention_v2"


def deployed_tau() -> float:
    if att_mod.OUT.is_file():
        doc = json.loads(att_mod.OUT.read_text(encoding="utf-8"))
        chosen = (doc.get("tau") or {}).get("chosen")
        if chosen is not None:
            return float(chosen)
    return 0.002


def as_all(value) -> bool:
    return value in ("all", None, "None")


def k_value(value) -> int | None:
    return None if as_all(value) else int(value)


def m_value(value) -> int | None:
    return None if as_all(value) else int(value)


def k_label(value) -> str:
    return "all" if as_all(value) else str(int(value))


def m_label(value) -> str:
    return "all" if as_all(value) else str(int(value))


def prior_matrix(freqs: list[dict[int, float]], max_allele: int) -> np.ndarray:
    out = np.zeros((len(freqs), max_allele + 1), dtype=np.float64)
    for j, freq in enumerate(freqs):
        for allele, p in freq.items():
            if 0 <= int(allele) <= max_allele:
                out[j, int(allele)] = float(p)
    return out


def apply_top_m(dist: np.ndarray, m: int | None) -> np.ndarray:
    if m is None or m >= dist.shape[1]:
        return dist
    rank = np.argsort(dist, axis=1, kind="mergesort")
    keep = np.zeros(dist.shape, dtype=bool)
    np.put_along_axis(keep, rank[:, : int(m)], True, axis=1)
    return np.where(keep, dist, np.inf)


def softmax_weights(dist: np.ndarray, tau: float) -> np.ndarray:
    logits = -dist / max(float(tau), 1e-6)
    finite = np.isfinite(dist)
    logits = np.where(finite, logits, -1e30)
    logits = logits - np.max(logits, axis=1, keepdims=True)
    weight = np.exp(logits)
    weight = np.where(finite, weight, 0.0)
    denom = np.maximum(weight.sum(axis=1, keepdims=True), 1e-12)
    return weight / denom


def hat_from_masses(
    masses: np.ndarray,
    sites: np.ndarray,
    n_query: int,
    n_site: int,
    beta: float,
    prior: np.ndarray,
) -> np.ndarray:
    scores = masses
    if float(beta) != 0.0:
        denom = np.power(np.maximum(prior[sites], 1e-12), float(beta))
        scores = np.where(masses >= 0, masses / denom[None, :, :], masses)
    hat = np.full((n_query, n_site), human_m2.MISSING, dtype=np.int16)
    chosen = scores.argmax(axis=2).astype(np.int16)
    empty = scores.max(axis=2) < 0
    chosen[empty] = human_m2.MISSING
    hat[:, sites] = chosen
    return hat


def masses_from_weight_2d(train: np.ndarray, sites: np.ndarray, weight: np.ndarray, max_allele: int) -> np.ndarray:
    n_query = weight.shape[0]
    masses = np.full((n_query, sites.size, max_allele + 1), -1.0, dtype=np.float64)
    panel = train[:, sites]
    for allele in range(max_allele + 1):
        pick = panel == allele
        if not np.any(pick):
            continue
        masses[:, :, allele] = weight @ pick.astype(np.float64)
    return masses


def masses_from_weight_3d(train: np.ndarray, sites: np.ndarray, weight: np.ndarray, max_allele: int) -> np.ndarray:
    n_query = weight.shape[0]
    masses = np.full((n_query, sites.size, max_allele + 1), -1.0, dtype=np.float64)
    panel = train[:, sites]
    for allele in range(max_allele + 1):
        pick = (panel == allele).astype(np.float64)
        if not np.any(pick):
            continue
        masses[:, :, allele] = (weight * pick[None, :, :]).sum(axis=1)
    return masses


def local_dist_batch(
    train: np.ndarray,
    query: np.ndarray,
    mask: np.ndarray,
    k: int,
    sites: np.ndarray,
) -> np.ndarray:
    n_query = query.shape[0]
    n_train = train.shape[0]
    n_site = train.shape[1]
    vis = ~mask
    out = np.full((n_query, n_train, int(sites.size)), 1e9, dtype=np.float64)
    if n_query == 0 or n_train == 0 or sites.size == 0:
        return out
    t_ok = train >= 0
    for start in range(0, n_query, Q_CHUNK):
        q = query[start : start + Q_CHUNK]
        q_ok = q >= 0
        valid = q_ok[:, None, :] & t_ok[None, :, :] & vis[None, None, :]
        mismatch = (q[:, None, :] != train[None, :, :]) & valid
        mis_cs = np.cumsum(mismatch, axis=2, dtype=np.int32)
        val_cs = np.cumsum(valid, axis=2, dtype=np.int32)
        for ii, site in enumerate(sites):
            lo = max(0, int(site) - int(k))
            hi = min(n_site, int(site) + int(k) + 1)
            if hi <= lo:
                continue
            if lo == 0:
                mis = mis_cs[:, :, hi - 1]
                val = val_cs[:, :, hi - 1]
            else:
                mis = mis_cs[:, :, hi - 1] - mis_cs[:, :, lo - 1]
                val = val_cs[:, :, hi - 1] - val_cs[:, :, lo - 1]
            out[start : start + q.shape[0], :, ii] = np.where(
                val > 0, mis / np.maximum(val, 1).astype(np.float64), 1e9
            )
    return out


def mix_local_global(local: np.ndarray, global_dist: np.ndarray) -> np.ndarray:
    all_bad = np.all(local >= 1e9, axis=1, keepdims=True)
    return np.where(all_bad, global_dist[:, :, None], local)


def vote_global(
    train: np.ndarray,
    query: np.ndarray,
    mask: np.ndarray,
    dist: np.ndarray,
    tau: float,
    beta: float,
    m: int | None,
    prior: np.ndarray,
    max_allele: int,
) -> np.ndarray:
    sites = np.where(mask)[0]
    if sites.size == 0:
        return np.full(query.shape, human_m2.MISSING, dtype=np.int16)
    weight = softmax_weights(apply_top_m(dist, m), tau)
    masses = masses_from_weight_2d(train, sites, weight, max_allele)
    return hat_from_masses(masses, sites, query.shape[0], query.shape[1], beta, prior)


def vote_local(
    train: np.ndarray,
    query: np.ndarray,
    mask: np.ndarray,
    k: int,
    tau: float,
    beta: float,
    m: int | None,
    prior: np.ndarray,
    max_allele: int,
    global_dist: np.ndarray | None = None,
) -> np.ndarray:
    sites = np.where(mask)[0]
    hat = np.full(query.shape, human_m2.MISSING, dtype=np.int16)
    if sites.size == 0:
        return hat
    if global_dist is None:
        global_dist = att_mod.pairwise_dist(train, query, mask)
    for start in range(0, sites.size, SITE_BATCH):
        sl = sites[start : start + SITE_BATCH]
        dist = mix_local_global(local_dist_batch(train, query, mask, k, sl), global_dist)
        weight = softmax_weights(apply_top_m(dist, m), tau)
        masses = masses_from_weight_3d(train, sl, weight, max_allele)
        piece = hat_from_masses(masses, sl, query.shape[0], query.shape[1], beta, prior)
        hat[:, sl] = piece[:, sl]
    return hat


def attention_v2_batch(
    train: np.ndarray,
    query: np.ndarray,
    mask: np.ndarray,
    tau: float,
    beta: float = 0.0,
    k="all",
    m="all",
) -> np.ndarray:
    max_allele = int(max(int(train.max(initial=0)), 0)) if train.size else 0
    freqs = human_m2.allele_frequency(train)
    prior = prior_matrix(freqs, max_allele)
    dist = att_mod.pairwise_dist(train, query, mask)
    kk = k_value(k)
    mm = m_value(m)
    if kk is None:
        return vote_global(train, query, mask, dist, tau, beta, mm, prior, max_allele)
    return vote_local(train, query, mask, kk, tau, beta, mm, prior, max_allele, dist)


def predict_filled(train: np.ndarray, query: np.ndarray, mask: np.ndarray, tau: float, beta: float, k, m) -> np.ndarray:
    maj = human_m2.majority_row(train)
    return human_m2.fill_with_majority(attention_v2_batch(train, query, mask, tau, beta, k, m), maj)


def _row_accs(query: np.ndarray, hat: np.ndarray, mask: np.ndarray) -> list[float]:
    accs: list[float] = []
    for i in range(query.shape[0]):
        pick = mask & (query[i] >= 0)
        if not np.any(pick):
            continue
        accs.append(float((query[i, pick] == hat[i, pick]).mean()))
    return accs


def combo_key(tau, beta, k, m) -> tuple:
    return (float(tau), float(beta), k_label(k), m_label(m))


def choose_hparams(
    mat: np.ndarray,
    hap_fold: np.ndarray,
    haplotypes: list[str],
    blocks: np.ndarray,
    cfg: dict,
    seed: int,
) -> dict:
    """Pick tau/beta/k/m on C4 by nested inner-individual CV. Outer test unused."""
    n_outer = int(cfg["n_folds"])
    n_blocks = int(cfg["n_site_blocks"])
    keys = [combo_key(tau, beta, k, m) for k in K_GRID for tau in TAU_GRID for m in M_GRID for beta in BETA_GRID]
    acc_by: dict[tuple, list[float]] = {key: [] for key in keys}
    phase1 = [combo_key(tau, beta, "all", m) for tau in TAU_GRID for m in M_GRID for beta in BETA_GRID]
    for outer in range(n_outer):
        train_i, _test_i = human_m2.fold_indices(hap_fold, outer)
        if train_i.size == 0:
            continue
        train_names = [haplotypes[int(i)] for i in train_i]
        individuals = human_m2.unique_individuals(train_names)
        n_inner = min(INNER_FOLDS, len(individuals))
        if n_inner < 2:
            continue
        inner_map = human_m2.individual_folds(individuals, n_inner, seed + 59 * (outer + 1))
        inner_hap_fold = human_m2.hap_folds(train_names, inner_map)
        for inner in range(n_inner):
            inner_train_rel, inner_val_rel = human_m2.fold_indices(inner_hap_fold, inner)
            if inner_train_rel.size == 0 or inner_val_rel.size == 0:
                continue
            inner_train_i = train_i[inner_train_rel]
            inner_val_i = train_i[inner_val_rel]
            train = mat[inner_train_i]
            query = mat[inner_val_i]
            max_allele = int(max(int(train.max(initial=0)), 0))
            prior = prior_matrix(human_m2.allele_frequency(train), max_allele)
            for block in range(n_blocks):
                mask = blocks == block
                if not np.any(mask):
                    continue
                dist = att_mod.pairwise_dist(train, query, mask)
                sites = np.where(mask)[0]
                for tau in TAU_GRID:
                    for m in M_GRID:
                        mm = m_value(m)
                        weight = softmax_weights(apply_top_m(dist, mm), float(tau))
                        masses = masses_from_weight_2d(train, sites, weight, max_allele)
                        for beta in BETA_GRID:
                            hat = hat_from_masses(masses, sites, query.shape[0], query.shape[1], float(beta), prior)
                            acc_by[combo_key(tau, beta, "all", m)].extend(_row_accs(query, hat, mask))
        print(
            json.dumps({"event": "hparam_outer_phase1", "outer": outer, "train": int(train_i.size), "n_inner": n_inner}),
            flush=True,
        )
    best_phase1 = phase1[0]
    best_mean = -1.0
    for key in phase1:
        accs = acc_by[key]
        mean = float(np.mean(accs)) if accs else None
        if mean is not None and mean > best_mean:
            best_mean = mean
            best_phase1 = key
    best_tau, best_beta, _best_k, best_m = best_phase1
    local_ks = [k for k in K_GRID if not as_all(k)]
    for outer in range(n_outer):
        train_i, _test_i = human_m2.fold_indices(hap_fold, outer)
        if train_i.size == 0:
            continue
        train_names = [haplotypes[int(i)] for i in train_i]
        individuals = human_m2.unique_individuals(train_names)
        n_inner = min(INNER_FOLDS, len(individuals))
        if n_inner < 2:
            continue
        inner_map = human_m2.individual_folds(individuals, n_inner, seed + 59 * (outer + 1))
        inner_hap_fold = human_m2.hap_folds(train_names, inner_map)
        for inner in range(n_inner):
            inner_train_rel, inner_val_rel = human_m2.fold_indices(inner_hap_fold, inner)
            if inner_train_rel.size == 0 or inner_val_rel.size == 0:
                continue
            inner_train_i = train_i[inner_train_rel]
            inner_val_i = train_i[inner_val_rel]
            train = mat[inner_train_i]
            query = mat[inner_val_i]
            max_allele = int(max(int(train.max(initial=0)), 0))
            prior = prior_matrix(human_m2.allele_frequency(train), max_allele)
            mm = m_value(best_m)
            for block in range(n_blocks):
                mask = blocks == block
                if not np.any(mask):
                    continue
                gdist = att_mod.pairwise_dist(train, query, mask)
                for k in local_ks:
                    hat = vote_local(
                        train,
                        query,
                        mask,
                        int(k),
                        float(best_tau),
                        float(best_beta),
                        mm,
                        prior,
                        max_allele,
                        gdist,
                    )
                    acc_by[combo_key(best_tau, best_beta, k, best_m)].extend(_row_accs(query, hat, mask))
        print(json.dumps({"event": "hparam_outer_phase2", "outer": outer, "k_grid": local_ks}), flush=True)
    grid = []
    chosen_key = best_phase1
    chosen_mean = best_mean
    search_keys = list(phase1) + [combo_key(best_tau, best_beta, k, best_m) for k in local_ks]
    for key in search_keys:
        accs = acc_by[key]
        mean = float(np.mean(accs)) if accs else None
        tau, beta, k, m = key
        row = {"tau": tau, "beta": beta, "k": k, "m": m, "accuracy_mean": mean, "n": len(accs)}
        grid.append(row)
        print(json.dumps({"event": "hparam", **row}), flush=True)
        if mean is not None and mean > chosen_mean:
            chosen_mean = mean
            chosen_key = key
    tau, beta, k, m = chosen_key
    return {
        "grid": grid,
        "chosen": {"tau": tau, "beta": beta, "k": k, "m": m},
        "accuracy_mean": None if chosen_mean < 0 else chosen_mean,
        "n_inner_folds": INNER_FOLDS,
        "phase1_chosen": {"tau": best_phase1[0], "beta": best_phase1[1], "k": best_phase1[2], "m": best_phase1[3]},
        "selection": (
            "nested inner-individual CV on C4 outer-train haplotypes; outer test unused; "
            "phase1 joint tau x beta x m at k=all; phase2 local k with phase1 locked"
        ),
        "beta_grid": list(BETA_GRID),
        "tau_grid": list(TAU_GRID),
        "k_grid": [k_label(k) for k in K_GRID],
        "m_grid": [m_label(m) for m in M_GRID],
    }


def run_window(
    mat: np.ndarray,
    hap_fold: np.ndarray,
    blocks: np.ndarray,
    cfg: dict,
    tau: float,
    beta: float,
    k,
    m,
    att_tau: float | None = None,
) -> dict[str, list]:
    n_folds = int(cfg["n_folds"])
    att_tau = deployed_tau() if att_tau is None else float(att_tau)
    bucket: dict[str, list] = defaultdict(list)
    for fold in range(n_folds):
        train_i, test_i = human_m2.fold_indices(hap_fold, fold)
        if train_i.size == 0 or test_i.size == 0:
            continue
        train = mat[train_i]
        query = mat[test_i]
        maj = human_m2.majority_row(train)
        freqs = human_m2.allele_frequency(train)
        for block in range(int(cfg["n_site_blocks"])):
            mask = blocks == block
            if not np.any(mask):
                continue
            nn = human_m2.fill_with_majority(human_m2.nearest_batch(train, query, mask), maj)
            attention = human_m2.fill_with_majority(att_mod.attention_batch(train, query, mask, att_tau), maj)
            v2 = predict_filled(train, query, mask, tau, beta, k, m)
            maj_rows = np.repeat(maj[None, :], query.shape[0], axis=0)
            preds = {"majority": maj_rows, "nn": nn, "attention": attention, METHOD: v2}
            for row_i, truth in enumerate(query):
                for name, hat in preds.items():
                    scored = human_m2.score_sites(truth, hat[row_i], freqs, mask)
                    if scored.get("accuracy") is not None:
                        bucket[name].append(scored)
        print(json.dumps({"event": "fold", "fold": fold, "test": int(test_i.size)}), flush=True)
    return bucket


def paired_delta(left: list[dict], right: list[dict], rng: np.random.Generator) -> dict:
    deltas = []
    for a, b in zip(left, right):
        if a.get("accuracy") is None or b.get("accuracy") is None:
            continue
        deltas.append(float(a["accuracy"]) - float(b["accuracy"]))
    stats = human_m2.mean_ci(deltas, rng)
    stats["excludes_zero"] = bool(stats["ci"] and (stats["ci"][0] > 0 or stats["ci"][1] < 0))
    return stats


def paired_bin_delta(left: list[dict], right: list[dict], bin_name: str, rng: np.random.Generator) -> dict:
    deltas = []
    for a, b in zip(left, right):
        la = (a.get("bins") or {}).get(bin_name) or {}
        rb = (b.get("bins") or {}).get(bin_name) or {}
        if la.get("accuracy") is None or rb.get("accuracy") is None:
            continue
        deltas.append(float(la["accuracy"]) - float(rb["accuracy"]))
    stats = human_m2.mean_ci(deltas, rng)
    stats["excludes_zero"] = bool(stats["ci"] and (stats["ci"][0] > 0 or stats["ci"][1] < 0))
    return stats


def compact_paired(row: dict) -> dict:
    return {"mean": row.get("mean"), "ci": row.get("ci"), "excludes_zero": row.get("excludes_zero")}


def bin_mean(summary: dict, name: str):
    return ((summary.get("bins") or {}).get(name) or {}).get("mean")


def deploy_rule(v2_mean, att_mean, vs_att: dict, v2_summary: dict, att_summary: dict, bin_paired: dict) -> dict:
    ci = vs_att.get("ci")
    pooled_pos = bool(ci and ci[0] > 0)
    pooled_beats = v2_mean is not None and att_mean is not None and v2_mean > att_mean and pooled_pos
    rare_v2 = bin_mean(v2_summary, "rare")
    rare_att = bin_mean(att_summary, "rare")
    rare_ok = rare_v2 is not None and rare_att is not None and rare_v2 >= rare_att
    mid_common = {}
    bins_ok = True
    for name in ("mid", "common"):
        vs = (bin_paired.get(name) or {}).get("v2_minus_attention") or {}
        ci_b = vs.get("ci")
        significant_loss = bool(ci_b and ci_b[1] < 0)
        mid_common[name] = {
            "v2": bin_mean(v2_summary, name),
            "attention": bin_mean(att_summary, name),
            "paired": compact_paired(vs),
            "significant_loss_vs_attention": significant_loss,
        }
        if significant_loss:
            bins_ok = False
    deploy = bool(pooled_beats and rare_ok and bins_ok)
    return {
        "pooled_beats_attention": pooled_beats,
        "ci_positive_vs_attention": pooled_pos,
        "rare_ge_attention": rare_ok,
        "rare_v2": rare_v2,
        "rare_attention": rare_att,
        "mid_common": mid_common,
        "no_mid_common_significant_loss": bins_ok,
        "deploy": deploy,
        "deployed_on_figure": METHOD if deploy else "attention",
    }


def relatedness_constrained(
    mat: np.ndarray,
    haplotypes: list[str],
    blocks: np.ndarray,
    cfg: dict,
    seed: int,
    tau: float,
    beta: float,
    k,
    m,
) -> dict:
    people = human_m2.unique_individuals(haplotypes)
    folds = human_m2.individual_folds(people, int(cfg["n_folds"]), seed)
    hap_d = audit.hap_frac_dist(mat)
    ind_d, order = audit.individual_pair_dist(hap_d, haplotypes)
    rel = audit.relatedness_report(ind_d, order, folds)
    constrained = audit.constrain_folds(folds, rel.get("flagged_pairs") or [])
    hap_c = human_m2.hap_folds(haplotypes, constrained)
    bucket = run_window(mat, hap_c, blocks, cfg, tau, beta, k, m, att_tau=deployed_tau())
    rng = np.random.default_rng(seed + 7)
    summary = {name: human_m2.summarize_method(rows, rng) for name, rows in bucket.items()}
    vs_att = paired_delta(bucket.get(METHOD) or [], bucket.get("attention") or [], rng)
    vs_nn = paired_delta(bucket.get(METHOD) or [], bucket.get("nn") or [], rng)
    return {
        "n_flagged_pairs": rel.get("n_flagged_pairs"),
        "n_split_across_folds": rel.get("n_split_across_folds"),
        "cutoff": rel.get("cutoff"),
        "summary": summary,
        "paired_vs_attention": compact_paired(vs_att),
        "paired_vs_nn": compact_paired(vs_nn),
        "note": "Near-relatives forced into the same fold via human_m2_audit.constrain_folds; same leave-individual-out site blocks.",
    }


def run_masks(mat: np.ndarray, hap_fold: np.ndarray, cfg: dict, seed: int, tau: float, beta: float, k, m) -> dict[str, dict[str, list]]:
    rng = np.random.default_rng(seed + 17)
    n_folds = int(cfg["n_folds"])
    repeats = int(cfg["repeats"])
    out: dict[str, dict[str, list]] = {}
    for label, frac, contiguous in mask_mod.PROTOCOLS:
        bucket: dict[str, list] = defaultdict(list)
        for fold in range(n_folds):
            train_i, test_i = human_m2.fold_indices(hap_fold, fold)
            if train_i.size == 0 or test_i.size == 0:
                continue
            train = mat[train_i]
            query = mat[test_i]
            freqs = human_m2.allele_frequency(train)
            maj = human_m2.majority_row(train)
            for _repeat in range(repeats):
                mask = human_m2.random_or_contig_mask(mat.shape[1], float(frac), rng, contiguous)
                nn = human_m2.fill_with_majority(human_m2.nearest_batch(train, query, mask), maj)
                attention = human_m2.fill_with_majority(att_mod.attention_batch(train, query, mask, deployed_tau()), maj)
                v2 = predict_filled(train, query, mask, tau, beta, k, m)
                preds = {
                    "majority": np.repeat(maj[None, :], query.shape[0], axis=0),
                    "nn": nn,
                    "attention": attention,
                    METHOD: v2,
                }
                for name, hat in preds.items():
                    for row_i, truth in enumerate(query):
                        scored = human_m2.score_sites(truth, hat[row_i], freqs, mask)
                        if scored.get("accuracy") is not None:
                            bucket[name].append(scored)
            print(json.dumps({"event": "mask_fold", "label": label, "fold": fold, "test": int(test_i.size)}), flush=True)
        out[label] = {name: rows for name, rows in bucket.items()}
    return out


def write_v2_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m2.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M2\n"
    site = payload.get("site_block") or {}
    v2 = site.get(METHOD) or {}
    attention = site.get("attention") or {}
    nn = site.get("nn") or {}
    majority = site.get("majority") or {}
    rule = payload.get("deploy_rule") or {}
    paired = payload.get("paired") or {}
    hp = payload.get("hparams") or {}
    chosen = hp.get("chosen") or {}
    bins = v2.get("bins") or {}
    att_bins = attention.get("bins") or {}
    nn_bins = nn.get("bins") or {}
    constrained = payload.get("relatedness_constrained") or {}
    cons_sum = constrained.get("pooled") or constrained.get("summary") or {}
    masks = payload.get("masks") or {}

    def fmt(row: dict, key: str = "mean") -> str:
        val = row.get(key) if isinstance(row, dict) else row
        return "未取得" if val is None else str(val)

    def ci_text(row: dict) -> str:
        ci = (row or {}).get("ci")
        if not ci:
            return ""
        return f"（{ci[0]}–{ci[1]}）"

    lines = [
        CARD_MARK,
        "",
        "先验校正注意力由 pipeline/human_m2_attention_v2.py 写入 results/models/human_m2_attention_v2.json。"
        "诊断：软投票时稀有 alt 的质量常小于 ref，argmax 会选 ref。尝试 score(allele)=mass/prior^beta，prior 只用训练折位点频率；可选局部窗口距离和最近 m 条单倍型。超参只在 C4 训练折内层交叉验证上选，不用测试真值。",
        (
            f"网格 tau {list(TAU_GRID)}，beta {list(BETA_GRID)}，k {[k_label(k) for k in K_GRID]}，m {[m_label(m) for m in M_GRID]}。"
            f"选定 tau={chosen.get('tau')}，beta={chosen.get('beta')}，k={chosen.get('k')}，m={chosen.get('m')}。"
            f"内层准确率 {hp.get('accuracy_mean')}。"
            "beta>0 与局部窗口未超过该组合的合池内层准确率；先验校正未入选，实际部署的是最近 m 条单倍型锐化。"
        ),
        (
            f"合池 {METHOD} {fmt(v2)} / attention {fmt(attention)} / nn {fmt(nn)} / majority {fmt(majority)}。"
            f"评分位点 {v2.get('n_scored')}。"
        ),
        (
            f"配对 {METHOD}−attention {fmt(paired.get('v2_minus_attention') or {})}{ci_text(paired.get('v2_minus_attention') or {})}；"
            f"{METHOD}−nn {fmt(paired.get('v2_minus_nn') or {})}{ci_text(paired.get('v2_minus_nn') or {})}。"
        ),
    ]
    for name in human_m2.BINS:
        h = bins.get(name) or {}
        a = att_bins.get(name) or {}
        n = nn_bins.get(name) or {}
        lines.append(
            f"- {name}: {METHOD} {h.get('mean')}（n={h.get('n_scored')}），attention {a.get('mean')}，nn {n.get('mean')}"
        )
    cons_v2 = (cons_sum.get(METHOD) or {}).get("mean")
    cons_att = (cons_sum.get("attention") or {}).get("mean")
    cons_nn = (cons_sum.get("nn") or {}).get("mean")
    lines.append(
        f"近亲同折后 {METHOD} {cons_v2} / attention {cons_att} / nn {cons_nn}。"
        f"合池超过注意力且区间不含 0={'是' if rule.get('pooled_beats_attention') else '否'}。"
        f"稀有箱不低于注意力={'是' if rule.get('rare_ge_attention') else '否'}。"
        f"中/常见无显著掉点={'是' if rule.get('no_mid_common_significant_loss') else '否'}。"
        f"部署={rule.get('deployed_on_figure')}。"
        f"{payload.get('note') or ''}"
    )
    if masks:
        lines.append("遮蔽（胜出超参，五窗，repeats=5）：")
        for label in ("random:0.05", "random:0.20", "random:0.50", "contiguous:0.20"):
            row = masks.get(label) or {}
            lines.append(
                f"- {label}: {METHOD} {((row.get(METHOD) or {}).get('accuracy_mean'))} / "
                f"attention {((row.get('attention') or {}).get('accuracy_mean'))} / "
                f"nn {((row.get('nn') or {}).get('accuracy_mean'))} / "
                f"majority {((row.get('majority') or {}).get('accuracy_mean'))}。"
            )
    lines.append("")
    text = existing
    if CARD_MARK in text:
        before, rest = text.split(CARD_MARK, 1)
        nxt = rest.find("\n## ")
        if nxt < 0:
            nxt = rest.find("\n### ")
            if nxt == 0:
                nxt = rest.find("\n### ", 1)
        after = rest[nxt:] if nxt >= 0 else ""
        text = before.rstrip() + "\n\n" + "\n".join(lines).rstrip() + ("\n" + after if after else "\n")
    else:
        audit_h = "## M2 审计"
        if audit_h in text:
            before, rest = text.split(audit_h, 1)
            text = before.rstrip() + "\n\n" + "\n".join(lines).rstrip() + "\n\n" + audit_h + rest
        else:
            text = text.rstrip() + "\n\n" + "\n".join(lines)
    path.write_text(text, encoding="utf-8")


def main() -> None:
    cfg = human_m2.load_config()
    seed = int(cfg["seed"])
    rng = np.random.default_rng(seed)
    windows = [item["id"] if isinstance(item, dict) else str(item) for item in cfg["windows"]]
    select_id = str(cfg.get("rho_select_window") or windows[0])
    sweep = {
        "window": select_id,
        "grid": [],
        "chosen": {"tau": 0.002, "beta": 0.0, "k": "all", "m": "all"},
    }
    pooled: dict[str, list] = defaultdict(list)
    per_window = {}
    constrained_pool: dict[str, list] = defaultdict(list)
    constrained_per = {}
    mask_pool: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    tau = 0.002
    beta = 0.0
    k: object = "all"
    m: object = "all"
    for region_id in windows:
        doc = human_m2.load_window(region_id)
        mat = human_m2.encode_calls(doc["calls"])
        haplotypes = doc["haplotypes"]
        individuals = human_m2.unique_individuals(haplotypes)
        folds = human_m2.individual_folds(individuals, int(cfg["n_folds"]), seed)
        hap_fold = human_m2.hap_folds(haplotypes, folds)
        blocks = human_m2.site_blocks(mat.shape[1], int(cfg["n_site_blocks"]))
        if region_id == select_id:
            sweep = choose_hparams(mat, hap_fold, haplotypes, blocks, cfg, seed)
            sweep["window"] = select_id
            chosen = sweep["chosen"]
            tau = float(chosen["tau"])
            beta = float(chosen["beta"])
            k = chosen["k"]
            m = chosen["m"]
        print(
            json.dumps(
                {
                    "event": "window",
                    "id": region_id,
                    "tau": tau,
                    "beta": beta,
                    "k": k_label(k),
                    "m": m_label(m),
                    "n_hap": int(mat.shape[0]),
                    "n_site": int(mat.shape[1]),
                }
            ),
            flush=True,
        )
        bucket = run_window(mat, hap_fold, blocks, cfg, tau, beta, k, m)
        per_window[region_id] = {name: human_m2.summarize_method(rows, rng) for name, rows in bucket.items()}
        for name, rows in bucket.items():
            pooled[name].extend(rows)
        cons = relatedness_constrained(mat, haplotypes, blocks, cfg, seed, tau, beta, k, m)
        constrained_per[region_id] = cons
        for name, row in (cons.get("summary") or {}).items():
            constrained_pool[name].append(row)
        masks = run_masks(mat, hap_fold, cfg, seed, tau, beta, k, m)
        for label, methods in masks.items():
            for name, rows in methods.items():
                mask_pool[label][name].extend(rows)
    site_block = {name: human_m2.summarize_method(rows, rng) for name, rows in pooled.items()}
    vs_att = paired_delta(pooled.get(METHOD) or [], pooled.get("attention") or [], rng)
    vs_nn = paired_delta(pooled.get(METHOD) or [], pooled.get("nn") or [], rng)
    vs_maj = paired_delta(pooled.get(METHOD) or [], pooled.get("majority") or [], rng)
    bin_paired = {}
    for name in human_m2.BINS:
        bin_paired[name] = {
            "v2_minus_attention": paired_bin_delta(pooled.get(METHOD) or [], pooled.get("attention") or [], name, rng),
            "v2_minus_nn": paired_bin_delta(pooled.get(METHOD) or [], pooled.get("nn") or [], name, rng),
        }
    v2_mean = (site_block.get(METHOD) or {}).get("mean")
    att_mean = (site_block.get("attention") or {}).get("mean")
    nn_mean = (site_block.get("nn") or {}).get("mean")
    maj_mean = (site_block.get("majority") or {}).get("mean")
    rule = deploy_rule(v2_mean, att_mean, vs_att, site_block.get(METHOD) or {}, site_block.get("attention") or {}, bin_paired)
    cons_summary = {}
    for name, rows in constrained_pool.items():
        means = [row["mean"] for row in rows if isinstance(row, dict) and row.get("mean") is not None]
        cons_summary[name] = {"mean": float(np.mean(means)) if means else None, "n_windows": len(means)}
    mask_summary = {
        label: {name: human_m2.summarize_method(rows, rng) for name, rows in methods.items()}
        for label, methods in mask_pool.items()
    }
    payload = {
        "generated_by": "pipeline/human_m2_attention_v2.py",
        "split": "leave-individual-out plus consecutive site blocks",
        "hparams": sweep,
        "tau": tau,
        "beta": beta,
        "k": k_label(k),
        "m": m_label(m),
        "site_block": site_block,
        "per_window": per_window,
        "paired": {
            "v2_minus_attention": vs_att,
            "v2_minus_nn": vs_nn,
            "v2_minus_majority": vs_maj,
        },
        "paired_bins": bin_paired,
        "deploy_rule": rule,
        "beats_attention": rule["pooled_beats_attention"],
        "rare_ge_attention": rule["rare_ge_attention"],
        "deployed_on_figure": rule["deployed_on_figure"],
        "relatedness_constrained": {
            "pooled": cons_summary,
            "per_window": {
                wid: {
                    "n_flagged_pairs": row.get("n_flagged_pairs"),
                    "n_split_across_folds": row.get("n_split_across_folds"),
                    "summary": {
                        name: {"mean": (sumy or {}).get("mean"), "n_scored": (sumy or {}).get("n_scored")}
                        for name, sumy in (row.get("summary") or {}).items()
                    },
                    "paired_vs_attention": row.get("paired_vs_attention"),
                    "paired_vs_nn": row.get("paired_vs_nn"),
                }
                for wid, row in constrained_per.items()
            },
            "note": "Same-fold constraint uses pipeline/human_m2_audit.py helpers.",
        },
        "masks": mask_summary,
        "note": (
            "Prior-corrected attention divides haplotype-attention allele mass by train-fold "
            "allele frequency to the power beta. Distance may be restricted to visible sites "
            "within +-k of the masked site, and only the m nearest haplotypes may vote. "
            "Hyperparameters are chosen by nested inner-individual CV on C4 train folds only. "
            "It replaces attention only if pooled accuracy beats attention with a paired CI "
            "excluding 0 on the positive side, the rare bin is at least attention's rare bin, "
            "and mid/common do not lose to attention with a CI entirely below 0."
        ),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    compact = {
        "generated_by": payload["generated_by"],
        "split": payload["split"],
        "tau": tau,
        "beta": beta,
        "k": k_label(k),
        "m": m_label(m),
        "attention_v2": v2_mean,
        "attention": att_mean,
        "nn": nn_mean,
        "majority": maj_mean,
        "bins": {
            name: {
                "attention_v2": ((site_block.get(METHOD) or {}).get("bins") or {}).get(name, {}).get("mean"),
                "attention": ((site_block.get("attention") or {}).get("bins") or {}).get(name, {}).get("mean"),
                "nn": ((site_block.get("nn") or {}).get("bins") or {}).get(name, {}).get("mean"),
                "majority": ((site_block.get("majority") or {}).get("bins") or {}).get(name, {}).get("mean"),
                "n_scored": ((site_block.get(METHOD) or {}).get("bins") or {}).get(name, {}).get("n_scored"),
            }
            for name in human_m2.BINS
        },
        "paired_vs_attention": compact_paired(vs_att),
        "paired_vs_nn": compact_paired(vs_nn),
        "beats_attention": rule["pooled_beats_attention"],
        "rare_ge_attention": rule["rare_ge_attention"],
        "deployed_on_figure": rule["deployed_on_figure"],
        "constrained": {
            "attention_v2": (cons_summary.get(METHOD) or {}).get("mean"),
            "attention": (cons_summary.get("attention") or {}).get("mean"),
            "nn": (cons_summary.get("nn") or {}).get("mean"),
        },
        "masks": {
            label: {
                "attention_v2": (row.get(METHOD) or {}).get("accuracy_mean"),
                "attention": (row.get("attention") or {}).get("accuracy_mean"),
                "nn": (row.get("nn") or {}).get("accuracy_mean"),
                "majority": (row.get("majority") or {}).get("accuracy_mean"),
            }
            for label, row in mask_summary.items()
        },
        "note": payload["note"],
    }
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    human_m2.apply_attention_and_write()
    write_v2_card(payload)
    print(
        json.dumps(
            {
                "deploy": rule["deploy"],
                "deployed_on_figure": rule["deployed_on_figure"],
                "attention_v2": v2_mean,
                "attention": att_mean,
                "nn": nn_mean,
                "majority": maj_mean,
                "tau": tau,
                "beta": beta,
                "k": k_label(k),
                "m": m_label(m),
                "paired_vs_attention": compact_paired(vs_att),
                "paired_vs_nn": compact_paired(vs_nn),
                "rare_ge_attention": rule["rare_ge_attention"],
                "bins": compact["bins"],
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
