"""HG002 self-recall v2: stronger baselines, type-specific models, ~60 Mb tiles.

Does not use neighbour-recall (wave_density) or cohort-frequency features for
any gate. D features come from UCSC REST tiles already size-verified (sequence,
simpleRepeat, rmsk, genomicSuperDups). GC is from the sequence tile, not a
separate GC track. coverage_m1_train is never opened here.
"""

from __future__ import annotations

import argparse
import json
import pickle
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.metrics import brier_score_loss

from sklearn.metrics import roc_auc_score

import giab_highconf
import hg002_annot
import human_m1_features as feat
import human_m1_hg002 as hg002_base
import human_m1_hg002_expand as expand

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m1_hg002_v2.json"
PUBLIC = ROOT / "web" / "public" / "human_m1_hg002_v2.json"
RAW_GIAB = Path(r"E:\生物信息学\overnight_raw") / "giab"
LABELS_CACHE = RAW_GIAB / "hg002_truth_labels_v2.json"
CARD_MARK = "## HG002 v2"
GROUP_A = expand.GROUP_A
GROUP_D = (
    "ref_homopolymer_run",
    "ref_dinuc_run",
    "gc_50",
    "gc_200",
    "cpg_count_200",
    "ref_low_complexity",
    "in_simple_repeat",
    "simple_period",
    "simple_copies",
    "in_rmsk",
    "rmsk_class",
    "rmsk_family",
    "in_low_complexity",
    "in_segdup",
    "segdup_identity",
)
AD_NAMES = GROUP_A + GROUP_D
BANNED = expand.FREQ_BANNED + expand.BUBBLE_BANNED + ("wave_density_500", "site_density_500", "nearest_truth_distance")
LOG1P = expand.LOG1P_FEATURES | {"simple_period", "simple_copies"}
N_PERM = 5
N_CHROM_BOOT = 200
N_RELIABILITY = 10


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def write_json(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def pick_additional(cfg: dict, bed: dict, covered: set[str]) -> tuple[list[dict], list[dict]]:
    existing = list(cfg.get("expand_regions") or [])
    tile_bp = int(cfg.get("tile_bp") or 1_000_000)
    target = int(cfg.get("max_expand_bp") or 60_000_000)
    have = sum(expand.region_bp(item) for item in existing)
    if have >= target:
        return existing, []
    skip = {str(item["id"]) for item in existing}
    used = {giab_highconf.chrom_key(item["chrom"]) for item in existing}
    need_n = int(np.ceil((target - have) / tile_bp))
    unique = expand.pick_tiles(bed, covered, cfg, n=need_n + 12, skip_ids=skip, unique_chroms=True)
    extra = [item for item in unique if giab_highconf.chrom_key(item["chrom"]) not in used]
    skip |= {str(item["id"]) for item in extra}
    have2 = have + sum(expand.region_bp(item) for item in extra)
    if have2 < target:
        more = expand.pick_tiles(bed, covered, cfg, n=int(np.ceil((target - have2) / tile_bp)), skip_ids=skip, unique_chroms=False)
        extra.extend(more)
    chosen = existing + extra
    bp = sum(expand.region_bp(item) for item in chosen)
    while bp > target and extra:
        extra.pop()
        chosen = existing + extra
        bp = sum(expand.region_bp(item) for item in chosen)
    compact = [
        {"id": item["id"], "chrom": item["chrom"], "start": int(item["start"]), "end": int(item["end"])}
        for item in chosen
    ]
    return compact, extra


def matrix_rows(rows: list[dict], names: tuple[str, ...]) -> tuple[np.ndarray, np.ndarray]:
    x = []
    y = []
    for row in rows:
        values = []
        for name in names:
            if name == "log_ref_len":
                values.append(np.log1p(row["ref_len"]))
            elif name == "log_alt_len":
                values.append(np.log1p(row["alt_len"]))
            elif name == "log_span":
                values.append(np.log1p(row["span"]))
            elif name in LOG1P:
                values.append(np.log1p(row.get(name) or 0))
            else:
                values.append(float(row.get(name) or 0))
        x.append(values)
        y.append(int(row["y"]))
    return np.asarray(x, dtype=float), np.asarray(y, dtype=int)


def rule_scores(rows: list[dict]) -> dict[str, np.ndarray]:
    n = len(rows)
    repeat = np.zeros(n)
    homo = np.zeros(n)
    indel = np.zeros(n)
    for i, row in enumerate(rows):
        repeat[i] = float(int(row.get("in_simple_repeat") or 0) or int(row.get("in_rmsk") or 0) or int(row.get("in_segdup") or 0))
        homo[i] = float(row.get("ref_homopolymer_run") or 0)
        indel[i] = float(row.get("span") or 0) if not int(row.get("snp") or 0) else 0.0
    return {"repeat_rule": repeat, "homopolymer_rule": homo, "indel_length_rule": indel}


def oof_gbdt_logit(rows: list[dict], names: tuple[str, ...]) -> tuple[dict[str, np.ndarray], dict, np.ndarray, list]:
    x, y = matrix_rows(rows, names)
    chroms = np.array([str(row["chrom"]) for row in rows])
    snp = np.array([int(row["snp"]) for row in rows])
    oof = {
        "majority": np.zeros(len(rows)),
        "type_snp": np.zeros(len(rows)),
        "gbdt": np.zeros(len(rows)),
        "logit": np.zeros(len(rows)),
    }
    folds = {}
    models_by_held = []
    for held in sorted(set(chroms.tolist())):
        train = chroms != held
        test = chroms == held
        folds[held] = {
            "n_train_chroms": int(len(set(chroms[train].tolist()))) if np.any(train) else 0,
            "n_test": int(test.sum()),
            "held": held,
        }
        if not np.any(test) or not np.any(train) or np.unique(y[train]).size < 2:
            folds[held]["skipped"] = True
            continue
        oof["majority"][test] = float(np.mean(y[train]))
        oof["type_snp"][test] = 1.0 - snp[test]
        fitted = feat.fit_models(x[train], y[train], with_logit=True)
        oof["gbdt"][test] = fitted["gbdt"].predict_proba(x[test])[:, 1]
        oof["logit"][test] = fitted["logit"].predict_proba(x[test])[:, 1]
        folds[held]["skipped"] = False
        models_by_held.append((held, test, fitted["gbdt"], x[test], y[test]))
        print(json.dumps({"event": "held", "id": held, "n_test": int(test.sum()), "gbdt": feat.score(y[test], oof["gbdt"][test])}), flush=True)
    return oof, folds, y, models_by_held


def load_or_fit_oof(rows: list[dict], names: tuple[str, ...], tag: str):
    path = RAW_GIAB / f"hg002_v2_oof_{tag}.pkl"
    key = {"n": len(rows), "n_pos": int(sum(int(row["y"]) for row in rows)), "names": list(names), "tag": tag}
    if path.is_file():
        try:
            blob = pickle.loads(path.read_bytes())
        except Exception:
            blob = None
        if blob and blob.get("key") == key:
            print(json.dumps({"event": "oof_cache", "tag": tag, "n": key["n"]}), flush=True)
            return blob["oof"], blob["folds"], blob["y"], blob["models_held"]
    print(json.dumps({"event": "oof_fit", "tag": tag, "n": key["n"], "n_features": len(names)}), flush=True)
    oof, folds, y, models_held = oof_gbdt_logit(rows, names)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(pickle.dumps({"key": key, "oof": oof, "folds": folds, "y": y, "models_held": models_held}, protocol=4))
    print(json.dumps({"event": "oof_saved", "tag": tag, "path": str(path)}), flush=True)
    return oof, folds, y, models_held


def subset_oof(rows: list[dict], names: tuple[str, ...], mask: np.ndarray) -> tuple[dict[str, np.ndarray], np.ndarray]:
    idx = np.where(mask)[0]
    sub = [rows[int(i)] for i in idx]
    if not sub:
        empty = {key: np.array([]) for key in ("majority", "type_snp", "gbdt", "logit")}
        return empty, np.array([], dtype=int)
    oof, _, y, _ = oof_gbdt_logit(sub, names)
    return oof, y


def beats(delta: dict) -> bool:
    mean = delta.get("mean")
    ci = delta.get("ci")
    return bool(mean is not None and mean > 0 and ci and ci[0] > 0)


def reliability(y: np.ndarray, p: np.ndarray, n_bins: int = N_RELIABILITY) -> dict:
    if y.size == 0:
        return {"brier": None, "bins": [], "n": 0}
    brier = float(brier_score_loss(y, np.clip(p, 0, 1)))
    edges = np.linspace(0, 1, n_bins + 1)
    bins = []
    for i in range(n_bins):
        if i == n_bins - 1:
            take = (p >= edges[i]) & (p <= edges[i + 1])
        else:
            take = (p >= edges[i]) & (p < edges[i + 1])
        n = int(take.sum())
        bins.append(
            {
                "lo": float(edges[i]),
                "hi": float(edges[i + 1]),
                "n": n,
                "mean_p": float(p[take].mean()) if n else None,
                "frac_pos": float(y[take].mean()) if n else None,
            }
        )
    return {"brier": brier, "bins": bins, "n": int(y.size)}


def chrom_bootstrap(y: np.ndarray, p_model: np.ndarray, p_base: np.ndarray, chroms: np.ndarray, rng: np.random.Generator) -> dict:
    held = np.array(sorted(set(chroms.tolist())))
    auroc = []
    delta = []
    for _ in range(N_CHROM_BOOT):
        pick = rng.choice(held, size=held.size, replace=True)
        idx = np.concatenate([np.where(chroms == chrom)[0] for chrom in pick])
        yy = y[idx]
        if np.unique(yy).size < 2:
            continue
        left = float(roc_auc_score(yy, p_model[idx]))
        right = float(roc_auc_score(yy, p_base[idx]))
        auroc.append(left)
        delta.append(left - right)
    return {"auroc": feat._pack_boot(auroc), "delta": feat._pack_boot(delta, exclude_zero=True)}


def perm_by_group(models_by_held: list, names: tuple[str, ...], rng: np.random.Generator) -> dict:
    from sklearn.metrics import roc_auc_score

    groups = {"A": GROUP_A, "D": GROUP_D}
    drops = {key: [] for key in groups}
    for _held, _test, model, x_test, y_test in models_by_held:
        if len(set(y_test.tolist())) < 2 or x_test.shape[0] < 8:
            continue
        base = float(roc_auc_score(y_test, model.predict_proba(x_test)[:, 1]))
        for gname, gfeats in groups.items():
            idx = [i for i, name in enumerate(names) if name in gfeats]
            if not idx:
                continue
            reps = []
            for _ in range(N_PERM):
                xp = x_test.copy()
                order = rng.permutation(xp.shape[0])
                for col in idx:
                    xp[:, col] = xp[order, col]
                if len(set(y_test.tolist())) < 2:
                    continue
                pred = model.predict_proba(xp)[:, 1]
                reps.append(base - float(roc_auc_score(y_test, pred)))
            if reps:
                drops[gname].append(float(np.mean(reps)))
    return {
        "A": float(np.mean(drops["A"])) if drops["A"] else None,
        "D": float(np.mean(drops["D"])) if drops["D"] else None,
        "n_folds": {key: len(val) for key, val in drops.items()},
        "method": "permute test columns within leave-chromosome-out folds; AUROC drop",
    }


def pack_method(y: np.ndarray, p: np.ndarray) -> dict:
    return feat.score(y, p)


def public_model(payload: dict) -> dict:
    ad = payload.get("ad") or {}
    pooled = ad.get("pooled") or {}
    vs = payload.get("vs_baselines") or {}
    best = payload.get("best_baseline") or {}
    delta = (payload.get("delta_vs_best_baseline") or {}).get("auroc") or {}
    ci = delta.get("ci") or [None, None]
    indel = payload.get("indel") or {}
    snv = payload.get("snv") or {}
    return {
        "generated_by": "pipeline/human_m1_hg002_v2.py",
        "status": payload.get("status"),
        "hg002_m1_train": bool(payload.get("hg002_m1_train")),
        "coverage_m1_train": False,
        "deployed": payload.get("deployed"),
        "deployed_indel": payload.get("deployed_indel"),
        "deployed_snv": payload.get("deployed_snv"),
        "split": payload.get("split"),
        "n": payload.get("n"),
        "n_pos": payload.get("n_pos"),
        "n_neg": payload.get("n_neg"),
        "tile_bp_total": payload.get("tile_bp_total"),
        "n_tiles": payload.get("n_tiles"),
        "ad": (pooled.get("gbdt") or {}).get("auroc"),
        "type_snp": (pooled.get("type_snp") or {}).get("auroc"),
        "d_logit": ((payload.get("d_logit") or {}).get("pooled") or {}).get("auroc"),
        "repeat_rule": (vs.get("repeat_rule") or {}).get("auroc"),
        "homopolymer_rule": (vs.get("homopolymer_rule") or {}).get("auroc"),
        "indel_length_rule": (vs.get("indel_length_rule") or {}).get("auroc"),
        "best_baseline": best.get("name"),
        "best_baseline_auroc": best.get("auroc"),
        "delta": delta.get("mean"),
        "lo": ci[0] if len(ci) > 0 else None,
        "hi": ci[1] if len(ci) > 1 else None,
        "indel_n": indel.get("n"),
        "indel_n_pos": indel.get("n_pos"),
        "indel_n_neg": indel.get("n_neg"),
        "indel_gbdt": ((indel.get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "indel_best_baseline": (indel.get("best_baseline") or {}).get("name"),
        "indel_best_baseline_auroc": (indel.get("best_baseline") or {}).get("auroc"),
        "indel_delta": ((indel.get("delta_vs_best") or {}).get("auroc") or {}).get("mean"),
        "indel_lo": (((indel.get("delta_vs_best") or {}).get("auroc") or {}).get("ci") or [None, None])[0],
        "indel_hi": (((indel.get("delta_vs_best") or {}).get("auroc") or {}).get("ci") or [None, None])[1],
        "snv_n": snv.get("n"),
        "snv_n_pos": snv.get("n_pos"),
        "snv_n_neg": snv.get("n_neg"),
        "snv_gbdt": ((snv.get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "snv_best_baseline": (snv.get("best_baseline") or {}).get("name"),
        "snv_best_baseline_auroc": (snv.get("best_baseline") or {}).get("auroc"),
        "snv_delta": ((snv.get("delta_vs_best") or {}).get("auroc") or {}).get("mean"),
        "brier": (payload.get("calibration") or {}).get("brier"),
        "perm_A": ((payload.get("perm_importance") or {}).get("A")),
        "perm_D": ((payload.get("perm_importance") or {}).get("D")),
        "gate": "open" if payload.get("hg002_m1_train") else "closed",
        "note": payload.get("note"),
    }


def write_model_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m1.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M1\n"
    ad = payload.get("ad") or {}
    pooled = ad.get("pooled") or {}
    vs = payload.get("vs_baselines") or {}
    best = payload.get("best_baseline") or {}
    delta = (payload.get("delta_vs_best_baseline") or {}).get("auroc") or {}
    indel = payload.get("indel") or {}
    snv = payload.get("snv") or {}
    cal = payload.get("calibration") or {}
    perm = payload.get("perm_importance") or {}
    chrom_ci = payload.get("chrom_bootstrap") or {}
    lines = [
        CARD_MARK,
        "",
        "同一套 HG002 GIAB 自召回标签，扩窗朝约 60 Mb，优先新染色体。特征组 A=类型/长度；D=参考序列与 UCSC 注释（simpleRepeat period/copies、rmsk class/family、low-complexity、segdup identity、序列窗 GC）。不用 wave_density，不用队列频率。coverage_m1_train 不复用。",
        f"合池 n={payload.get('n')}（正 {payload.get('n_pos')} / 负 {payload.get('n_neg')}）。窗 {payload.get('n_tiles')} 个，合计 {payload.get('tile_bp_total')} bp。划分：leave-chromosome-out。",
        (
            f"A+D GBDT AUROC {(pooled.get('gbdt') or {}).get('auroc')}。"
            f"基线 type_snp {(pooled.get('type_snp') or {}).get('auroc')}；"
            f"重复指示 {(vs.get('repeat_rule') or {}).get('auroc')}；"
            f"同聚物 {(vs.get('homopolymer_rule') or {}).get('auroc')}；"
            f"indel 长度 {(vs.get('indel_length_rule') or {}).get('auroc')}；"
            f"D 逻辑回归 {((payload.get('d_logit') or {}).get('pooled') or {}).get('auroc')}。"
            f"最强基线 {best.get('name')} {best.get('auroc')}。"
            f"A+D 减最强基线 {delta.get('mean')}（{delta.get('ci')}）。"
        ),
        (
            f"indel-only n={indel.get('n')} 正 {indel.get('n_pos')} / 负 {indel.get('n_neg')} GBDT {((indel.get('pooled') or {}).get('gbdt') or {}).get('auroc')} vs {((indel.get('best_baseline') or {}).get('name'))} {((indel.get('best_baseline') or {}).get('auroc'))}，"
            f"差 {((indel.get('delta_vs_best') or {}).get('auroc') or {}).get('mean')}（{((indel.get('delta_vs_best') or {}).get('auroc') or {}).get('ci')}），部署 `{payload.get('deployed_indel')}`。"
            f"SNV-only n={snv.get('n')} 正 {snv.get('n_pos')} / 负 {snv.get('n_neg')} GBDT {((snv.get('pooled') or {}).get('gbdt') or {}).get('auroc')} vs {((snv.get('best_baseline') or {}).get('name'))} {((snv.get('best_baseline') or {}).get('auroc'))}，部署 `{payload.get('deployed_snv')}`。"
        ),
        (
            f"Brier {cal.get('brier')}。染色体 bootstrap AUROC {(chrom_ci.get('auroc') or {}).get('mean')}（{(chrom_ci.get('auroc') or {}).get('ci')}）。"
            f"组置换重要性 A={perm.get('A')} D={perm.get('D')}。"
        ),
        f"300/300={'通过' if payload.get('ready_300') else '未通过'}。A+D 超过最强基线={'是' if payload.get('ad_beats_best_baseline') else '否'}。hg002_m1_train={'开' if payload.get('hg002_m1_train') else '关'}。coverage_m1_train 不复用。合池部署 `{payload.get('deployed')}`。",
        "数字由 pipeline/human_m1_hg002_v2.py 写入 results/models/human_m1_hg002_v2.json。",
        "",
    ]
    path.write_text(expand.replace_section(existing, CARD_MARK, "\n".join(lines)), encoding="utf-8")


def patch_gates(payload: dict) -> None:
    open_gate = bool(payload.get("hg002_m1_train"))
    note = (
        f"hg002_m1_train {'opened' if open_gate else 'closed'}: HG002 v2 A+D vs strongest baseline "
        f"n_pos={payload.get('n_pos')} n_neg={payload.get('n_neg')} deployed={payload.get('deployed')} "
        f"indel={payload.get('deployed_indel')} snv={payload.get('deployed_snv')}. "
        "Self-recall, not population coverage. coverage_m1_train untouched."
    )
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    coverage = bool((data.get("gates") or {}).get("coverage_m1_train"))
    data.setdefault("gates", {})["hg002_m1_train"] = open_gate
    data["gates"]["coverage_m1_train"] = coverage
    notes = [item for item in (data.get("notes") or []) if "hg002_m1_train" not in item]
    notes.insert(0, note)
    data["notes"] = notes
    data["generated_by_human_m1_hg002_v2"] = "pipeline/human_m1_hg002_v2.py"
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    compact = public_model(payload)
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        doc.setdefault("metrics", {})["human_m1_hg002_v2"] = compact
        notes_doc = [item for item in (doc.get("notes") or []) if "hg002_m1_train" not in item]
        doc["notes"] = [note] + notes_doc
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def type_pack(
    rows: list[dict],
    names: tuple[str, ...],
    mask: np.ndarray,
    rules: dict[str, np.ndarray],
    rng: np.random.Generator,
    oof_d_all: dict[str, np.ndarray] | None = None,
) -> dict:
    idx = np.where(mask)[0]
    n = int(idx.size)
    y_all = np.array([int(row["y"]) for row in rows])
    n_pos = int(y_all[idx].sum()) if n else 0
    n_neg = n - n_pos
    ready = n_pos >= 300 and n_neg >= 300
    if n == 0:
        return {"n": 0, "n_pos": 0, "n_neg": 0, "ready_300": False, "beats_best_baseline": False}
    print(json.dumps({"event": "type_oof", "n": n, "n_pos": n_pos, "n_neg": n_neg}), flush=True)
    oof, y = subset_oof(rows, names, mask)
    if oof_d_all is not None:
        oof_d = {key: np.asarray(oof_d_all[key])[idx] for key in oof_d_all}
        y_d = y_all[idx]
    else:
        oof_d, y_d = subset_oof(rows, GROUP_D, mask)
    pooled = {key: pack_method(y, oof[key]) for key in oof if oof[key].size}
    baselines = {}
    for name, scores in rules.items():
        if name == "d_logit":
            continue
        baselines[name] = pack_method(y, scores[idx])
    baselines["type_snp"] = pooled.get("type_snp") or pack_method(y, np.array([]))
    if y_d.size and oof_d.get("logit") is not None and oof_d["logit"].size:
        baselines["d_logit"] = pack_method(y_d, oof_d["logit"])
    ranked = [(name, (row or {}).get("auroc")) for name, row in baselines.items() if (row or {}).get("auroc") is not None]
    ranked.sort(key=lambda item: item[1] or -1, reverse=True)
    best_name, best_auc = ranked[0] if ranked else (None, None)
    best_p = rules[best_name][idx] if best_name in rules else oof.get("type_snp")
    if best_name == "type_snp":
        best_p = oof["type_snp"]
    if best_name == "d_logit":
        best_p = oof_d["logit"]
    boot = feat.bootstrap_compare(y, oof["gbdt"], best_p, rng)
    delta = {"auroc": boot["delta_auroc"], "auprc": boot["delta_auprc"]}
    win = ready and beats(delta["auroc"])
    return {
        "n": n,
        "n_pos": n_pos,
        "n_neg": n_neg,
        "ready_300": ready,
        "pooled": pooled,
        "baselines": baselines,
        "best_baseline": {"name": best_name, "auroc": best_auc},
        "delta_vs_best": delta,
        "beats_best_baseline": win,
    }


def train(rows: list[dict], summary: dict, annot_meta: dict) -> dict:
    n_pos = int(summary["n_pos"])
    n_neg = int(summary["n_neg"])
    ready = n_pos >= 300 and n_neg >= 300
    note = (
        "GIAB HG002 small-variant truth versus wave HG002 haplotypes, in-BED only. "
        "v2 uses A+D with richer UCSC annotation (rmsk family, simpleRepeat period/copies, "
        "low-complexity, segdup identity, sequence-window GC). "
        "No wave_density and no cohort-frequency features. "
        "This is self-recall on a possible graph-training member, not population coverage."
    )
    if not ready:
        return {
            "generated_by": "pipeline/human_m1_hg002_v2.py",
            "generated_at": utc_now(),
            "status": "labeled",
            "n": len(rows),
            "n_pos": n_pos,
            "n_neg": n_neg,
            "ready_300": False,
            "hg002_m1_train": False,
            "coverage_m1_train": False,
            "deployed": None,
            "deployed_indel": None,
            "deployed_snv": None,
            "note": note + " Training stopped: positives and negatives did not both reach 300.",
        }
    featured = expand.attach_features(rows, summary.get("wave_positions") or {}, radius=int(summary.get("density_radius") or 500))
    featured, d_stats = hg002_annot.attach_d_features(featured, summary.get("annot") or {})
    print(json.dumps({"event": "features", "n": len(featured)}), flush=True)
    for name in BANNED:
        assert name not in AD_NAMES
    rng = np.random.default_rng(feat.SEED)
    snp = np.array([int(row["snp"]) for row in featured])
    oof_ad, folds, y, models_held = load_or_fit_oof(featured, AD_NAMES, "ad")
    oof_d, _, y_d, _ = load_or_fit_oof(featured, GROUP_D, "d")
    assert y_d.size == y.size
    rules = rule_scores(featured)
    rules["d_logit"] = oof_d["logit"]
    pooled = {name: pack_method(y, oof_ad[name]) for name in oof_ad}
    vs = {name: pack_method(y, scores) for name, scores in rules.items()}
    vs["type_snp"] = pooled["type_snp"]
    ranked = [(name, row.get("auroc")) for name, row in vs.items() if row.get("auroc") is not None]
    ranked.sort(key=lambda item: item[1] or -1, reverse=True)
    best_name, best_auc = ranked[0]
    if best_name == "type_snp":
        best_p = oof_ad["type_snp"]
    else:
        best_p = rules[best_name]
    print(json.dumps({"event": "bootstrap_best", "best": best_name, "auroc": best_auc}), flush=True)
    boot = feat.bootstrap_compare(y, oof_ad["gbdt"], best_p, rng)
    delta = {"auroc": boot["delta_auroc"], "auprc": boot["delta_auprc"]}
    vs_each = {}
    for name, scores in {**rules, "type_snp": oof_ad["type_snp"]}.items():
        print(json.dumps({"event": "bootstrap_vs", "name": name}), flush=True)
        one = feat.bootstrap_compare(y, oof_ad["gbdt"], scores, rng)
        vs_each[name] = {"auroc": one["delta_auroc"], "baseline_auroc": vs[name].get("auroc") if name in vs else pooled.get(name, {}).get("auroc")}
    chroms = np.array([str(row["chrom"]) for row in featured])
    print(json.dumps({"event": "chrom_bootstrap"}), flush=True)
    chrom_ci = chrom_bootstrap(y, oof_ad["gbdt"], best_p, chroms, rng)
    cal = reliability(y, oof_ad["gbdt"])
    print(json.dumps({"event": "perm"}), flush=True)
    perm = perm_by_group(models_held, AD_NAMES, rng)
    print(json.dumps({"event": "type_pack", "which": "indel"}), flush=True)
    indel = type_pack(featured, AD_NAMES, snp == 0, rules, rng, oof_d_all=oof_d)
    print(json.dumps({"event": "type_pack", "which": "snv"}), flush=True)
    snv = type_pack(featured, AD_NAMES, snp == 1, rules, rng, oof_d_all=oof_d)
    ad_beats = ready and beats(delta["auroc"])
    indel_deploy = "indel_gbdt" if indel.get("beats_best_baseline") else None
    snv_deploy = "snv_gbdt" if snv.get("beats_best_baseline") else None
    if not snv.get("beats_best_baseline"):
        snv_deploy = None
    open_gate = ad_beats or bool(indel_deploy) or bool(snv_deploy)
    if ad_beats:
        deployed = "gbdt"
    elif indel_deploy:
        deployed = "indel_gbdt"
    else:
        deployed = "type_snp"
    train_chroms = [item["n_train_chroms"] for item in folds.values() if not item.get("skipped")]
    return {
        "generated_by": "pipeline/human_m1_hg002_v2.py",
        "generated_at": utc_now(),
        "status": "compared",
        "task": "HG002 GIAB truth vs wave HG002 haplotypes (v2 clean A+D, stronger baselines, type-specific)",
        "split": "leave-chromosome-out",
        "features": list(AD_NAMES),
        "feature_groups": {"A": list(GROUP_A), "D": list(GROUP_D)},
        "banned": list(BANNED),
        "ad": {"pooled": pooled, "folds": folds, "features": list(AD_NAMES)},
        "d_logit": {"pooled": {"auroc": vs["d_logit"].get("auroc"), **vs["d_logit"]}},
        "vs_baselines": vs,
        "delta_vs_each_baseline": vs_each,
        "best_baseline": {"name": best_name, "auroc": best_auc},
        "delta_vs_best_baseline": delta,
        "ad_beats_best_baseline": ad_beats,
        "indel": indel,
        "snv": snv,
        "calibration": cal,
        "chrom_bootstrap": chrom_ci,
        "perm_importance": perm,
        "annot": annot_meta,
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "ready_300": True,
        "hg002_m1_train": open_gate,
        "coverage_m1_train": False,
        "deployed": deployed if open_gate else "type_snp",
        "deployed_indel": indel_deploy,
        "deployed_snv": snv_deploy,
        "n_train_chroms": int(min(train_chroms)) if train_chroms else 0,
        "tile_bp_total": summary.get("tile_bp_total"),
        "n_tiles": summary.get("n_tiles"),
        "by_region_counts": summary.get("by_region"),
        "line": 300,
        "note": note,
    }


def _tile_summary(cfg: dict, rows: list[dict], by_region: dict, wave_positions: dict, sample: str, wave_sample: str, truth_url: str) -> dict:
    n_pos = sum(int(row["y"]) for row in rows)
    regions = list(cfg.get("expand_regions") or [])
    public_bp = sum(expand.region_bp(window) for window in expand.PUBLIC_WINDOWS)
    tile_bp_total = sum(expand.region_bp(item) for item in regions) + public_bp
    return {
        "n": len(rows),
        "n_pos": n_pos,
        "n_neg": len(rows) - n_pos,
        "by_region": by_region,
        "truth_sample": sample,
        "wave_sample": wave_sample,
        "truth_url": truth_url,
        "line": 300,
        "density_radius": int(cfg.get("density_radius") or 500),
        "wave_positions": wave_positions,
        "tile_bp_total": tile_bp_total,
        "n_tiles": len(regions) + len(expand.PUBLIC_WINDOWS),
    }


def load_or_build_labels(cfg: dict, extra: list[dict]) -> tuple[list[dict], dict]:
    probe = json.loads(expand.PROBE.read_text(encoding="utf-8"))
    hits = ((probe.get("wave") or {}).get("hg002") or {}).get("hits") or []
    wave_sample = hits[0]["sample"]
    truth_url = ((probe.get("truth") or {}).get("url"))
    if LABELS_CACHE.is_file() and not extra:
        cached = json.loads(LABELS_CACHE.read_text(encoding="utf-8"))
        rows = cached.get("rows") or []
        if rows and len(rows) == int(cached.get("n") or 0):
            sample = cached.get("truth_sample") or "HG002"
            print(json.dumps({"event": "labels_cache", "n": len(rows), "n_pos": cached.get("n_pos"), "n_neg": cached.get("n_neg")}), flush=True)
            return rows, _tile_summary(cfg, rows, dict(cached.get("by_region") or {}), {}, sample, wave_sample, truth_url)
    rows, summary = expand.load_expanded_training_rows()
    bed = giab_highconf.parse_bed(giab_highconf.BED_PATH)
    sample = summary.get("truth_sample") or hg002_base.truth_sample(truth_url)
    wave_positions = dict(summary.get("wave_positions") or {})
    by_region = dict(summary.get("by_region") or {})
    existing_ids = {str(row["region_id"]) for row in rows}
    for region in extra:
        rid = str(region["id"])
        if rid in existing_ids:
            continue
        labeled, counts, wave_pos = expand.label_region(region, bed, truth_url, sample, wave_sample)
        rows.extend(labeled)
        by_region[rid] = counts
        wave_positions[rid] = wave_pos
        existing_ids.add(rid)
    summary = _tile_summary(cfg, rows, by_region, wave_positions, sample, wave_sample, truth_url)
    write_json(
        LABELS_CACHE,
        {
            "generated_by": "pipeline/human_m1_hg002_v2.py",
            "generated_at": utc_now(),
            "n": summary["n"],
            "n_pos": summary["n_pos"],
            "n_neg": summary["n_neg"],
            "by_region": by_region,
            "row_storage": "all",
            "rows": rows,
        },
    )
    return rows, summary


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-expand", action="store_true")
    args = parser.parse_args(argv)
    cfg = expand.load_config()
    extra: list[dict] = []
    if not args.no_expand:
        bed = giab_highconf.parse_bed(giab_highconf.BED_PATH)
        if expand.PILOT_OUT.is_file():
            pilot = json.loads(expand.PILOT_OUT.read_text(encoding="utf-8"))
            covered = set((pilot.get("wave_index") or {}).get("covered_autosomes") or [])
        else:
            index = expand.wave_index_stats()
            covered = set(index.get("covered_autosomes") or [])
        chosen, extra = pick_additional(cfg, bed, covered)
        cfg["expand_regions"] = chosen
        expand.dump_config(cfg)
        print(json.dumps({"event": "tiles", "n": len(chosen), "new": [item["id"] for item in extra], "bp": sum(expand.region_bp(item) for item in chosen)}), flush=True)
    rows, summary = load_or_build_labels(cfg, extra)
    print(json.dumps({"event": "rows", "n": summary["n"], "n_pos": summary["n_pos"], "n_neg": summary["n_neg"]}), flush=True)
    probe_tile = hg002_annot.probe_one_tile()
    fetched, probe_doc = hg002_annot.fetch_all(probe_tile)
    ok_fetched = {rid: item for rid, item in fetched.items() if item.get("ok")}
    if probe_doc.get("status") == "not_obtained" or not ok_fetched:
        reason = f"UCSC annotation fetch status={probe_doc.get('status')}; D features incomplete."
        payload = {
            "generated_by": "pipeline/human_m1_hg002_v2.py",
            "generated_at": utc_now(),
            "status": "not_obtained",
            "reason": reason,
            "hg002_m1_train": False,
            "coverage_m1_train": False,
            "deployed": None,
            "n": summary["n"],
            "n_pos": summary["n_pos"],
            "n_neg": summary["n_neg"],
            "annot": probe_doc,
            "note": "v2 did not train because D features were not complete. Not population coverage.",
        }
        write_json(OUT, payload)
        write_json(PUBLIC, public_model(payload))
        print(json.dumps({"event": "stop", "reason": reason}, indent=2), flush=True)
        return
    if probe_doc.get("status") == "partial":
        keep = set(ok_fetched)
        rows = [row for row in rows if str(row["region_id"]) in keep]
        n_pos = sum(int(row["y"]) for row in rows)
        summary["n"] = len(rows)
        summary["n_pos"] = n_pos
        summary["n_neg"] = len(rows) - n_pos
        print(json.dumps({"event": "partial_annot", "kept_regions": sorted(keep), "n": summary["n"]}), flush=True)
    summary["annot"] = ok_fetched
    annot_meta = {key: probe_doc[key] for key in probe_doc if key != "files"}
    annot_meta["n_files"] = len(probe_doc.get("files") or [])
    payload = train(rows, summary, annot_meta)
    write_json(OUT, payload)
    write_json(PUBLIC, public_model(payload))
    patch_gates(payload)
    write_model_card(payload)
    print(json.dumps(public_model(payload), indent=2), flush=True)


if __name__ == "__main__":
    main()
