"""Rare-site hybrid for human M2: attention on common/mid, NN on rare.

Rare is decided from TRAIN-fold alt-allele frequency only (never test truth).
The alt-AF threshold is chosen by nested inner-individual CV on C4 train
folds. Hybrid replaces deployed attention only if it beats attention and NN
with a positive paired CI and does not lose on any frequency bin.
"""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

import numpy as np

import human_m2
import human_m2_attention as att_mod

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m2_hybrid.json"
PUBLIC = ROOT / "web" / "public" / "human_m2_hybrid.json"
AF_GRID = (0.005, 0.01, 0.02, 0.05)
INNER_FOLDS = 3
RARE_METHOD = "nn"
CARD_MARK = "### 稀有位点混合"


def rare_by_alt_af(freqs: list[dict[int, float]], threshold: float) -> np.ndarray:
    """True where 0 < train-fold alt-allele frequency < threshold.

    Alt-allele frequency is 1 minus the majority allele frequency on the
    training haplotypes. Test haplotypes are not used.
    """
    flags = np.zeros(len(freqs), dtype=bool)
    for j, freq in enumerate(freqs):
        alt = human_m2.site_maf(freq)
        flags[j] = 0.0 < alt < float(threshold)
    return flags


def blend_hybrid(attention: np.ndarray, rare_pred: np.ndarray, rare: np.ndarray) -> np.ndarray:
    out = attention.copy()
    if np.any(rare):
        out[:, rare] = rare_pred[:, rare]
    return out


def locked_tau() -> float:
    if att_mod.OUT.is_file():
        doc = json.loads(att_mod.OUT.read_text(encoding="utf-8"))
        chosen = (doc.get("tau") or {}).get("chosen")
        if chosen is not None:
            return float(chosen)
    return 0.002


def _score_hybrid(
    train: np.ndarray,
    query: np.ndarray,
    mask: np.ndarray,
    dist: np.ndarray,
    tau: float,
    maj: np.ndarray,
    freqs: list[dict[int, float]],
    rare: np.ndarray,
) -> list[float]:
    nn = human_m2.fill_with_majority(human_m2.nearest_batch(train, query, mask), maj)
    attention = human_m2.fill_with_majority(
        att_mod.attention_from_dist(train, query, mask, dist, tau), maj
    )
    hat = blend_hybrid(attention, nn, rare)
    accs: list[float] = []
    for row_i, truth in enumerate(query):
        acc = human_m2.score_sites(truth, hat[row_i], freqs, mask)["accuracy"]
        if acc is not None:
            accs.append(float(acc))
    return accs


def choose_threshold(
    mat: np.ndarray,
    hap_fold: np.ndarray,
    haplotypes: list[str],
    blocks: np.ndarray,
    cfg: dict,
    seed: int,
    tau: float,
) -> dict:
    """Pick alt-AF cut on C4 by nested inner-individual CV. Outer test unused."""
    n_outer = int(cfg["n_folds"])
    n_blocks = int(cfg["n_site_blocks"])
    acc_by_cut: dict[float, list[float]] = {float(cut): [] for cut in AF_GRID}
    for outer in range(n_outer):
        train_i, _test_i = human_m2.fold_indices(hap_fold, outer)
        if train_i.size == 0:
            continue
        train_names = [haplotypes[int(i)] for i in train_i]
        individuals = human_m2.unique_individuals(train_names)
        n_inner = min(INNER_FOLDS, len(individuals))
        if n_inner < 2:
            continue
        inner_map = human_m2.individual_folds(individuals, n_inner, seed + 47 * (outer + 1))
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
                dist = att_mod.pairwise_dist(train, query, mask)
                for cut in AF_GRID:
                    rare = rare_by_alt_af(freqs, cut)
                    acc_by_cut[float(cut)].extend(
                        _score_hybrid(train, query, mask, dist, tau, maj, freqs, rare)
                    )
        print(
            json.dumps({"event": "threshold_outer", "outer": outer, "train": int(train_i.size), "n_inner": n_inner}),
            flush=True,
        )
    grid = []
    best_cut = float(AF_GRID[0])
    best_mean = -1.0
    for cut in AF_GRID:
        accs = acc_by_cut[float(cut)]
        mean = float(np.mean(accs)) if accs else None
        grid.append({"alt_af_threshold": cut, "accuracy_mean": mean, "n": len(accs)})
        print(
            json.dumps({"event": "threshold", "alt_af_threshold": cut, "accuracy_mean": mean, "n": len(accs)}),
            flush=True,
        )
        if mean is not None and mean > best_mean:
            best_mean = mean
            best_cut = float(cut)
    return {
        "grid": grid,
        "chosen": best_cut,
        "accuracy_mean": None if best_mean < 0 else best_mean,
        "n_inner_folds": INNER_FOLDS,
        "rare_method": RARE_METHOD,
        "selection": (
            "nested inner-individual CV on C4 outer-train haplotypes; "
            "outer test unused; rare = train-fold alt-allele frequency below cut"
        ),
    }


def run_window(
    mat: np.ndarray,
    hap_fold: np.ndarray,
    blocks: np.ndarray,
    cfg: dict,
    tau: float,
    cut: float,
) -> dict[str, list]:
    n_folds = int(cfg["n_folds"])
    bucket: dict[str, list] = defaultdict(list)
    for fold in range(n_folds):
        train_i, test_i = human_m2.fold_indices(hap_fold, fold)
        train = mat[train_i]
        query = mat[test_i]
        maj = human_m2.majority_row(train)
        freqs = human_m2.allele_frequency(train)
        rare = rare_by_alt_af(freqs, cut)
        for block in range(int(cfg["n_site_blocks"])):
            mask = blocks == block
            if not np.any(mask):
                continue
            nn = human_m2.fill_with_majority(human_m2.nearest_batch(train, query, mask), maj)
            attention = human_m2.fill_with_majority(att_mod.attention_batch(train, query, mask, tau), maj)
            hybrid = blend_hybrid(attention, nn, rare)
            maj_rows = np.repeat(maj[None, :], query.shape[0], axis=0)
            preds = {"majority": maj_rows, "nn": nn, "attention": attention, "hybrid": hybrid}
            for row_i, truth in enumerate(query):
                for name, hat in preds.items():
                    scored = human_m2.score_sites(truth, hat[row_i], freqs, mask)
                    if scored.get("accuracy") is not None:
                        bucket[name].append(scored)
        print(json.dumps({"event": "fold", "fold": fold, "test": int(test_i.size), "n_rare_sites": int(rare.sum())}), flush=True)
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


def bin_means(summary: dict) -> dict[str, float | None]:
    out: dict[str, float | None] = {}
    for name in human_m2.BINS:
        out[name] = ((summary.get("bins") or {}).get(name) or {}).get("mean")
    return out


def no_bin_loss(hybrid: dict, attention: dict, nn: dict) -> tuple[bool, dict]:
    rows = {}
    ok = True
    h_bins = bin_means(hybrid)
    a_bins = bin_means(attention)
    n_bins = bin_means(nn)
    for name in human_m2.BINS:
        h = h_bins[name]
        a = a_bins[name]
        n = n_bins[name]
        lose_att = h is not None and a is not None and h < a
        lose_nn = h is not None and n is not None and h < n
        rows[name] = {
            "hybrid": h,
            "attention": a,
            "nn": n,
            "lose_vs_attention": lose_att,
            "lose_vs_nn": lose_nn,
        }
        if lose_att or lose_nn:
            ok = False
    return ok, rows


def deploy_rule(hybrid_mean, att_mean, nn_mean, vs_att: dict, vs_nn: dict, bins_ok: bool) -> dict:
    ci_att = vs_att.get("ci")
    ci_nn = vs_nn.get("ci")
    pos_att = bool(ci_att and ci_att[0] > 0)
    pos_nn = bool(ci_nn and ci_nn[0] > 0)
    beats = (
        hybrid_mean is not None
        and att_mean is not None
        and nn_mean is not None
        and hybrid_mean > att_mean
        and hybrid_mean > nn_mean
        and pos_att
        and pos_nn
        and vs_att.get("excludes_zero")
        and vs_nn.get("excludes_zero")
    )
    deploy = bool(beats and bins_ok)
    return {
        "beats_attention_and_nn": beats,
        "ci_positive_vs_attention": pos_att,
        "ci_positive_vs_nn": pos_nn,
        "no_bin_loss": bins_ok,
        "deploy": deploy,
        "deployed_on_figure": "hybrid" if deploy else "attention",
    }


def write_hybrid_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m2.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M2\n"
    site = payload.get("site_block") or {}
    hybrid = site.get("hybrid") or {}
    attention = site.get("attention") or {}
    nn = site.get("nn") or {}
    majority = site.get("majority") or {}
    rule = payload.get("deploy_rule") or {}
    paired = payload.get("paired") or {}
    sweep = payload.get("threshold") or {}
    bins = hybrid.get("bins") or {}
    att_bins = attention.get("bins") or {}
    nn_bins = nn.get("bins") or {}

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
        "混合由 pipeline/human_m2_hybrid.py 写入 results/models/human_m2_hybrid.json。稀有位点由训练折 alt-allele 频率判定，不用测试真值。阈值只在 C4 训练折内层交叉验证上选。稀有位点用最近邻，其余用注意力。",
        f"阈值网格 {list(AF_GRID)}，选定 {sweep.get('chosen')}，内层准确率 {sweep.get('accuracy_mean')}。稀有方法 {RARE_METHOD}。tau={payload.get('tau')}（注意力锁定，不重选）。",
        (
            f"合池 hybrid {fmt(hybrid)} / attention {fmt(attention)} / nn {fmt(nn)} / majority {fmt(majority)}。"
            f"评分位点 {hybrid.get('n_scored')}。"
        ),
        (
            f"配对 hybrid−attention {fmt(paired.get('hybrid_minus_attention') or {})}{ci_text(paired.get('hybrid_minus_attention') or {})}；"
            f"hybrid−nn {fmt(paired.get('hybrid_minus_nn') or {})}{ci_text(paired.get('hybrid_minus_nn') or {})}。"
        ),
    ]
    for name in human_m2.BINS:
        h = bins.get(name) or {}
        a = att_bins.get(name) or {}
        n = nn_bins.get(name) or {}
        lines.append(
            f"- {name}: hybrid {h.get('mean')}（n={h.get('n_scored')}），attention {a.get('mean')}，nn {n.get('mean')}"
        )
    lines.append(
        f"超过注意力和最近邻且区间不含 0={'是' if rule.get('beats_attention_and_nn') else '否'}。"
        f"各箱不掉点={'是' if rule.get('no_bin_loss') else '否'}。"
        f"部署={rule.get('deployed_on_figure')}。"
        f"{payload.get('note') or ''}"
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
        # Keep the M2 audit heading if this split landed on it.
        text = before.rstrip() + "\n\n" + "\n".join(lines).rstrip() + ("\n" + after if after else "\n")
    else:
        audit = "## M2 审计"
        if audit in text:
            before, rest = text.split(audit, 1)
            text = before.rstrip() + "\n\n" + "\n".join(lines).rstrip() + "\n\n" + audit + rest
        else:
            text = text.rstrip() + "\n\n" + "\n".join(lines)
    path.write_text(text, encoding="utf-8")


def main() -> None:
    cfg = human_m2.load_config()
    seed = int(cfg["seed"])
    rng = np.random.default_rng(seed)
    windows = [item["id"] if isinstance(item, dict) else str(item) for item in cfg["windows"]]
    select_id = str(cfg.get("rho_select_window") or windows[0])
    tau = locked_tau()
    thresh = {"window": select_id, "grid": [], "chosen": AF_GRID[-1], "rare_method": RARE_METHOD}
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
            thresh = choose_threshold(mat, hap_fold, haplotypes, blocks, cfg, seed, tau)
            thresh["window"] = select_id
        cut = float(thresh["chosen"])
        print(
            json.dumps(
                {
                    "event": "window",
                    "id": region_id,
                    "tau": tau,
                    "alt_af_threshold": cut,
                    "n_hap": int(mat.shape[0]),
                    "n_site": int(mat.shape[1]),
                }
            ),
            flush=True,
        )
        bucket = run_window(mat, hap_fold, blocks, cfg, tau, cut)
        per_window[region_id] = {name: human_m2.summarize_method(rows, rng) for name, rows in bucket.items()}
        for name, rows in bucket.items():
            pooled[name].extend(rows)
    site_block = {name: human_m2.summarize_method(rows, rng) for name, rows in pooled.items()}
    vs_att = paired_delta(pooled.get("hybrid") or [], pooled.get("attention") or [], rng)
    vs_nn = paired_delta(pooled.get("hybrid") or [], pooled.get("nn") or [], rng)
    vs_maj = paired_delta(pooled.get("hybrid") or [], pooled.get("majority") or [], rng)
    bin_paired = {}
    for name in human_m2.BINS:
        bin_paired[name] = {
            "hybrid_minus_attention": paired_bin_delta(pooled.get("hybrid") or [], pooled.get("attention") or [], name, rng),
            "hybrid_minus_nn": paired_bin_delta(pooled.get("hybrid") or [], pooled.get("nn") or [], name, rng),
        }
    bins_ok, bin_cmp = no_bin_loss(site_block.get("hybrid") or {}, site_block.get("attention") or {}, site_block.get("nn") or {})
    hyb_mean = (site_block.get("hybrid") or {}).get("mean")
    att_mean = (site_block.get("attention") or {}).get("mean")
    nn_mean = (site_block.get("nn") or {}).get("mean")
    maj_mean = (site_block.get("majority") or {}).get("mean")
    rule = deploy_rule(hyb_mean, att_mean, nn_mean, vs_att, vs_nn, bins_ok)
    payload = {
        "generated_by": "pipeline/human_m2_hybrid.py",
        "split": "leave-individual-out plus consecutive site blocks",
        "tau": tau,
        "threshold": thresh,
        "rare_method": RARE_METHOD,
        "af_grid": list(AF_GRID),
        "site_block": site_block,
        "per_window": per_window,
        "paired": {
            "hybrid_minus_attention": vs_att,
            "hybrid_minus_nn": vs_nn,
            "hybrid_minus_majority": vs_maj,
        },
        "paired_bins": bin_paired,
        "bin_comparison": bin_cmp,
        "deploy_rule": rule,
        "beats_attention_and_nn": rule["beats_attention_and_nn"],
        "no_bin_loss": rule["no_bin_loss"],
        "deployed_on_figure": rule["deployed_on_figure"],
        "note": (
            "Hybrid uses haplotype attention on sites whose train-fold alt-allele frequency "
            "is at or above the locked threshold, and nearest neighbor on rarer sites. "
            "The threshold is chosen by nested inner-individual CV on C4 train folds only. "
            "It replaces attention only if pooled accuracy beats attention and NN, both paired "
            "CIs exclude 0 on the positive side, and no rare/mid/common bin loses to either method. "
            "Li–Stephens was not retuned here; nn_ls already failed to beat NN."
        ),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    compact = {
        "generated_by": payload["generated_by"],
        "split": payload["split"],
        "tau": tau,
        "threshold": thresh["chosen"],
        "rare_method": RARE_METHOD,
        "hybrid": hyb_mean,
        "attention": att_mean,
        "nn": nn_mean,
        "majority": maj_mean,
        "bins": {
            name: {
                "hybrid": ((site_block.get("hybrid") or {}).get("bins") or {}).get(name, {}).get("mean"),
                "attention": ((site_block.get("attention") or {}).get("bins") or {}).get(name, {}).get("mean"),
                "nn": ((site_block.get("nn") or {}).get("bins") or {}).get(name, {}).get("mean"),
                "majority": ((site_block.get("majority") or {}).get("bins") or {}).get(name, {}).get("mean"),
                "n_scored": ((site_block.get("hybrid") or {}).get("bins") or {}).get(name, {}).get("n_scored"),
            }
            for name in human_m2.BINS
        },
        "paired_vs_attention": compact_paired(vs_att),
        "paired_vs_nn": compact_paired(vs_nn),
        "beats_attention_and_nn": rule["beats_attention_and_nn"],
        "no_bin_loss": rule["no_bin_loss"],
        "deployed_on_figure": rule["deployed_on_figure"],
        "note": payload["note"],
    }
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    write_hybrid_card(payload)
    human_m2.apply_attention_and_write()
    print(
        json.dumps(
            {
                "deploy": rule["deploy"],
                "deployed_on_figure": rule["deployed_on_figure"],
                "hybrid": hyb_mean,
                "attention": att_mean,
                "nn": nn_mean,
                "majority": maj_mean,
                "threshold": thresh["chosen"],
                "paired_vs_attention": compact_paired(vs_att),
                "paired_vs_nn": compact_paired(vs_nn),
                "no_bin_loss": bins_ok,
                "bin_comparison": bin_cmp,
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
