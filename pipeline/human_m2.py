"""Human haplotype imputation on wave VCF allele matrices.

Split is leave-individual-out plus consecutive site-block hold-out.
Missing alleles stay unknown. The wave VCF is not an independent linear
callset and not a haplotype walk. Human m1_train is owned by the site-level SNV script.
"""

from __future__ import annotations

import json
import math
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
import yaml
from torch import nn

from wave_alleles import bubble_char

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT / "config" / "human_m2.yaml"
ATTENTION_PATH = ROOT / "results" / "models" / "human_m2_attention.json"
ATTENTION_MASKS_PATH = ROOT / "results" / "models" / "human_m2_attention_masks.json"
HYBRID_PATH = ROOT / "results" / "models" / "human_m2_hybrid.json"
ATTENTION_V2_PATH = ROOT / "results" / "models" / "human_m2_attention_v2.json"
MISSING = -1
PAD = 0
MASK_TOKEN = 1
ALLELE_SHIFT = 2
METHODS = ("majority", "nn", "li_stephens", "nn_ls", "gru")
BINS = ("rare", "mid", "common")


def load_config() -> dict:
    return yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))


def individual_of(haplotype: str) -> str:
    return haplotype.rsplit("#", 1)[0]


def encode_char(char: str) -> int:
    if char in {".", "u", "*"}:
        return MISSING
    if char.isdigit():
        return int(char)
    if "A" <= char <= "Z":
        return 10 + ord(char) - ord("A")
    return MISSING


def allele_char(value: int) -> str:
    if value < 0:
        return "."
    if value <= 9:
        return str(value)
    if value <= 35:
        return chr(ord("A") + value - 10)
    return "*"


def encode_calls(calls: list[str]) -> np.ndarray:
    n_hap = len(calls)
    n_site = len(calls[0]) if calls else 0
    mat = np.full((n_hap, n_site), MISSING, dtype=np.int16)
    for i, row in enumerate(calls):
        for j, char in enumerate(row):
            mat[i, j] = encode_char(char)
    return mat


def unique_individuals(haplotypes: list[str]) -> list[str]:
    seen: list[str] = []
    for name in haplotypes:
        person = individual_of(name)
        if person not in seen:
            seen.append(person)
    return seen


def individual_folds(individuals: list[str], n_folds: int, seed: int) -> dict[str, int]:
    rng = np.random.default_rng(seed)
    order = rng.permutation(len(individuals))
    return {individuals[idx]: int(rank % n_folds) for rank, idx in enumerate(order)}


def hap_folds(haplotypes: list[str], folds: dict[str, int]) -> np.ndarray:
    return np.array([folds[individual_of(name)] for name in haplotypes], dtype=np.int16)


def site_blocks(n_sites: int, n_blocks: int) -> np.ndarray:
    folds = np.zeros(n_sites, dtype=np.int16)
    if n_sites == 0 or n_blocks <= 0:
        return folds
    edges = np.linspace(0, n_sites, n_blocks + 1, dtype=int)
    for i in range(n_blocks):
        folds[edges[i] : edges[i + 1]] = i
    return folds


def random_or_contig_mask(n: int, frac: float, rng: np.random.Generator, contiguous: bool) -> np.ndarray:
    n_mask = max(1, int(round(frac * n)))
    n_mask = min(n_mask, n)
    mask = np.zeros(n, dtype=bool)
    if n == 0:
        return mask
    if not contiguous:
        mask[rng.choice(n, size=n_mask, replace=False)] = True
        return mask
    start = int(rng.integers(0, n - n_mask + 1))
    mask[start : start + n_mask] = True
    return mask


def majority_row(train: np.ndarray) -> np.ndarray:
    n_site = train.shape[1]
    pred = np.zeros(n_site, dtype=np.int16)
    for j in range(n_site):
        col = train[:, j]
        col = col[col >= 0]
        pred[j] = int(np.bincount(col).argmax()) if len(col) else 0
    return pred


def nearest_batch(train: np.ndarray, query: np.ndarray, mask: np.ndarray) -> np.ndarray:
    vis = np.where(~mask)[0]
    if vis.size == 0 or train.shape[0] == 0:
        return np.zeros((query.shape[0], query.shape[1]), dtype=np.int16)
    t = train[:, vis]
    q = query[:, vis]
    q_ok = q >= 0
    t_ok = t >= 0
    mismatch = q[:, None, :] != t[None, :, :]
    valid = q_ok[:, None, :] & t_ok[None, :, :]
    dist = (mismatch & valid).sum(axis=2)
    n_valid = valid.sum(axis=2)
    dist = np.where(n_valid > 0, dist, 10**9)
    best = dist.argmin(axis=1)
    return train[best]


def nearest_indices(train: np.ndarray, query: np.ndarray, mask: np.ndarray) -> np.ndarray:
    vis = np.where(~mask)[0]
    if vis.size == 0 or train.shape[0] == 0:
        return np.zeros(query.shape[0], dtype=np.int32)
    t = train[:, vis]
    q = query[:, vis]
    mismatch = q[:, None, :] != t[None, :, :]
    valid = (q >= 0)[:, None, :] & (t >= 0)[None, :, :]
    dist = (mismatch & valid).sum(axis=2)
    n_valid = valid.sum(axis=2)
    dist = np.where(n_valid > 0, dist, 10**9)
    return dist.argmin(axis=1).astype(np.int32)


def fill_with_majority(hat: np.ndarray, maj: np.ndarray) -> np.ndarray:
    if hat.size == 0:
        return hat
    return np.where(hat >= 0, hat, np.repeat(maj[None, :], hat.shape[0], axis=0))


def li_stephens_batch(train: np.ndarray, query: np.ndarray, mask: np.ndarray, rho: float) -> np.ndarray:
    k, n = train.shape
    qn = query.shape[0]
    if k == 0 or n == 0 or qn == 0:
        return np.zeros((qn, n), dtype=np.int16)
    log_stay = math.log(max(1.0 - rho, 1e-12))
    log_switch = math.log(rho / max(k - 1, 1))
    pred = np.zeros((qn, n), dtype=np.int16)
    chunk = 32
    for start in range(0, qn, chunk):
        q = query[start : start + chunk]
        cq = q.shape[0]
        dp = np.zeros((cq, k), dtype=np.float64)
        ptr = np.zeros((n, cq, k), dtype=np.int16)
        for i in range(n):
            train_col = train[:, i][None, :]
            query_col = q[:, i][:, None]
            missing_ref = train_col < 0
            mismatch = query_col != train_col
            known = (query_col >= 0) & (train_col >= 0)
            emit = np.where(missing_ref, -8.0, 0.0)
            emit = np.where((~mask[i]) & known & mismatch, -4.0, emit)
            if i == 0:
                dp = emit.copy()
                ptr[i] = np.arange(k, dtype=np.int16)[None, :]
                continue
            stay = dp + log_stay
            best = dp.argmax(axis=1)
            switch = dp[np.arange(cq), best][:, None] + log_switch
            choose_stay = stay >= switch
            dp = emit + np.where(choose_stay, stay, switch)
            ptr[i] = np.where(choose_stay, np.arange(k, dtype=np.int16)[None, :], best[:, None].astype(np.int16))
        path = np.zeros((cq, n), dtype=np.int16)
        path[:, -1] = dp.argmax(axis=1).astype(np.int16)
        for i in range(n - 2, -1, -1):
            path[:, i] = ptr[i + 1][np.arange(cq), path[:, i + 1]]
        pred[start : start + cq] = train[path, np.arange(n)[None, :]]
    return pred


class AlleleGRU(nn.Module):
    def __init__(self, vocab: int, embedding: int, hidden: int):
        super().__init__()
        self.emb = nn.Embedding(vocab, embedding, padding_idx=PAD)
        self.maj = nn.Embedding(vocab, embedding, padding_idx=PAD)
        self.gru = nn.GRU(embedding * 2, hidden, batch_first=True, bidirectional=True)
        self.out = nn.Linear(hidden * 2, vocab)

    def forward(self, tokens: torch.Tensor, majority: torch.Tensor) -> torch.Tensor:
        hidden = torch.cat([self.emb(tokens), self.maj(majority)], dim=-1)
        packed, _ = self.gru(hidden)
        return self.out(packed)


def vocab_size(mat: np.ndarray) -> int:
    observed = int(mat[mat >= 0].max()) + 1 if np.any(mat >= 0) else 1
    return observed + ALLELE_SHIFT


def encode_tokens(mat: np.ndarray, mask: np.ndarray) -> np.ndarray:
    tokens = np.where(mat >= 0, mat + ALLELE_SHIFT, PAD).astype(np.int64)
    tokens[mask] = MASK_TOKEN
    return tokens


def encode_majority(maj: np.ndarray, n_row: int) -> np.ndarray:
    row = np.where(maj >= 0, maj + ALLELE_SHIFT, PAD).astype(np.int64)
    return np.repeat(row[None, :], n_row, axis=0)


def mask_observed(row: np.ndarray, frac: float, rng: np.random.Generator) -> np.ndarray:
    observed = np.where(row >= 0)[0]
    mask = np.zeros(row.shape[0], dtype=bool)
    if observed.size == 0:
        return mask
    n_mask = max(1, int(round(frac * observed.size)))
    n_mask = min(n_mask, observed.size)
    mask[rng.choice(observed, size=n_mask, replace=False)] = True
    return mask


def set_torch_seed(seed: int) -> None:
    torch.manual_seed(seed)
    np.random.seed(seed)


def train_gru(train: np.ndarray, maj: np.ndarray, vocab: int, cfg: dict, seed: int) -> AlleleGRU:
    gru_cfg = cfg["gru"]
    model = AlleleGRU(vocab, int(gru_cfg["embedding"]), int(gru_cfg["hidden"]))
    opt = torch.optim.Adam(model.parameters(), lr=float(gru_cfg["lr"]))
    loss_fn = nn.CrossEntropyLoss(ignore_index=-100)
    rng = np.random.default_rng(seed)
    set_torch_seed(seed)
    batch = int(gru_cfg["batch"])
    epochs = int(gru_cfg["epochs"])
    n = train.shape[0]
    model.train()
    for epoch in range(epochs):
        if epoch == 0 or epoch + 1 == epochs or (epoch + 1) % 8 == 0:
            print(json.dumps({"event": "gru_epoch", "epoch": epoch + 1, "epochs": epochs, "n": n}), flush=True)
        order = rng.permutation(n)
        for start in range(0, n, batch):
            idx = order[start : start + batch]
            rows = train[idx]
            masks = np.stack([mask_observed(rows[i], 0.20, rng) for i in range(len(idx))])
            tokens = encode_tokens(rows, masks)
            maj_b = encode_majority(maj, len(idx))
            target = np.full(rows.shape, -100, dtype=np.int64)
            pick = (rows >= 0) & masks
            target[pick] = rows[pick] + ALLELE_SHIFT
            if not np.any(target != -100):
                continue
            logits = model(torch.from_numpy(tokens), torch.from_numpy(maj_b))
            loss = loss_fn(logits.reshape(-1, vocab), torch.from_numpy(target).reshape(-1))
            opt.zero_grad()
            loss.backward()
            opt.step()
    model.eval()
    return model


def predict_gru(model: AlleleGRU, query: np.ndarray, maj: np.ndarray, mask: np.ndarray) -> np.ndarray:
    if query.shape[0] == 0:
        return np.zeros((0, query.shape[1]), dtype=np.int16)
    mask_b = np.repeat(mask[None, :], query.shape[0], axis=0)
    tokens = encode_tokens(query, mask_b)
    maj_b = encode_majority(maj, query.shape[0])
    with torch.no_grad():
        logits = model(torch.from_numpy(tokens), torch.from_numpy(maj_b))
        pred = logits.argmax(dim=-1).numpy() - ALLELE_SHIFT
    return pred.astype(np.int16)


def allele_frequency(train: np.ndarray) -> list[dict[int, float]]:
    rows = []
    for j in range(train.shape[1]):
        col = train[:, j]
        col = col[col >= 0]
        if col.size == 0:
            rows.append({})
            continue
        counts = np.bincount(col)
        rows.append({int(i): float(counts[i] / col.size) for i in range(len(counts)) if counts[i]})
    return rows


def bin_name(freq: float) -> str:
    if freq < 0.05:
        return "rare"
    if freq < 0.20:
        return "mid"
    return "common"


def site_maf(freq: dict[int, float]) -> float:
    if not freq:
        return 0.0
    return 1.0 - max(freq.values())


def rare_variant_sites(freqs: list[dict[int, float]], maf_cut: float) -> np.ndarray:
    """True where 0 < MAF < maf_cut. Fixed sites and common polymorphisms are false."""
    flags = np.zeros(len(freqs), dtype=bool)
    for j, freq in enumerate(freqs):
        maf = site_maf(freq)
        flags[j] = 0.0 < maf < maf_cut
    return flags


def blend_nn_ls(nn: np.ndarray, ls: np.ndarray, freqs: list[dict[int, float]], maf_cut: float) -> np.ndarray:
    out = nn.copy()
    rare = rare_variant_sites(freqs, maf_cut)
    if np.any(rare):
        out[:, rare] = ls[:, rare]
    return out


def pairwise_dist(train: np.ndarray, query: np.ndarray, mask: np.ndarray) -> np.ndarray:
    vis = np.where(~mask)[0]
    if vis.size == 0 or train.shape[0] == 0:
        return np.full((query.shape[0], max(train.shape[0], 1)), 10**9, dtype=np.int32)
    t = train[:, vis]
    q = query[:, vis]
    mismatch = q[:, None, :] != t[None, :, :]
    valid = (q >= 0)[:, None, :] & (t >= 0)[None, :, :]
    dist = (mismatch & valid).sum(axis=2)
    n_valid = valid.sum(axis=2)
    return np.where(n_valid > 0, dist, 10**9)


def nearest_k_individuals(dist: np.ndarray, train_ind: np.ndarray, k: int) -> list[list[str]]:
    picked: list[list[str]] = []
    for row in range(dist.shape[0]):
        names: list[str] = []
        seen: set[str] = set()
        for idx in np.argsort(dist[row], kind="mergesort"):
            person = str(train_ind[int(idx)])
            if person in seen:
                continue
            seen.add(person)
            names.append(person)
            if len(names) >= k:
                break
        picked.append(names)
    return picked


def score_sites(truth: np.ndarray, hat: np.ndarray, freqs: list[dict[int, float]], mask: np.ndarray) -> dict:
    pick = mask & (truth >= 0)
    if not np.any(pick):
        return {"n": 0, "correct": 0, "accuracy": None, "bins": {name: {"n": 0, "correct": 0, "accuracy": None} for name in BINS}}
    y = truth[pick]
    p = hat[pick]
    idx = np.where(pick)[0]
    bins = {name: {"n": 0, "correct": 0} for name in BINS}
    correct = int((y == p).sum())
    for site, true, pred in zip(idx, y, p):
        freq = freqs[int(site)].get(int(true), 0.0)
        name = bin_name(freq)
        bins[name]["n"] += 1
        bins[name]["correct"] += int(true == pred)
    out = {"n": int(pick.sum()), "correct": correct, "accuracy": correct / int(pick.sum()), "bins": {}}
    for name, row in bins.items():
        acc = (row["correct"] / row["n"]) if row["n"] else None
        out["bins"][name] = {"n": row["n"], "correct": row["correct"], "accuracy": acc}
    return out


def mean_ci(values: list[float], rng: np.random.Generator, n_boot: int = 200) -> dict:
    arr = np.array(values, dtype=float)
    if arr.size == 0:
        return {"mean": None, "std": None, "ci": None, "n": 0}
    mean = float(arr.mean())
    std = float(arr.std(ddof=1)) if arr.size > 1 else 0.0
    if arr.size == 1:
        return {"mean": mean, "std": std, "ci": [mean, mean], "n": 1}
    boots = [float(rng.choice(arr, size=arr.size, replace=True).mean()) for _ in range(n_boot)]
    lo, hi = np.percentile(boots, [2.5, 97.5])
    return {"mean": mean, "std": std, "ci": [float(lo), float(hi)], "n": int(arr.size)}


def summarize_method(rows: list[dict], rng: np.random.Generator) -> dict:
    acc = [row["accuracy"] for row in rows if row.get("accuracy") is not None]
    payload = mean_ci(acc, rng)
    payload["accuracy_mean"] = payload["mean"]
    payload["accuracy_std"] = payload["std"]
    payload["repeats"] = payload["n"]
    payload["n_scored"] = int(sum(row.get("n", 0) for row in rows))
    payload["bins"] = {}
    for name in BINS:
        bin_acc = [row["bins"][name]["accuracy"] for row in rows if row.get("bins", {}).get(name, {}).get("accuracy") is not None]
        payload["bins"][name] = mean_ci(bin_acc, rng)
        payload["bins"][name]["n_scored"] = int(sum(row.get("bins", {}).get(name, {}).get("n", 0) for row in rows))
    return payload


def predict_methods(train: np.ndarray, query: np.ndarray, mask: np.ndarray, rho: float, gru_model: AlleleGRU | None, maf_cut: float = 0.05) -> dict[str, np.ndarray]:
    maj = majority_row(train)
    freqs = allele_frequency(train)
    nn = fill_with_majority(nearest_batch(train, query, mask), maj)
    ls = fill_with_majority(li_stephens_batch(train, query, mask, rho), maj)
    out = {
        "majority": np.repeat(maj[None, :], query.shape[0], axis=0),
        "nn": nn,
        "li_stephens": ls,
        "nn_ls": blend_nn_ls(nn, ls, freqs, maf_cut),
    }
    if gru_model is not None:
        out["gru"] = fill_with_majority(predict_gru(gru_model, query, maj, mask), maj)
    return out


def fold_indices(hap_fold: np.ndarray, fold: int) -> tuple[np.ndarray, np.ndarray]:
    test = np.where(hap_fold == fold)[0]
    train = np.where(hap_fold != fold)[0]
    return train, test


def choose_rho(mat: np.ndarray, hap_fold: np.ndarray, blocks: np.ndarray, cfg: dict, grid: list) -> dict:
    """Pick Li–Stephens rho on one window's site-block split. No GRU."""
    n_folds = int(cfg["n_folds"])
    rows = []
    best_rho = float(cfg["rho"])
    best_mean = -1.0
    for rho in grid:
        accs: list[float] = []
        value = float(rho)
        for fold in range(n_folds):
            train_i, test_i = fold_indices(hap_fold, fold)
            train = mat[train_i]
            query = mat[test_i]
            maj = majority_row(train)
            freqs = allele_frequency(train)
            for block in range(int(cfg["n_site_blocks"])):
                mask = blocks == block
                if not np.any(mask):
                    continue
                hat = fill_with_majority(li_stephens_batch(train, query, mask, value), maj)
                for row_i, truth in enumerate(query):
                    acc = score_sites(truth, hat[row_i], freqs, mask)["accuracy"]
                    if acc is not None:
                        accs.append(float(acc))
        mean = float(np.mean(accs)) if accs else None
        rows.append({"rho": value, "accuracy_mean": mean, "n": len(accs)})
        print(json.dumps({"event": "rho", "rho": value, "accuracy_mean": mean, "n": len(accs)}), flush=True)
        if mean is not None and mean > best_mean:
            best_mean = mean
            best_rho = value
    return {"grid": rows, "chosen": best_rho, "accuracy_mean": None if best_mean < 0 else best_mean}


def run_site_block(mat: np.ndarray, hap_fold: np.ndarray, blocks: np.ndarray, cfg: dict, seed: int, with_gru: bool) -> tuple[dict[str, list], dict[str, np.ndarray], list[AlleleGRU | None]]:
    n_folds = int(cfg["n_folds"])
    rho = float(cfg["rho"])
    bucket: dict[str, list] = defaultdict(list)
    oof = {name: np.full(mat.shape, MISSING, dtype=np.int16) for name in METHODS}
    models: list[AlleleGRU | None] = [None] * n_folds
    vocab = vocab_size(mat)
    for fold in range(n_folds):
        train_i, test_i = fold_indices(hap_fold, fold)
        train = mat[train_i]
        query = mat[test_i]
        gru_model = train_gru(train, majority_row(train), vocab, cfg, seed + fold) if with_gru else None
        models[fold] = gru_model
        print(json.dumps({"event": "fold", "fold": fold, "train": int(train_i.size), "test": int(test_i.size)}), flush=True)
        for block in range(int(cfg["n_site_blocks"])):
            mask = blocks == block
            if not np.any(mask):
                continue
            preds = predict_methods(train, query, mask, rho, gru_model, float(cfg.get("maf_cut", 0.05)))
            freqs = allele_frequency(train)
            for name, hat in preds.items():
                for row_i, truth in enumerate(query):
                    bucket[name].append(score_sites(truth, hat[row_i], freqs, mask))
                oof[name][test_i[:, None], np.where(mask)[0]] = hat[:, mask]
    return bucket, oof, models


def run_masks(mat: np.ndarray, hap_fold: np.ndarray, cfg: dict, seed: int, gru_models: list[AlleleGRU | None]) -> dict:
    rng = np.random.default_rng(seed + 17)
    rho = float(cfg["rho"])
    n_folds = int(cfg["n_folds"])
    repeats = int(cfg["repeats"])
    out: dict[str, dict[str, list]] = {}
    protocols = [(f"random:{frac}", frac, False) for frac in cfg["masks"]]
    protocols.append(("contiguous:0.2", 0.20, True))
    for label, frac, contiguous in protocols:
        bucket: dict[str, list] = defaultdict(list)
        for fold in range(n_folds):
            train_i, test_i = fold_indices(hap_fold, fold)
            train = mat[train_i]
            query = mat[test_i]
            gru_model = gru_models[fold] if gru_models else None
            for repeat in range(repeats):
                mask = random_or_contig_mask(mat.shape[1], float(frac), rng, contiguous)
                preds = predict_methods(train, query, mask, rho, gru_model, float(cfg.get("maf_cut", 0.05)))
                freqs = allele_frequency(train)
                for name, hat in preds.items():
                    for row_i, truth in enumerate(query):
                        bucket[name].append(score_sites(truth, hat[row_i], freqs, mask))
        out[label] = {name: rows for name, rows in bucket.items()}
    return out


def run_leakage(mat: np.ndarray, haplotypes: list[str], hap_fold: np.ndarray, blocks: np.ndarray, cfg: dict, gru_models: list[AlleleGRU | None]) -> dict:
    """Drop the nearest k individuals; score majority and NN only. GRU is not retrained."""
    ks = [int(item) for item in (cfg.get("leakage_k") or [1, 3, 5])]
    inds = np.array([individual_of(name) for name in haplotypes])
    buckets: dict[int, dict[str, dict[str, list]]] = {
        k: {"full": defaultdict(list), "drop": defaultdict(list)} for k in ks
    }
    for fold in range(int(cfg["n_folds"])):
        train_i, test_i = fold_indices(hap_fold, fold)
        train = mat[train_i]
        query = mat[test_i]
        train_ind = inds[train_i]
        for block in range(int(cfg["n_site_blocks"])):
            mask = blocks == block
            if not np.any(mask):
                continue
            dist = pairwise_dist(train, query, mask)
            freqs = allele_frequency(train)
            maj = np.repeat(majority_row(train)[None, :], query.shape[0], axis=0)
            nn = fill_with_majority(nearest_batch(train, query, mask), maj[0])
            for row_i, truth in enumerate(query):
                buckets[ks[0]]["full"]["majority"].append(score_sites(truth, maj[row_i], freqs, mask))
                buckets[ks[0]]["full"]["nn"].append(score_sites(truth, nn[row_i], freqs, mask))
            for k in ks:
                dropped = nearest_k_individuals(dist, train_ind, k)
                for row_i, truth in enumerate(query):
                    drop_set = set(dropped[row_i])
                    keep = np.array([person not in drop_set for person in train_ind])
                    if not np.any(keep):
                        keep = np.ones(train.shape[0], dtype=bool)
                    reduced = train[keep]
                    maj_r = majority_row(reduced)
                    hat_nn = fill_with_majority(nearest_batch(reduced, truth[None, :], mask), maj_r)[0]
                    freqs_r = allele_frequency(reduced)
                    buckets[k]["drop"]["majority"].append(score_sites(truth, np.repeat(maj_r[None, :], 1, axis=0)[0], freqs_r, mask))
                    buckets[k]["drop"]["nn"].append(score_sites(truth, hat_nn, freqs_r, mask))
    rng = np.random.default_rng(int(cfg["seed"]) + 31)
    full_nn = summarize_method(buckets[ks[0]]["full"]["nn"], rng)
    full_maj = summarize_method(buckets[ks[0]]["full"]["majority"], rng)
    by_k = {}
    for k in ks:
        row = {}
        for name, full in (("nn", full_nn), ("majority", full_maj)):
            dropped = summarize_method(buckets[k]["drop"][name], rng)
            delta = None
            if full["mean"] is not None and dropped["mean"] is not None:
                delta = full["mean"] - dropped["mean"]
            row[name] = {"full_panel": full, "drop_nearest_k": dropped, "accuracy_drop": delta, "k": k}
        by_k[str(k)] = row
    return {"window": "c4", "by_k": by_k, "note": "Nearest k individuals by Hamming distance on unmasked sites. Both haplotypes of a dropped person leave the panel."}


def retrain_delta(mat: np.ndarray, hap_fold: np.ndarray, blocks: np.ndarray, cfg: dict) -> dict:
    train_i, test_i = fold_indices(hap_fold, 0)
    train = mat[train_i]
    query = mat[test_i]
    maj = majority_row(train)
    vocab = vocab_size(mat)
    mask = blocks == 0
    accs = []
    seed = int(cfg["seed"])
    for _ in range(2):
        model = train_gru(train, maj, vocab, cfg, seed)
        hat = predict_gru(model, query, maj, mask)
        freqs = allele_frequency(train)
        scores = [score_sites(query[i], hat[i], freqs, mask)["accuracy"] for i in range(query.shape[0])]
        scores = [item for item in scores if item is not None]
        accs.append(float(np.mean(scores)) if scores else None)
    delta = None if None in accs else abs(accs[0] - accs[1])
    tol = float(cfg["gru"]["retrain_tol"])
    return {
        "seed": seed,
        "accuracy": accs,
        "abs_delta": delta,
        "tol": tol,
        "within_tol": None if delta is None else bool(delta <= tol),
    }


def collapse_bubbles(calls: np.ndarray, sites: list[dict], bubble_ids: list[str]) -> list[str]:
    by_id = {bubble_id: [] for bubble_id in bubble_ids}
    unmapped = []
    for j, site in enumerate(sites):
        ids = site.get("bubble_ids") or []
        if not ids:
            unmapped.append(j)
            continue
        for bubble_id in ids:
            if bubble_id in by_id:
                by_id[bubble_id].append(j)
    rows = []
    for i in range(calls.shape[0]):
        chars = []
        for bubble_id in bubble_ids:
            cols = by_id[bubble_id]
            if not cols:
                chars.append("u")
                continue
            chars.append(bubble_char([allele_char(int(calls[i, j])) for j in cols]))
        rows.append("".join(chars))
    return rows


def masked_bubbles(mask_mat: np.ndarray, sites: list[dict], bubble_ids: list[str]) -> list[str]:
    by_id = {bubble_id: [] for bubble_id in bubble_ids}
    for j, site in enumerate(sites):
        for bubble_id in site.get("bubble_ids") or []:
            if bubble_id in by_id:
                by_id[bubble_id].append(j)
    rows = []
    for i in range(mask_mat.shape[0]):
        chars = []
        for bubble_id in bubble_ids:
            cols = by_id[bubble_id]
            flagged = any(bool(mask_mat[i, j]) for j in cols) if cols else False
            chars.append("1" if flagged else "0")
        rows.append("".join(chars))
    return rows


def load_window(region_id: str) -> dict:
    return json.loads((ROOT / "results" / region_id / "alleles.json").read_text(encoding="utf-8"))


def window_preview(doc: dict, oof: np.ndarray, mask_mat: np.ndarray, method: str) -> dict:
    observed = encode_calls(doc["calls"])
    mixed = observed.copy()
    take = mask_mat & (oof >= 0)
    mixed[take] = oof[take]
    bubble_ids = doc["bubble_ids"]
    sites = doc["sites"]
    return {
        "region_id": doc["region_id"],
        "generated_by": "pipeline/human_m2.py",
        "method": method,
        "note": "Held-out site-block predictions on wave VCF haplotypes. Hatch cells were predicted; solid cells were observed. Not a haplotype walk.",
        "haplotypes": doc["haplotypes"],
        "bubble_ids": bubble_ids,
        "bubble_observed": doc["bubble_calls"],
        "bubble_predicted": collapse_bubbles(mixed, sites, bubble_ids),
        "masked_bubble": masked_bubbles(mask_mat, sites, bubble_ids),
        "imputed_cells": int(take.sum()),
    }


def paired_against_majority(bucket: dict[str, list], rng: np.random.Generator) -> dict:
    maj = bucket.get("majority") or []
    out = {}
    for name, rows in bucket.items():
        if name == "majority":
            continue
        deltas = []
        for left, right in zip(rows, maj):
            if left.get("accuracy") is None or right.get("accuracy") is None:
                continue
            deltas.append(left["accuracy"] - right["accuracy"])
        stats = mean_ci(deltas, rng)
        stats["excludes_zero"] = bool(stats["ci"] and (stats["ci"][0] > 0 or stats["ci"][1] < 0))
        out[name] = stats
    return out


def pick_deployed(paired: dict) -> tuple[str, bool]:
    best_name = "majority"
    best_mean = 0.0
    beats = False
    for name, row in paired.items():
        mean = row.get("mean")
        if mean is None:
            continue
        if mean > best_mean:
            best_mean = mean
            best_name = name
            beats = bool(mean > 0 and row.get("excludes_zero"))
    if best_name == "majority":
        return "majority", False
    return best_name, beats


def dump_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def apply_attention_overlay(compact: dict) -> dict:
    """Merge deployed haplotype-attention scores from disk into the M2 compact.

    models.json and human_m2.json must not be hand-edited. Attention wins only
    when human_m2_attention.json records a beat of both NN and majority.
    """
    if not ATTENTION_PATH.is_file():
        return compact
    att = json.loads(ATTENTION_PATH.read_text(encoding="utf-8"))
    site = att.get("site_block") or {}
    compact.setdefault("site_block", {})
    if site.get("attention"):
        compact["site_block"]["attention"] = site["attention"]
    paired_src = att.get("paired") or {}
    compact.setdefault("paired", {})
    if paired_src.get("attention_minus_majority"):
        compact["paired"]["attention"] = paired_src["attention_minus_majority"]
    if paired_src.get("attention_minus_nn"):
        compact["paired"]["attention_vs_nn"] = paired_src["attention_minus_nn"]
    tau = (att.get("tau") or {}).get("chosen")
    compact["attention_tau"] = tau
    compact["tau_grid_note"] = att.get("tau_grid_note")
    compact["attention_source"] = "results/models/human_m2_attention.json"
    if att.get("beats_nn_and_majority") and att.get("deployed_on_figure") == "attention":
        compact["deployed"] = "attention"
        compact["beats_majority"] = True
        compact["note"] = (
            "Human imputation uses the wave VCF allele matrix with leave-individual-out and site-block hold-out. "
            f"rho={compact.get('rho')} chosen on {compact.get('rho_select_window')}. nn_ls uses Li–Stephens on rare-variant sites. "
            f"Deployed attention (tau={tau}). beats_majority=True. "
            "Attention scores come from pipeline/human_m2_attention.py."
        )
    compact = apply_mask_overlay(compact)
    compact = apply_hybrid_overlay(compact)
    compact = apply_attention_v2_overlay(compact)
    return compact


def apply_hybrid_overlay(compact: dict) -> dict:
    """Merge rare-site hybrid scores. Deploy hybrid only when the script says it won.

    models.json and ml_feasibility.json must not be hand-edited. Hybrid wins only
    when human_m2_hybrid.json records a beat of attention and NN with a positive
    paired CI and no frequency-bin loss.
    """
    if not HYBRID_PATH.is_file():
        return compact
    hyb = json.loads(HYBRID_PATH.read_text(encoding="utf-8"))
    site = hyb.get("site_block") or {}
    compact.setdefault("site_block", {})
    if site.get("hybrid"):
        compact["site_block"]["hybrid"] = site["hybrid"]
    if site.get("attention") and "attention" not in compact["site_block"]:
        compact["site_block"]["attention"] = site["attention"]
    if site.get("nn") and "nn" not in compact["site_block"]:
        compact["site_block"]["nn"] = site["nn"]
    paired_src = hyb.get("paired") or {}
    compact.setdefault("paired", {})
    if paired_src.get("hybrid_minus_majority"):
        compact["paired"]["hybrid"] = paired_src["hybrid_minus_majority"]
    if paired_src.get("hybrid_minus_attention"):
        compact["paired"]["hybrid_vs_attention"] = paired_src["hybrid_minus_attention"]
    if paired_src.get("hybrid_minus_nn"):
        compact["paired"]["hybrid_vs_nn"] = paired_src["hybrid_minus_nn"]
    compact["hybrid_threshold"] = (hyb.get("threshold") or {}).get("chosen")
    compact["hybrid_rare_method"] = hyb.get("rare_method")
    compact["hybrid_source"] = "results/models/human_m2_hybrid.json"
    compact["hybrid_beats_attention_and_nn"] = bool(hyb.get("beats_attention_and_nn"))
    compact["hybrid_no_bin_loss"] = bool(hyb.get("no_bin_loss"))
    rule = hyb.get("deploy_rule") or {}
    if (
        hyb.get("beats_attention_and_nn")
        and hyb.get("no_bin_loss")
        and hyb.get("deployed_on_figure") == "hybrid"
        and rule.get("deploy")
    ):
        compact["deployed"] = "hybrid"
        compact["beats_majority"] = True
        compact["note"] = (
            "Human imputation uses the wave VCF allele matrix with leave-individual-out and site-block hold-out. "
            f"rho={compact.get('rho')} chosen on {compact.get('rho_select_window')}. nn_ls uses Li–Stephens on rare-variant sites. "
            f"Deployed hybrid (train-fold alt-AF < {compact.get('hybrid_threshold')}, rare method {compact.get('hybrid_rare_method')}). "
            "Hybrid scores come from pipeline/human_m2_hybrid.py."
        )
    return compact


def apply_attention_v2_overlay(compact: dict) -> dict:
    """Merge prior-corrected attention. Deploy only when the v2 script says it won."""
    if not ATTENTION_V2_PATH.is_file():
        return compact
    doc = json.loads(ATTENTION_V2_PATH.read_text(encoding="utf-8"))
    site = doc.get("site_block") or {}
    compact.setdefault("site_block", {})
    if site.get("attention_v2"):
        compact["site_block"]["attention_v2"] = site["attention_v2"]
    paired_src = doc.get("paired") or {}
    compact.setdefault("paired", {})
    if paired_src.get("v2_minus_majority"):
        compact["paired"]["attention_v2"] = paired_src["v2_minus_majority"]
    if paired_src.get("v2_minus_attention"):
        compact["paired"]["attention_v2_vs_attention"] = paired_src["v2_minus_attention"]
    if paired_src.get("v2_minus_nn"):
        compact["paired"]["attention_v2_vs_nn"] = paired_src["v2_minus_nn"]
    compact["attention_v2_tau"] = doc.get("tau")
    compact["attention_v2_beta"] = doc.get("beta")
    compact["attention_v2_k"] = doc.get("k")
    compact["attention_v2_m"] = doc.get("m")
    compact["attention_v2_source"] = "results/models/human_m2_attention_v2.json"
    compact["attention_v2_beats_attention"] = bool(doc.get("beats_attention"))
    compact["attention_v2_rare_ge_attention"] = bool(doc.get("rare_ge_attention"))
    rule = doc.get("deploy_rule") or {}
    if rule.get("deploy") and doc.get("deployed_on_figure") == "attention_v2":
        compact["deployed"] = "attention_v2"
        compact["beats_majority"] = True
        compact["note"] = (
            "Human imputation uses the wave VCF allele matrix with leave-individual-out and site-block hold-out. "
            f"rho={compact.get('rho')} chosen on {compact.get('rho_select_window')}. nn_ls uses Li–Stephens on rare-variant sites. "
            f"Deployed attention_v2 (tau={doc.get('tau')}, beta={doc.get('beta')}, k={doc.get('k')}, m={doc.get('m')}). "
            "Scores come from pipeline/human_m2_attention_v2.py."
        )
    return compact


def apply_mask_overlay(compact: dict) -> dict:
    if not ATTENTION_MASKS_PATH.is_file():
        return compact
    masks = json.loads(ATTENTION_MASKS_PATH.read_text(encoding="utf-8"))
    compact["attention_masks"] = masks.get("masks")
    compact["attention_mask_windows"] = masks.get("windows")
    compact["attention_mask_repeats"] = masks.get("repeats")
    leak = masks.get("leakage") or {}
    by_k = leak.get("by_k") or {}
    compact.setdefault("leakage", {}).setdefault("by_k", {})
    for k, row in by_k.items():
        compact["leakage"]["by_k"].setdefault(str(k), {})
        if row.get("attention"):
            compact["leakage"]["by_k"][str(k)]["attention"] = row["attention"]
        elif "accuracy_drop" in row or "attention_drop" in row:
            compact["leakage"]["by_k"][str(k)]["attention"] = {
                "accuracy_drop": row.get("attention_drop", row.get("accuracy_drop")),
                "k": int(k) if str(k).isdigit() else k,
            }
    return compact


def apply_attention_and_write() -> dict:
    compact = load_previous()
    if not compact:
        raise SystemExit("results/models/human_m2.json is missing")
    compact = apply_attention_overlay(compact)
    dump_json(ROOT / "results" / "models" / "human_m2.json", compact)
    deployed = str(compact.get("deployed") or "nn")
    beats = bool(compact.get("beats_majority"))
    note = (
        f"m2_train is {'open' if beats else 'closed'}: {deployed} "
        f"{'beats' if beats else 'does not beat'} majority on the site-block split."
    )
    feasibility = update_feasibility(beats, deployed, note)
    imputed_cells = 0
    models_path = ROOT / "results" / "models.json"
    if models_path.is_file():
        imputed_cells = int(json.loads(models_path.read_text(encoding="utf-8")).get("imputed_cells") or 0)
    patch_models(feasibility, compact, imputed_cells)
    write_model_card(compact, compact.get("leakage") or {}, compact.get("retrain") or {})
    return compact


def update_feasibility(beats: bool, deployed: str, note: str) -> dict:
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    if "human_linear" not in data and "generated_by_hgsvc3_snv" not in data:
        data["gates"]["m1_train"] = False
    data["gates"]["m2_train"] = bool(beats)
    data["generated_by_human_m2"] = "pipeline/human_m2.py"
    data["human_m2"] = {"deployed": deployed, "beats_majority": beats, "split_tests": True}
    linear = data.get("human_linear")
    wave_note = (
        "Human windows have a wave VCF allele matrix. Graph walks are still empty. "
        + (
            "Independent linear calls are HGSVC3 SV; m1_train is written by pipeline/hgsvc3.py. "
            if linear
            else "The wave VCF is not an independent linear callset, so m1_train stays closed. "
        )
        + note
    )
    notes = [
        item
        for item in (data.get("notes") or [])
        if "wave VCF allele matrix" not in item and "Those gates stay closed" not in item
    ]
    data["notes"] = [wave_note] + notes
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return data


def patch_models(feasibility: dict, compact: dict, imputed_cells: int) -> None:
    for path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        doc = json.loads(path.read_text(encoding="utf-8"))
        doc["gates"] = feasibility["gates"]
        doc["metrics"] = doc.get("metrics") or {}
        doc["metrics"]["human_m2"] = compact
        doc["imputed_cells"] = imputed_cells
        generated = str(doc.get("generated_by") or "")
        if "pipeline/human_m2.py" not in generated:
            generated = f"{generated}; pipeline/human_m2.py" if generated else "pipeline/human_m2.py"
        if compact.get("deployed") == "attention" and "pipeline/human_m2_attention.py" not in generated:
            generated = f"{generated}; pipeline/human_m2_attention.py"
        if compact.get("attention_masks") is not None and "pipeline/human_m2_attention_masks.py" not in generated:
            generated = f"{generated}; pipeline/human_m2_attention_masks.py"
        if (compact.get("deployed") == "hybrid" or compact.get("hybrid_source")) and "pipeline/human_m2_hybrid.py" not in generated:
            generated = f"{generated}; pipeline/human_m2_hybrid.py"
        if (compact.get("deployed") == "attention_v2" or compact.get("attention_v2_source")) and "pipeline/human_m2_attention_v2.py" not in generated:
            generated = f"{generated}; pipeline/human_m2_attention_v2.py"
        doc["generated_by"] = generated
        notes = [item for item in (doc.get("notes") or []) if "wave VCF allele matrix" not in item and "Human imputation" not in item]
        extra = compact.get("note")
        doc["notes"] = ([extra] if extra else []) + notes
        path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def write_model_card(compact: dict, leakage: dict, retrain: dict) -> None:
    path = ROOT / "docs" / "model-card-m2.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else ""
    tails: list[str] = []
    for keep in ("### 稀有位点混合", "### 先验校正注意力", "## M2 审计"):
        if keep in existing:
            existing, rest = existing.split(keep, 1)
            tails.append(keep + rest)
            break
    if len(tails) == 1 and "## M2 审计" in tails[0] and "### 稀有位点混合" in tails[0]:
        pass
    marker = "## 人类等位补全"
    if marker in existing:
        existing = existing.split(marker)[0].rstrip() + "\n\n"
    elif existing.strip():
        existing = existing.rstrip() + "\n\n"
    else:
        existing = "# Model card: M2\n\n大肠杆菌基因补全由 `pipeline/ecoli_ml.py` 写入。不要用手改 5 株旧数。\n\n"
    site = compact.get("site_block") or {}
    paired = compact.get("paired") or {}
    lines = [
        "## 人类等位补全（wave VCF）",
        "",
        "等位来自同一张 Minigraph-Cactus 图的 wave VCF，不是独立线性集，也不是图走法。",
        "划分：按个体留出（同一个体两条单倍型不拆开），窗口内位点按坐标五段整段留出。",
        f"部署方法：`{compact.get('deployed')}`。是否优于众数：{compact.get('beats_majority')}。"
        + (
            f" tau={compact.get('attention_tau')}。{compact.get('tau_grid_note') or ''}"
            if compact.get("deployed") in {"attention", "hybrid", "attention_v2"} or compact.get("attention_tau") is not None
            else ""
        )
        + (
            f" hybrid_threshold={compact.get('hybrid_threshold')}。"
            if compact.get("hybrid_threshold") is not None
            else ""
        )
        + (
            f" attention_v2 tau={compact.get('attention_v2_tau')} beta={compact.get('attention_v2_beta')} k={compact.get('attention_v2_k')} m={compact.get('attention_v2_m')}。"
            if compact.get("attention_v2_tau") is not None
            else ""
        ),
        "",
        "### 位点块留出准确率",
    ]
    for name, row in site.items():
        mean = row.get("accuracy_mean")
        ci = row.get("ci")
        ci_text = f"（95% 区间 {ci[0]:.3f}–{ci[1]:.3f}）" if ci else ""
        mean_text = "未取得" if mean is None else f"{mean:.3f}"
        lines.append(f"- {name}: {mean_text}{ci_text}，评分位点 {row.get('n_scored')}。")
        bins = row.get("bins") or {}
        for bin_name in BINS:
            item = bins.get(bin_name) or {}
            if item.get("mean") is None:
                continue
            lines.append(f"  - {bin_name}: {item['mean']:.3f}（n={item.get('n_scored')}）")
    lines += ["", "### 相对众数的配对差"]
    for name, row in paired.items():
        if name == "attention_vs_nn" or "_vs_" in str(name):
            continue
        mean = row.get("mean")
        ci = row.get("ci")
        flag = "区间不含 0" if row.get("excludes_zero") else "区间含 0 或未取得"
        mean_text = "未取得" if mean is None else f"{mean:.4f}"
        ci_text = f"（{ci[0]:.4f}–{ci[1]:.4f}）" if ci else ""
        lines.append(f"- {name} − majority: {mean_text}{ci_text}。{flag}。")
    vs_nn = paired.get("attention_vs_nn")
    if vs_nn:
        mean = vs_nn.get("mean")
        ci = vs_nn.get("ci")
        flag = "区间不含 0" if vs_nn.get("excludes_zero") else "区间含 0 或未取得"
        mean_text = "未取得" if mean is None else f"{mean:.4f}"
        ci_text = f"（{ci[0]:.4f}–{ci[1]:.4f}）" if ci else ""
        lines.append(f"- attention − nn: {mean_text}{ci_text}。{flag}。")
    for label, key in (
        ("hybrid − attention", "hybrid_vs_attention"),
        ("hybrid − nn", "hybrid_vs_nn"),
        ("attention_v2 − attention", "attention_v2_vs_attention"),
        ("attention_v2 − nn", "attention_v2_vs_nn"),
    ):
        row = paired.get(key)
        if not row:
            continue
        mean = row.get("mean")
        ci = row.get("ci")
        flag = "区间不含 0" if row.get("excludes_zero") else "区间含 0 或未取得"
        mean_text = "未取得" if mean is None else f"{mean:.4f}"
        ci_text = f"（{ci[0]:.4f}–{ci[1]:.4f}）" if ci else ""
        lines.append(f"- {label}: {mean_text}{ci_text}。{flag}。")
    lines += ["", "### 去掉最近邻个体"]
    by_k = (leakage or {}).get("by_k") if isinstance(leakage, dict) else None
    if by_k:
        for k in sorted(by_k, key=lambda item: int(item)):
            nn = (by_k[k] or {}).get("nn") or {}
            drop = nn.get("accuracy_drop")
            drop_text = "未取得" if drop is None else f"{drop:.4f}"
            lines.append(f"- 去掉最近 {k} 个个体后 NN 准确率下降 {drop_text}。")
            att_drop = (by_k[k] or {}).get("attention") or {}
            att_val = att_drop.get("accuracy_drop")
            if att_val is not None:
                lines.append(f"- 去掉最近 {k} 个个体后注意力准确率下降 {att_val:.4f}。")
        lines.append("- 按可见位点 Hamming 距离取最近个体；被去掉的人两条单倍型都离开参考板。不重训 GRU。注意力泄漏对照与 NN 同一套去掉规则。")
    else:
        for name, row in (leakage or {}).items():
            if not isinstance(row, dict) or "accuracy_drop" not in row:
                continue
            drop = row.get("accuracy_drop")
            drop_text = "未取得" if drop is None else f"{drop:.4f}"
            lines.append(f"- {name}: 全参考板减去去近邻后，准确率下降 {drop_text}。")
    lines += [
        "",
        "### 固定种子重训",
        f"- 两次 GRU 准确率 {retrain.get('accuracy')}，绝对差 {retrain.get('abs_delta')}，容差 {retrain.get('tol')}，通过={retrain.get('within_tol')}。",
        "",
        "### 遮蔽",
        f"- 窗口 {', '.join(compact.get('mask_windows') or compact.get('windows') or [])}，repeats={compact.get('repeats')}。随机 5/20/50% 与连续 20%。",
        f"- Li–Stephens rho={compact.get('rho')}，在 {compact.get('rho_select_window') or 'C4'} 位点块留出上从 rho_grid 选出。",
        "- 数字在 results/models/human_m2.json 的 masks。",
        "",
        "### 限制",
        "- 矩阵与图同源，不能当成独立队列。",
        "- GRU 低于位点块众数时不部署。注意力是按可见位点 Hamming 分数距离对其他单倍型做 softmax，必须同时超过最近邻和众数、且相对 NN 的配对区间在正侧才部署。nn_ls 是稀有变异位点用 Li–Stephens、其余用最近邻。稀有位点混合在训练折 alt-allele 频率低于阈值的位点用最近邻、其余用注意力；必须同时超过注意力和最近邻、配对区间不含 0、且稀有/中/常见箱都不掉点才部署。先验校正注意力用训练折等位频率把质量除以 prior^beta，可选局部窗口和最近 m 条单倍型；必须合池超过注意力且配对区间不含 0、稀有箱不低于注意力、中/常见没有显著掉点才部署。",
        "- 近邻对照从参考板去掉最近 1/3/5 个个体，不重训 GRU 权重。",
        "- 人类 m1_train 由位点级 SNV/indel 对账脚本写。覆盖度关口以 ml_feasibility.json 的 coverage_m1_train 为准。",
    ]
    att_masks = compact.get("attention_masks")
    if not att_masks and ATTENTION_MASKS_PATH.is_file():
        att_masks = (json.loads(ATTENTION_MASKS_PATH.read_text(encoding="utf-8")).get("masks"))
    if att_masks:
        lines += [
            "",
            "### 部署方法遮蔽（注意力）",
            f"- 窗口 {', '.join(compact.get('attention_mask_windows') or compact.get('windows') or [])}，repeats={compact.get('attention_mask_repeats') or compact.get('repeats')}。随机 5/20/50% 与连续 20%。",
            f"- tau={compact.get('attention_tau')}，来自 results/models/human_m2_attention.json。",
            "- 数字在 results/models/human_m2_attention_masks.json。",
        ]
        for label in ("random:0.05", "random:0.20", "random:0.50", "contiguous:0.20"):
            row = att_masks.get(label) or {}
            att_row = row.get("attention") or row
            nn_row = row.get("nn") or {}
            maj_row = row.get("majority") or {}
            att_mean = att_row.get("accuracy_mean", att_row.get("mean", row.get("attention")))
            nn_mean = nn_row.get("accuracy_mean", nn_row.get("mean", row.get("nn")))
            maj_mean = maj_row.get("accuracy_mean", maj_row.get("mean", row.get("majority")))
            if att_mean is None:
                continue
            lines.append(f"- {label}: attention {att_mean:.3f} / nn {nn_mean if nn_mean is None else f'{nn_mean:.3f}'} / majority {maj_mean if maj_mean is None else f'{maj_mean:.3f}'}。")
    lines += [
        "",
    ]
    body = existing + "\n".join(lines)
    if tails:
        body = body.rstrip() + "\n\n" + "\n\n".join(item.strip() for item in tails if item.strip()) + "\n"
    path.write_text(body, encoding="utf-8")


def parse_windows(argv: list[str], cfg: dict) -> list[str]:
    if "--windows" in argv:
        idx = argv.index("--windows")
        return [item.strip() for item in argv[idx + 1].split(",") if item.strip()]
    return list(cfg["windows"])


def has_flag(argv: list[str], name: str) -> bool:
    return name in argv


def flag_value(argv: list[str], name: str) -> str | None:
    if name not in argv:
        return None
    idx = argv.index(name)
    if idx + 1 >= len(argv) or str(argv[idx + 1]).startswith("-"):
        return ""
    return str(argv[idx + 1])


def load_previous() -> dict | None:
    path = ROOT / "results" / "models" / "human_m2.json"
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def merge_previous(compact: dict, previous: dict | None, skip_gru: bool, skip_masks: bool) -> dict:
    if not previous:
        return compact
    if skip_gru:
        if "gru" in (previous.get("site_block") or {}):
            compact.setdefault("site_block", {})["gru"] = previous["site_block"]["gru"]
        if "gru" in (previous.get("paired") or {}):
            compact.setdefault("paired", {})["gru"] = previous["paired"]["gru"]
        if previous.get("retrain"):
            compact["retrain"] = previous["retrain"]
        if previous.get("gru_epochs") is not None:
            compact["gru_epochs"] = previous["gru_epochs"]
    if skip_masks and previous.get("masks"):
        compact["masks"] = previous["masks"]
        compact["mask_windows"] = previous.get("mask_windows") or compact.get("mask_windows")
        compact["repeats"] = previous.get("repeats", compact.get("repeats"))
    return compact


def select_rho(cfg: dict, windows: list[str], all_windows: bool = False) -> dict:
    grid = cfg.get("rho_grid") or [cfg["rho"]]
    if all_windows:
        pooled: dict[float, list[float]] = {float(value): [] for value in grid}
        per_window = []
        print(json.dumps({"event": "rho_sweep", "window": "all", "grid": list(grid)}), flush=True)
        for select_id in windows:
            doc = load_window(select_id)
            mat = encode_calls(doc["calls"])
            haplotypes = doc["haplotypes"]
            people = unique_individuals(haplotypes)
            folds = individual_folds(people, int(cfg["n_folds"]), int(cfg["seed"]))
            hap_fold = hap_folds(haplotypes, folds)
            blocks = site_blocks(mat.shape[1], int(cfg["n_site_blocks"]))
            sweep = choose_rho(mat, hap_fold, blocks, cfg, list(grid))
            sweep["window"] = select_id
            per_window.append(sweep)
            for row in sweep.get("grid") or []:
                mean = row.get("accuracy_mean")
                if mean is not None:
                    pooled[float(row["rho"])].append(float(mean))
        rows = []
        best_rho = float(cfg["rho"])
        best_mean = -1.0
        for rho, accs in pooled.items():
            mean = float(np.mean(accs)) if accs else None
            rows.append({"rho": rho, "accuracy_mean": mean, "n": len(accs)})
            if mean is not None and mean > best_mean:
                best_mean = mean
                best_rho = rho
        return {"grid": rows, "chosen": best_rho, "accuracy_mean": None if best_mean < 0 else best_mean, "window": "all", "per_window": per_window}
    select_id = cfg.get("rho_select_window") or (windows[0] if windows else None)
    if not select_id or select_id not in windows:
        return {"grid": [{"rho": float(cfg["rho"]), "accuracy_mean": None, "n": 0}], "chosen": float(cfg["rho"]), "window": select_id}
    print(json.dumps({"event": "rho_sweep", "window": select_id, "grid": list(grid)}), flush=True)
    doc = load_window(select_id)
    mat = encode_calls(doc["calls"])
    haplotypes = doc["haplotypes"]
    people = unique_individuals(haplotypes)
    folds = individual_folds(people, int(cfg["n_folds"]), int(cfg["seed"]))
    hap_fold = hap_folds(haplotypes, folds)
    blocks = site_blocks(mat.shape[1], int(cfg["n_site_blocks"]))
    sweep = choose_rho(mat, hap_fold, blocks, cfg, list(grid))
    sweep["window"] = select_id
    return sweep


def main() -> None:
    argv = sys.argv[1:]
    if has_flag(argv, "--apply-attention") or has_flag(argv, "--apply-hybrid") or has_flag(argv, "--apply-attention-v2"):
        compact = apply_attention_and_write()
        print(
            json.dumps(
                {
                    "deployed": compact.get("deployed"),
                    "beats_majority": compact.get("beats_majority"),
                    "attention_tau": compact.get("attention_tau"),
                },
                indent=2,
            ),
            flush=True,
        )
        return
    torch.set_num_threads(2)
    cfg = load_config()
    windows = parse_windows(argv, cfg)
    skip_gru = has_flag(argv, "--skip-gru")
    skip_masks = has_flag(argv, "--skip-masks")
    skip_rho = has_flag(argv, "--skip-rho")
    keep_previous = has_flag(argv, "--keep-previous")
    rho_all = has_flag(argv, "--rho-all")
    gru_epochs = flag_value(argv, "--gru-epochs")
    if gru_epochs:
        cfg.setdefault("gru", {})["epochs"] = int(gru_epochs)
    previous = load_previous() if keep_previous else None
    seed = int(cfg["seed"])
    rng = np.random.default_rng(seed)
    rho_file = ROOT / "results" / "models" / "human_m2_rho.json"
    if skip_rho and rho_file.is_file():
        rho_sweep = json.loads(rho_file.read_text(encoding="utf-8"))
        cfg["rho"] = float(rho_sweep.get("chosen") or cfg["rho"])
    elif skip_rho and previous and previous.get("rho_sweep"):
        rho_sweep = previous["rho_sweep"]
        cfg["rho"] = float(previous.get("rho") or rho_sweep.get("chosen") or cfg["rho"])
    else:
        rho_sweep = select_rho(cfg, windows, all_windows=rho_all)
        cfg["rho"] = float(rho_sweep["chosen"])
        dump_json(rho_file, rho_sweep)
    print(json.dumps({"event": "rho_chosen", "rho": cfg["rho"], "window": rho_sweep.get("window"), "skip_gru": skip_gru, "skip_masks": skip_masks}), flush=True)
    per_window = {}
    pooled: dict[str, list] = defaultdict(list)
    mask_pool: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    mask_windows: list[str] = []
    previews: list[tuple[dict, dict, np.ndarray]] = []
    retrain = None
    leakage_compact = {}
    for region_id in windows:
        print(json.dumps({"event": "window", "id": region_id, "rho": cfg["rho"]}), flush=True)
        doc = load_window(region_id)
        mat = encode_calls(doc["calls"])
        haplotypes = doc["haplotypes"]
        individuals = unique_individuals(haplotypes)
        folds = individual_folds(individuals, int(cfg["n_folds"]), seed)
        hap_fold = hap_folds(haplotypes, folds)
        blocks = site_blocks(mat.shape[1], int(cfg["n_site_blocks"]))
        bucket, oof, gru_models = run_site_block(mat, hap_fold, blocks, cfg, seed, with_gru=not skip_gru)
        if not skip_masks:
            masks = run_masks(mat, hap_fold, cfg, seed, gru_models)
            mask_windows.append(region_id)
            for label, methods in masks.items():
                for name, rows in methods.items():
                    mask_pool[label][name].extend(rows)
        if region_id == windows[0]:
            leakage_compact = run_leakage(mat, haplotypes, hap_fold, blocks, cfg, gru_models)
            if not skip_gru:
                retrain = retrain_delta(mat, hap_fold, blocks, cfg)
        window_sum = {name: summarize_method(rows, rng) for name, rows in bucket.items()}
        window_paired = paired_against_majority(bucket, rng)
        per_window[region_id] = {"site_block": window_sum, "paired": window_paired}
        for name, rows in bucket.items():
            pooled[name].extend(rows)
        mask_mat = np.zeros(mat.shape, dtype=bool)
        for fold in range(int(cfg["n_folds"])):
            _, test_i = fold_indices(hap_fold, fold)
            mask_mat[test_i] = True
        previews.append((doc, oof, mask_mat))
        print(json.dumps({"event": "window_done", "id": region_id, "majority": window_sum.get("majority", {}).get("mean"), "gru": window_sum.get("gru", {}).get("mean")}), flush=True)
        dump_json(
            ROOT / "results" / "models" / "human_m2_partial.json",
            {
                "generated_by": "pipeline/human_m2.py",
                "rho": float(cfg["rho"]),
                "gru_epochs": int(cfg["gru"]["epochs"]),
                "done": list(per_window.keys()),
                "per_window": per_window,
            },
        )

    site_block = {name: summarize_method(rows, rng) for name, rows in pooled.items()}
    paired = paired_against_majority(pooled, rng)
    deployed, beats = pick_deployed(paired)
    mask_summary = {
        label: {name: summarize_method(rows, rng) for name, rows in methods.items()}
        for label, methods in mask_pool.items()
    }
    imputed_cells = 0
    for doc, oof, mask_mat in previews:
        method = deployed if deployed in oof else "majority"
        preview = window_preview(doc, oof[method], mask_mat, method)
        dump_json(ROOT / "results" / doc["region_id"] / "m2_preview.json", preview)
        public = {key: preview[key] for key in (
            "region_id", "generated_by", "method", "note", "haplotypes", "bubble_ids",
            "bubble_observed", "bubble_predicted", "masked_bubble",
        )}
        dump_json(ROOT / "web" / "public" / "regions" / f"{doc['region_id']}.m2.json", public)
        imputed_cells += int(preview["imputed_cells"])
    compact = {
        "source": "wave VCF of the same Minigraph-Cactus graph",
        "split": "leave-individual-out plus consecutive site blocks",
        "windows": windows,
        "seed": seed,
        "repeats": int(cfg["repeats"]),
        "rho": float(cfg["rho"]),
        "rho_select_window": rho_sweep.get("window"),
        "rho_sweep": rho_sweep,
        "gru_epochs": int(cfg["gru"]["epochs"]),
        "site_block": site_block,
        "paired": paired,
        "masks": mask_summary,
        "mask_windows": mask_windows,
        "leakage": leakage_compact,
        "retrain": retrain,
        "deployed": deployed,
        "beats_majority": beats,
        "maf_cut": float(cfg.get("maf_cut", 0.05)),
        "note": (
            f"Human imputation uses the wave VCF allele matrix with leave-individual-out and site-block hold-out. "
            f"rho={cfg['rho']} chosen on {rho_sweep.get('window')}. nn_ls uses Li–Stephens on rare-variant sites. "
            f"Deployed {deployed}. beats_majority={beats}."
        ),
    }
    compact["per_window"] = per_window
    compact = merge_previous(compact, previous, skip_gru, skip_masks)
    deployed, beats = pick_deployed(compact.get("paired") or {})
    compact["deployed"] = deployed
    compact["beats_majority"] = beats
    compact["note"] = (
        f"Human imputation uses the wave VCF allele matrix with leave-individual-out and site-block hold-out. "
        f"rho={cfg['rho']} chosen on {rho_sweep.get('window')}. nn_ls uses Li–Stephens on rare-variant sites. "
        f"Deployed {deployed}. beats_majority={beats}."
    )
    compact = apply_attention_overlay(compact)
    deployed = str(compact.get("deployed") or deployed)
    beats = bool(compact.get("beats_majority"))
    dump_json(ROOT / "results" / "models" / "human_m2.json", {"generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), **compact})
    note = (
        f"m2_train is {'open' if beats else 'closed'}: {deployed} "
        f"{'beats' if beats else 'does not beat'} majority on the site-block split."
    )
    feasibility = update_feasibility(beats, deployed, note)
    patch_models(feasibility, compact, imputed_cells)
    write_model_card(compact, compact.get("leakage") or {}, compact.get("retrain") or {})
    print(json.dumps({"deployed": deployed, "beats_majority": beats, "imputed_cells": imputed_cells, "retrain": retrain}, indent=2), flush=True)


if __name__ == "__main__":
    main()
