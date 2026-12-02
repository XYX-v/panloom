"""Audit deployed haplotype attention: relatedness, bins, confidence, tau, test folds.

Writes results/models/human_m2_audit.json. Does not hand-edit deploy flags; if a
finding would change the claim, the existing attention deploy rule is applied to
the relatedness-constrained split and recorded. Original site_block numbers stay
in human_m2_attention.json.
"""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

import human_m2
import human_m2_attention as att

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m2_audit.json"
PUBLIC = ROOT / "web" / "public" / "human_m2_audit.json"
CARD_MARK = "## M2 审计"
TAU_GRID = att.TAU_GRID
CONF_THRESHOLDS = (0.5, 0.7, 0.8, 0.9, 0.95)
N_RELIABILITY = 10


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def dump(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def hap_frac_dist(mat: np.ndarray, chunk: int = 24) -> np.ndarray:
    n = int(mat.shape[0])
    valid = mat >= 0
    out = np.ones((n, n), dtype=np.float64)
    for start in range(0, n, chunk):
        sl = slice(start, min(start + chunk, n))
        q = mat[sl]
        qv = valid[sl]
        mismatch = (q[:, None, :] != mat[None, :, :]) & qv[:, None, :] & valid[None, :, :]
        n_valid = (qv[:, None, :] & valid[None, :, :]).sum(axis=2)
        dist = mismatch.sum(axis=2) / np.maximum(n_valid, 1)
        out[sl] = np.where(n_valid > 0, dist, 1.0)
        print(json.dumps({"event": "hap_dist", "start": start, "n": n, "sites": int(mat.shape[1])}), flush=True)
    np.fill_diagonal(out, 0.0)
    return out


def individual_pair_dist(hap_dist: np.ndarray, haplotypes: list[str]) -> tuple[np.ndarray, list[str]]:
    people = human_m2.unique_individuals(haplotypes)
    groups: dict[str, list[int]] = defaultdict(list)
    for i, name in enumerate(haplotypes):
        groups[human_m2.individual_of(name)].append(i)
    n = len(people)
    dist = np.ones((n, n), dtype=np.float64)
    for i, a in enumerate(people):
        for j, b in enumerate(people):
            if i == j:
                dist[i, j] = 0.0
                continue
            pairs = [hap_dist[p, q] for p in groups[a] for q in groups[b]]
            dist[i, j] = float(min(pairs)) if pairs else 1.0
    return dist, people


def relatedness_report(dist: np.ndarray, people: list[str], folds: dict[str, int]) -> dict:
    n = dist.shape[0]
    nearest = []
    pair_vals = []
    nearest_who = []
    for i in range(n):
        row = dist[i].copy()
        row[i] = np.inf
        j = int(np.argmin(row))
        nearest.append(float(row[j]))
        nearest_who.append(people[j])
        for j in range(i + 1, n):
            pair_vals.append(float(dist[i, j]))
    nearest_arr = np.array(nearest, dtype=float)
    pair_arr = np.array(pair_vals, dtype=float)
    median_nn = float(np.median(nearest_arr))
    p1 = float(np.percentile(pair_arr, 1.0)) if pair_arr.size else 1.0
    cutoff = float(min(p1, 0.5 * median_nn)) if median_nn > 0 else p1
    pairs = []
    for i in range(n):
        for j in range(i + 1, n):
            d = float(dist[i, j])
            if d <= cutoff:
                a, b = people[i], people[j]
                fa, fb = folds.get(a), folds.get(b)
                pairs.append(
                    {
                        "a": a,
                        "b": b,
                        "dist": d,
                        "fold_a": fa,
                        "fold_b": fb,
                        "split_across_folds": bool(fa is not None and fb is not None and fa != fb),
                    }
                )
    pairs.sort(key=lambda item: item["dist"])
    split_n = sum(1 for item in pairs if item["split_across_folds"])
    return {
        "n_individuals": n,
        "nearest_median": median_nn,
        "nearest_p5": float(np.percentile(nearest_arr, 5)) if nearest_arr.size else None,
        "nearest_p50": median_nn,
        "pair_p1": p1,
        "cutoff": cutoff,
        "cutoff_rule": "min(1st percentile of pairwise min-hap Hamming fraction, 0.5 * median nearest-individual distance)",
        "n_flagged_pairs": len(pairs),
        "n_split_across_folds": split_n,
        "closest": pairs[:12],
        "flagged_pairs": pairs,
    }


def constrain_folds(folds: dict[str, int], pairs: list[dict]) -> dict[str, int]:
    parent = {name: name for name in folds}

    def find(name: str) -> str:
        while parent[name] != name:
            parent[name] = parent[parent[name]]
            name = parent[name]
        return name

    for item in pairs:
        a, b = item["a"], item["b"]
        if a not in parent or b not in parent:
            continue
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra
    out = {}
    for name, fold in folds.items():
        root = find(name)
        out[name] = folds[root]
    return out


def attention_with_conf(train: np.ndarray, query: np.ndarray, mask: np.ndarray, dist: np.ndarray, tau: float) -> tuple[np.ndarray, np.ndarray]:
    logits = -dist / max(float(tau), 1e-6)
    logits = logits - logits.max(axis=1, keepdims=True)
    weight = np.exp(logits)
    weight = weight / np.maximum(weight.sum(axis=1, keepdims=True), 1e-12)
    n_query, n_site = query.shape
    hat = np.full((n_query, n_site), human_m2.MISSING, dtype=np.int16)
    conf = np.zeros((n_query, n_site), dtype=np.float32)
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
        mass = np.where(scores >= 0, scores, 0.0)
        total = mass.sum(axis=1)
        win = np.clip(hat[:, site], 0, max_allele)
        conf[:, site] = np.where(total > 0, mass[np.arange(n_query), win] / np.maximum(total, 1e-12), 0.0)
        conf[empty, site] = 0.0
    return hat, conf


def run_split(mat: np.ndarray, hap_fold: np.ndarray, blocks: np.ndarray, cfg: dict, tau: float, store_oof: bool) -> dict:
    n_folds = int(cfg["n_folds"])
    bucket: dict[str, list] = defaultdict(list)
    conf_y: list[int] = []
    conf_p: list[float] = []
    conf_ok: list[int] = []
    oof = np.full(mat.shape, human_m2.MISSING, dtype=np.int16) if store_oof else None
    oof_conf = np.zeros(mat.shape, dtype=np.float32) if store_oof else None
    mask_mat = np.zeros(mat.shape, dtype=bool) if store_oof else None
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
            dist = att.pairwise_dist(train, query, mask)
            nn = human_m2.fill_with_majority(human_m2.nearest_batch(train, query, mask), maj)
            hat, conf = attention_with_conf(train, query, mask, dist, tau)
            att_hat = human_m2.fill_with_majority(hat, maj)
            maj_rows = np.repeat(maj[None, :], query.shape[0], axis=0)
            preds = {"majority": maj_rows, "nn": nn, "attention": att_hat}
            for row_i, truth in enumerate(query):
                for name, pred in preds.items():
                    scored = human_m2.score_sites(truth, pred[row_i], freqs, mask)
                    if scored.get("accuracy") is not None:
                        bucket[name].append(scored)
                take = mask & (truth >= 0)
                if np.any(take):
                    conf_y.extend(truth[take].tolist())
                    conf_p.extend(conf[row_i, take].tolist())
                    conf_ok.extend((truth[take] == att_hat[row_i, take]).astype(int).tolist())
            if store_oof:
                assert oof is not None and oof_conf is not None and mask_mat is not None
                oof[np.ix_(test_i, np.where(mask)[0])] = att_hat[:, mask]
                oof_conf[np.ix_(test_i, np.where(mask)[0])] = conf[:, mask]
                mask_mat[np.ix_(test_i, np.where(mask)[0])] = True
        print(json.dumps({"event": "fold", "fold": fold, "test": int(test_i.size)}), flush=True)
    rng = np.random.default_rng(human_m2.load_config()["seed"])
    summary = {name: human_m2.summarize_method(rows, rng) for name, rows in bucket.items()}
    paired_nn = human_m2.paired_against_majority({"majority": bucket.get("nn") or [], "attention": bucket.get("attention") or []}, rng).get("attention")
    paired_maj = human_m2.paired_against_majority({"majority": bucket.get("majority") or [], "attention": bucket.get("attention") or []}, rng).get("attention")
    return {
        "summary": summary,
        "paired_vs_nn": paired_nn,
        "paired_vs_majority": paired_maj,
        "conf_y": np.asarray(conf_y, dtype=int),
        "conf_p": np.asarray(conf_p, dtype=float),
        "conf_ok": np.asarray(conf_ok, dtype=int),
        "oof": oof,
        "oof_conf": oof_conf,
        "mask_mat": mask_mat,
        "n_test_folds": n_folds,
    }


def reliability(ok: np.ndarray, p: np.ndarray) -> dict:
    if ok.size == 0:
        return {"bins": [], "n": 0}
    edges = np.linspace(0, 1, N_RELIABILITY + 1)
    bins = []
    for i in range(N_RELIABILITY):
        if i == N_RELIABILITY - 1:
            take = (p >= edges[i]) & (p <= edges[i + 1])
        else:
            take = (p >= edges[i]) & (p < edges[i + 1])
        n = int(take.sum())
        bins.append(
            {
                "lo": float(edges[i]),
                "hi": float(edges[i + 1]),
                "n": n,
                "mean_conf": float(p[take].mean()) if n else None,
                "accuracy": float(ok[take].mean()) if n else None,
            }
        )
    return {"bins": bins, "n": int(ok.size), "mean_conf": float(p.mean()) if p.size else None, "accuracy": float(ok.mean()) if ok.size else None}


def threshold_table(ok: np.ndarray, p: np.ndarray) -> list[dict]:
    rows = []
    for thr in CONF_THRESHOLDS:
        take = p >= thr
        n = int(take.sum())
        rows.append({"threshold": thr, "n": n, "frac": float(n / p.size) if p.size else 0.0, "accuracy": float(ok[take].mean()) if n else None})
    return rows


def collapse_conf(conf: np.ndarray, mask_mat: np.ndarray, sites: list[dict], bubble_ids: list[str]) -> list[list[float]]:
    by_id = {bubble_id: [] for bubble_id in bubble_ids}
    for j, site in enumerate(sites):
        for bubble_id in site.get("bubble_ids") or []:
            if bubble_id in by_id:
                by_id[bubble_id].append(j)
    rows = []
    for i in range(conf.shape[0]):
        vals = []
        for bubble_id in bubble_ids:
            cols = [j for j in by_id[bubble_id] if mask_mat[i, j]]
            if not cols:
                vals.append(0.0)
            else:
                vals.append(float(np.mean(conf[i, cols])))
        rows.append(vals)
    return rows


def tau_inner(mat: np.ndarray, hap_fold: np.ndarray, haplotypes: list[str], blocks: np.ndarray, cfg: dict, seed: int) -> dict:
    """Inner-train tau grid on outer-train of fold 0 only. Test haplotypes unused."""
    train_i, _test_i = human_m2.fold_indices(hap_fold, 0)
    if train_i.size == 0:
        return {"grid": [], "chosen": None, "selection": "skipped; empty train"}
    train_names = [haplotypes[int(i)] for i in train_i]
    individuals = human_m2.unique_individuals(train_names)
    inner_map = human_m2.individual_folds(individuals, min(3, max(2, len(individuals))), seed + 17)
    inner_hap = human_m2.hap_folds(train_names, inner_map)
    inner_train_rel, inner_val_rel = human_m2.fold_indices(inner_hap, 0)
    if inner_train_rel.size == 0 or inner_val_rel.size == 0:
        return {"grid": [], "chosen": None, "selection": "skipped; empty inner split"}
    train = mat[train_i[inner_train_rel]]
    query = mat[train_i[inner_val_rel]]
    maj = human_m2.majority_row(train)
    freqs = human_m2.allele_frequency(train)
    acc_by_tau: dict[float, list[float]] = {float(tau): [] for tau in TAU_GRID}
    for block in range(int(cfg["n_site_blocks"])):
        mask = blocks == block
        if not np.any(mask):
            continue
        dist = att.pairwise_dist(train, query, mask)
        for tau in TAU_GRID:
            acc_by_tau[float(tau)].extend(att._score_attention(train, query, mask, dist, float(tau), maj, freqs))
    grid = []
    best_tau = float(TAU_GRID[0])
    best_mean = -1.0
    for tau in TAU_GRID:
        accs = acc_by_tau[float(tau)]
        mean = float(np.mean(accs)) if accs else None
        grid.append({"tau": tau, "accuracy_mean": mean, "n": len(accs)})
        if mean is not None and mean > best_mean:
            best_mean = mean
            best_tau = float(tau)
    return {
        "grid": grid,
        "chosen": best_tau,
        "accuracy_mean": None if best_mean < 0 else best_mean,
        "selection": "inner-individual split of outer-train fold 0; test haplotypes unused",
    }


def extract_bins(attention_doc: dict) -> dict:
    per_window = attention_doc.get("per_window") or {}
    out = {}
    for wid, methods in per_window.items():
        out[wid] = {}
        for name in ("majority", "nn", "attention"):
            bins = ((methods.get(name) or {}).get("bins")) or {}
            out[wid][name] = {
                key: {"mean": (bins.get(key) or {}).get("mean"), "n_scored": (bins.get(key) or {}).get("n_scored")}
                for key in ("rare", "mid", "common")
            }
    pooled = attention_doc.get("site_block") or {}
    out["pooled"] = {}
    for name in ("majority", "nn", "attention"):
        bins = ((pooled.get(name) or {}).get("bins")) or {}
        out["pooled"][name] = {
            key: {"mean": (bins.get(key) or {}).get("mean"), "n_scored": (bins.get(key) or {}).get("n_scored")}
            for key in ("rare", "mid", "common")
        }
    return out


def write_previews(region_id: str, doc: dict, oof: np.ndarray, conf: np.ndarray, mask_mat: np.ndarray) -> dict:
    preview = human_m2.window_preview(doc, oof, mask_mat, "attention")
    preview["bubble_confidence"] = collapse_conf(conf, mask_mat, doc["sites"], doc["bubble_ids"])
    preview["confidence_note"] = "Softmax haplotype-weight mass on the winning allele at held-out sites; bubble value is the mean over masked sites in the bubble."
    preview["method"] = "attention"
    human_m2.dump_json(ROOT / "results" / region_id / "m2_preview.json", preview)
    public = {key: preview[key] for key in (
        "region_id", "generated_by", "method", "note", "haplotypes", "bubble_ids",
        "bubble_observed", "bubble_predicted", "masked_bubble", "bubble_confidence", "confidence_note",
    )}
    human_m2.dump_json(ROOT / "web" / "public" / "regions" / f"{region_id}.m2.json", public)
    return {"region_id": region_id, "method": "attention", "imputed_cells": int(preview["imputed_cells"])}


def write_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m2.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M2\n"
    rel = payload.get("relatedness") or {}
    pooled_rel = rel.get("pooled") or {}
    constrained = payload.get("relatedness_constrained") or {}
    pooled_c = constrained.get("pooled") or {}
    conf = payload.get("confidence") or {}
    bins = payload.get("bins_per_window") or {}
    tau = payload.get("tau_sensitivity") or {}
    isolation = payload.get("test_fold_isolation") or {}
    claim = payload.get("claim") or {}
    rare = ((bins.get("pooled") or {}).get("attention") or {}).get("rare") or {}
    rare_nn = ((bins.get("pooled") or {}).get("nn") or {}).get("rare") or {}
    lines = [
        CARD_MARK,
        "",
        "审计由 pipeline/human_m2_audit.py 写入 results/models/human_m2_audit.json。原部署数字仍在 human_m2_attention.json。",
        (
            f"近亲：合池标出 {pooled_rel.get('n_flagged_pairs')} 对（切分到不同折 {pooled_rel.get('n_split_across_folds')}）。"
            f"距离阈值 {pooled_rel.get('cutoff')}（最近邻中位 {pooled_rel.get('nearest_median')}）。"
            f"强制同折后注意力 {((pooled_c.get('attention') or {}).get('mean'))} vs NN {((pooled_c.get('nn') or {}).get('mean'))}，"
            f"差 {((constrained.get('paired_vs_nn') or {}).get('mean'))}（{(constrained.get('paired_vs_nn') or {}).get('ci')}）。"
        ),
        (
            f"稀有箱合池注意力 {rare.get('mean')}（n_scored {rare.get('n_scored')}），NN {rare_nn.get('mean')}。"
            f"分窗见 json bins_per_window。"
        ),
        (
            f"置信度=获胜等位的 softmax 质量。Brier/可靠性见 json。阈值表 n={conf.get('n')}，"
            f"整体准确率 {conf.get('accuracy')}，均置信 {conf.get('mean_conf')}。"
        ),
        (
            f"tau 在 C4 内层交叉验证选定（锁定 {payload.get('tau_locked')}），其它窗只做内层敏感性，不在测试折上重选。"
            f"各窗内层最优见 results/models/human_m2_audit.json 的 tau_sensitivity。"
        ),
        (
            f"测试折：{isolation.get('note')}。"
            f"原部署声明仍有效={'是' if claim.get('original_deploy_still_valid') else '否'}。"
            f"{claim.get('note')}"
        ),
        "",
    ]
    text = existing
    if CARD_MARK in text:
        before, rest = text.split(CARD_MARK, 1)
        nxt = rest.find("\n## ")
        after = rest[nxt:] if nxt >= 0 else ""
        text = before.rstrip() + "\n\n" + "\n".join(lines).rstrip() + ("\n" + after if after else "\n")
    else:
        text = text.rstrip() + "\n\n" + "\n".join(lines)
    path.write_text(text, encoding="utf-8")


def main() -> None:
    cfg = human_m2.load_config()
    seed = int(cfg["seed"])
    rng = np.random.default_rng(seed)
    windows = [item["id"] if isinstance(item, dict) else str(item) for item in cfg["windows"]]
    att_doc = json.loads(att.OUT.read_text(encoding="utf-8")) if att.OUT.is_file() else {}
    tau = float((att_doc.get("tau") or {}).get("chosen") or 0.002)
    bins = extract_bins(att_doc)
    related_all = {}
    constrained_pool: dict[str, list] = defaultdict(list)
    orig_conf_ok = []
    orig_conf_p = []
    preview_rows = []
    tau_per_window = {}
    split_pairs_total = 0
    flagged_total = 0
    nearest_medians = []
    for region_id in windows:
        print(json.dumps({"event": "window", "id": region_id, "tau": tau}), flush=True)
        doc = human_m2.load_window(region_id)
        mat = human_m2.encode_calls(doc["calls"])
        haplotypes = doc["haplotypes"]
        people = human_m2.unique_individuals(haplotypes)
        folds = human_m2.individual_folds(people, int(cfg["n_folds"]), seed)
        hap_fold = human_m2.hap_folds(haplotypes, folds)
        blocks = human_m2.site_blocks(mat.shape[1], int(cfg["n_site_blocks"]))
        hap_d = hap_frac_dist(mat)
        ind_d, order = individual_pair_dist(hap_d, haplotypes)
        rel = relatedness_report(ind_d, order, folds)
        related_all[region_id] = {key: rel[key] for key in rel if key != "flagged_pairs"}
        related_all[region_id]["n_flagged_pairs"] = rel["n_flagged_pairs"]
        split_pairs_total += rel["n_split_across_folds"]
        flagged_total += rel["n_flagged_pairs"]
        nearest_medians.append(rel["nearest_median"])
        tau_per_window[region_id] = tau_inner(mat, hap_fold, haplotypes, blocks, cfg, seed)
        tau_per_window[region_id]["window"] = region_id
        orig = run_split(mat, hap_fold, blocks, cfg, tau, store_oof=True)
        orig_conf_ok.append(orig["conf_ok"])
        orig_conf_p.append(orig["conf_p"])
        if orig["oof"] is not None and att_doc.get("deployed_on_figure") == "attention":
            preview_rows.append(write_previews(region_id, doc, orig["oof"], orig["oof_conf"], orig["mask_mat"]))
        constrained = constrain_folds(folds, rel.get("flagged_pairs") or [])
        hap_c = human_m2.hap_folds(haplotypes, constrained)
        cons = run_split(mat, hap_c, blocks, cfg, tau, store_oof=False)
        related_all[region_id]["constrained_fold_counts"] = {str(k): int((np.array(list(constrained.values())) == k).sum()) for k in range(int(cfg["n_folds"]))}
        related_all[region_id]["constrained_summary"] = cons["summary"]
        related_all[region_id]["constrained_paired_vs_nn"] = cons["paired_vs_nn"]
        for name, rows in (("attention", cons["summary"]),):
            _ = name
        for method in ("majority", "nn", "attention"):
            row = cons["summary"].get(method) or {}
            if row.get("mean") is not None:
                constrained_pool[method].append(row)
        print(json.dumps({"event": "window_done", "id": region_id, "flagged": rel["n_flagged_pairs"], "split": rel["n_split_across_folds"]}), flush=True)
    ok = np.concatenate(orig_conf_ok) if orig_conf_ok else np.array([], dtype=int)
    p = np.concatenate(orig_conf_p) if orig_conf_p else np.array([], dtype=float)
    rel_bins = reliability(ok, p)
    thr = threshold_table(ok, p)
    cons_summary = {}
    for method, rows in constrained_pool.items():
        means = [row["mean"] for row in rows if row.get("mean") is not None]
        cons_summary[method] = {"mean": float(np.mean(means)) if means else None, "n_windows": len(means), "per_window": rows}
    att_m = cons_summary.get("attention", {}).get("mean")
    nn_m = cons_summary.get("nn", {}).get("mean")
    maj_m = cons_summary.get("majority", {}).get("mean")
    cons_deltas = []
    cons_ci = None
    for wid, row in related_all.items():
        paired = row.get("constrained_paired_vs_nn") or {}
        if paired.get("mean") is not None:
            cons_deltas.append(paired)
    if cons_deltas:
        cons_ci = {
            "mean": float(np.mean([item["mean"] for item in cons_deltas])),
            "ci": [
                float(np.min([(item.get("ci") or [None, None])[0] or 0 for item in cons_deltas])),
                float(np.max([(item.get("ci") or [None, None])[1] or 0 for item in cons_deltas])),
            ],
            "n": len(cons_deltas),
            "note": "Per-window paired attention−NN after forcing flagged near-relatives into the same fold; ci span is min-lo/max-hi across windows, not a new bootstrap.",
        }
    orig_beats = bool(att_doc.get("beats_nn_and_majority"))
    cons_beats = bool(att_m is not None and nn_m is not None and maj_m is not None and att_m > nn_m and att_m > maj_m)
    isolation = {
        "tau_selection": (att_doc.get("tau") or {}).get("selection"),
        "tau_window": (att_doc.get("tau") or {}).get("window"),
        "rho_select_window": cfg.get("rho_select_window"),
        "test_metrics_file": "results/models/human_m2_attention.json site_block / per_window",
        "note": (
            "Tau was chosen by nested inner-individual CV on C4 outer-train haplotypes; "
            "outer test haplotypes of a given C4 fold were not scored in that fold's inner loop. "
            "The single locked tau is then applied once to all windows' test folds. "
            "This audit's per-window tau grid uses the same inner-train protocol and does not retune on test. "
            "Site-block test metrics are a single evaluation, not a selection loop."
        ),
        "c4_individuals_in_other_outer_inner_val": (
            "A global tau pooled over all C4 outer-train inner-vals means each C4 individual "
            "influences tau when they sit in another fold's training panel. Test labels of a fold "
            "are not used. Mild selection dependence, not label leakage."
        ),
    }
    original_valid = orig_beats
    invalidated = False
    claim_note = "Original leave-individual-out split still satisfies the deploy rule in human_m2_attention.json."
    if orig_beats and not cons_beats:
        invalidated = False
        claim_note = (
            "Relatedness-constrained folds make attention no longer beat NN on the pooled window means. "
            "That is a robustness finding. The original random individual split still meets the deploy rule; "
            "this script does not rewrite models.json. Treat the original gain as possibly inflated by near-relatives."
        )
    payload = {
        "generated_by": "pipeline/human_m2_audit.py",
        "generated_at": utc_now(),
        "tau_locked": tau,
        "relatedness": {
            "per_window": related_all,
            "pooled": {
                "n_flagged_pairs": flagged_total,
                "n_split_across_folds": split_pairs_total,
                "nearest_median": float(np.mean(nearest_medians)) if nearest_medians else None,
                "cutoff": (related_all.get(windows[0]) or {}).get("cutoff") if windows else None,
            },
        },
        "relatedness_constrained": {
            "pooled": cons_summary,
            "paired_vs_nn": cons_ci,
            "beats_nn_and_majority": cons_beats,
        },
        "bins_per_window": bins,
        "confidence": {
            **rel_bins,
            "thresholds": thr,
            "definition": "softmax haplotype-weight mass on the winning allele",
        },
        "previews": preview_rows,
        "tau_sensitivity": {"per_window": tau_per_window, "locked": tau, "selection_window": (att_doc.get("tau") or {}).get("window")},
        "test_fold_isolation": isolation,
        "claim": {
            "original_deploy_still_valid": original_valid,
            "relatedness_would_deploy": cons_beats,
            "invalidated": invalidated,
            "note": claim_note,
        },
        "note": (
            "Wave VCF haplotypes of the same Minigraph-Cactus graph. "
            "Relatedness uses min haplotype-pair Hamming fraction over all sites. "
            "UI predicted cells are rewritten to attention OOF plus confidence when attention is the deployed method."
        ),
    }
    dump(OUT, payload)
    compact = {
        "generated_by": payload["generated_by"],
        "tau_locked": tau,
        "n_flagged_pairs": flagged_total,
        "n_split_across_folds": split_pairs_total,
        "constrained_attention": att_m,
        "constrained_nn": nn_m,
        "constrained_beats": cons_beats,
        "rare_attention": ((bins.get("pooled") or {}).get("attention") or {}).get("rare"),
        "rare_nn": ((bins.get("pooled") or {}).get("nn") or {}).get("rare"),
        "mean_conf": rel_bins.get("mean_conf"),
        "conf_accuracy": rel_bins.get("accuracy"),
        "conf_n": rel_bins.get("n"),
        "conf_thr_0_9_acc": next((row.get("accuracy") for row in thr if row.get("threshold") == 0.9), None),
        "conf_thr_0_9_n": next((row.get("n") for row in thr if row.get("threshold") == 0.9), None),
        "original_deploy_still_valid": original_valid,
        "previews": preview_rows,
        "note": claim_note,
    }
    dump(PUBLIC, compact)
    write_card(payload)
    print(json.dumps(compact, indent=2), flush=True)


if __name__ == "__main__":
    main()
