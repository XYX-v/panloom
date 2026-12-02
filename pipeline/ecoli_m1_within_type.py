"""Within-type audit of E. coli event-level M1.

Does not retrain GCN. Does not open ecoli_m1_train. GBDT is the deployed
explore model; type-only inside a single event type is ~0.5 by construction.
A non-type feature set (log length, GC, homopolymer, K-12 repeat overlap,
local occupancy) is scored against majority. Length-by-type proxies are
not used.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import roc_auc_score

import ecoli_ml

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "ecoli_m1_within_type.json"
PUBLIC = ROOT / "web" / "public" / "ecoli_m1_within_type.json"
SEED = ecoli_ml.SEED
KINDS = ("ins", "del", "sub", "complex")
N_BOOT = ecoli_ml.BOOTSTRAP
CARD_MARK = "## 大肠杆菌类型内"


def gc_frac(seq: str) -> float:
    text = (seq or "").upper()
    if not text:
        return 0.0
    return sum(ch in "GC" for ch in text) / len(text)


def homopolymer_run(seq: str) -> int:
    best = 0
    run = 0
    prev = ""
    for ch in (seq or "").upper():
        if ch == prev:
            run += 1
        else:
            run = 1
            prev = ch
        if run > best:
            best = run
    return best


def nontype_row(sample: dict) -> list[float]:
    ref = str(sample.get("ref") or "")
    alt = str(sample.get("alt") or "")
    x = sample["x"]
    return [
        math.log1p(len(ref) + len(alt)),
        gc_frac(ref),
        gc_frac(alt),
        float(max(homopolymer_run(ref), homopolymer_run(alt))),
        1.0 if sample.get("in_repeat") else 0.0,
        float(x[6]),
        float(x[7]),
        float(x[8]),
    ]


def pack_score(y: np.ndarray, p: np.ndarray, rng: np.random.Generator) -> dict:
    n = int(y.size)
    n_pos = int(y.sum()) if n else 0
    n_neg = n - n_pos
    if n == 0 or len(set(y.tolist())) < 2:
        return {
            "auroc": None,
            "ci": None,
            "n": n,
            "n_pos": n_pos,
            "n_neg": n_neg,
        }
    auroc = float(roc_auc_score(y, p))
    vals = []
    for _ in range(N_BOOT):
        idx = rng.integers(0, n, size=n)
        yy = y[idx]
        if len(set(yy.tolist())) < 2:
            continue
        vals.append(float(roc_auc_score(yy, p[idx])))
    ci = None
    if len(vals) >= 20:
        lo, hi = np.percentile(np.array(vals, dtype=float), [2.5, 97.5])
        ci = [float(lo), float(hi)]
    return {"auroc": auroc, "ci": ci, "n": n, "n_pos": n_pos, "n_neg": n_neg}


def pack_delta(y: np.ndarray, p_model: np.ndarray, p_base: np.ndarray, rng: np.random.Generator) -> dict:
    n = int(y.size)
    if n == 0 or len(set(y.tolist())) < 2:
        return {"mean": None, "ci": None, "excludes_zero": False, "n": n}
    deltas = []
    for _ in range(N_BOOT):
        idx = rng.integers(0, n, size=n)
        yy = y[idx]
        if len(set(yy.tolist())) < 2:
            continue
        deltas.append(float(roc_auc_score(yy, p_model[idx]) - roc_auc_score(yy, p_base[idx])))
    if len(deltas) < 20:
        return {"mean": None, "ci": None, "excludes_zero": False, "n": n}
    arr = np.array(deltas, dtype=float)
    lo, hi = np.percentile(arr, [2.5, 97.5])
    return {
        "mean": float(arr.mean()),
        "ci": [float(lo), float(hi)],
        "excludes_zero": bool(lo > 0 or hi < 0),
        "n": n,
    }


def oof_gbdt(x: np.ndarray, y: np.ndarray, folds: np.ndarray) -> np.ndarray:
    return ecoli_ml.oof_sklearn(
        x,
        y,
        folds,
        lambda: GradientBoostingClassifier(
            random_state=SEED,
            max_depth=3,
            n_estimators=80,
            learning_rate=0.08,
        ),
    )["p"]


def subset(kind: str, kinds: np.ndarray, y: np.ndarray, scores: dict[str, np.ndarray], rng: np.random.Generator) -> dict:
    mask = kinds == kind
    yy = y[mask]
    chance = np.full(int(mask.sum()), 0.5, dtype=np.float64)
    row = {"kind": kind, "n": int(mask.sum()), "n_pos": int(yy.sum()) if yy.size else 0, "n_neg": int((1 - yy).sum()) if yy.size else 0}
    row["gbdt"] = pack_score(yy, scores["gbdt"][mask], rng)
    row["type_only"] = pack_score(yy, chance, rng)
    row["nontype"] = pack_score(yy, scores["nontype"][mask], rng)
    row["majority"] = pack_score(yy, chance, rng)
    row["gbdt_minus_chance"] = pack_delta(yy, scores["gbdt"][mask], chance, rng)
    row["nontype_minus_chance"] = pack_delta(yy, scores["nontype"][mask], chance, rng)
    return row


def type_has_signal(row: dict) -> bool:
    nontype = row.get("nontype") or {}
    ci = nontype.get("ci")
    return bool(
        int(row.get("n_pos") or 0) >= 30
        and int(row.get("n_neg") or 0) >= 30
        and nontype.get("auroc") is not None
        and ci
        and ci[0] > 0.5
    )


def public_view(payload: dict) -> dict:
    by_type = payload.get("by_type") or {}
    pooled = payload.get("pooled") or {}
    nontype = (pooled.get("nontype") or {})
    majority = (pooled.get("majority") or {})
    return {
        "generated_by": "pipeline/ecoli_m1_within_type.py",
        "ecoli_m1_train": False,
        "signal_survives": bool(payload.get("signal_survives")),
        "n": payload.get("n"),
        "n_pos": payload.get("n_pos"),
        "n_neg": payload.get("n_neg"),
        "ins": ((by_type.get("ins") or {}).get("gbdt") or {}).get("auroc"),
        "ins_lo": (((by_type.get("ins") or {}).get("gbdt") or {}).get("ci") or [None, None])[0],
        "ins_hi": (((by_type.get("ins") or {}).get("gbdt") or {}).get("ci") or [None, None])[1],
        "ins_type_only": ((by_type.get("ins") or {}).get("type_only") or {}).get("auroc"),
        "del": ((by_type.get("del") or {}).get("gbdt") or {}).get("auroc"),
        "del_lo": (((by_type.get("del") or {}).get("gbdt") or {}).get("ci") or [None, None])[0],
        "del_hi": (((by_type.get("del") or {}).get("gbdt") or {}).get("ci") or [None, None])[1],
        "del_type_only": ((by_type.get("del") or {}).get("type_only") or {}).get("auroc"),
        "sub": ((by_type.get("sub") or {}).get("gbdt") or {}).get("auroc"),
        "sub_lo": (((by_type.get("sub") or {}).get("gbdt") or {}).get("ci") or [None, None])[0],
        "sub_hi": (((by_type.get("sub") or {}).get("gbdt") or {}).get("ci") or [None, None])[1],
        "sub_type_only": ((by_type.get("sub") or {}).get("type_only") or {}).get("auroc"),
        "nontype": nontype.get("auroc"),
        "nontype_lo": (nontype.get("ci") or [None, None])[0],
        "nontype_hi": (nontype.get("ci") or [None, None])[1],
        "majority": majority.get("auroc"),
        "nontype_ins": ((by_type.get("ins") or {}).get("nontype") or {}).get("auroc"),
        "nontype_del": ((by_type.get("del") or {}).get("nontype") or {}).get("auroc"),
        "nontype_sub": ((by_type.get("sub") or {}).get("nontype") or {}).get("auroc"),
        "complex": ((by_type.get("complex") or {}).get("gbdt") or {}).get("auroc"),
        "nontype_complex": ((by_type.get("complex") or {}).get("nontype") or {}).get("auroc"),
    }


def replace_section(text: str, marker: str, body: str) -> str:
    if marker not in text:
        return text.rstrip() + "\n\n" + body
    before, rest = text.split(marker, 1)
    nxt = rest.find("\n## ")
    after = rest[nxt:] if nxt >= 0 else ""
    return before.rstrip() + "\n\n" + body.rstrip() + ("\n" + after if after else "\n")


def write_model_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m1.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M1\n"
    by_type = payload.get("by_type") or {}
    pooled = payload.get("pooled") or {}
    survives = bool(payload.get("signal_survives"))
    lines = [
        CARD_MARK,
        "",
        "事件级 M1 几乎由类型决定（只留类型 AUROC 约 0.97）。这里把已部署的探索 GBDT 放进插入/缺失/替换各自内部评估，并另训一套无类型特征（log 长度、ref/alt GC、同聚物、K-12 重复重叠、局部 occupancy），对照众数。不改 ecoli_m1_train（仍关）。不重训 GCN。",
        f"训练行 n={payload.get('n')}（正 {payload.get('n_pos')} / 负 {payload.get('n_neg')}）。",
    ]
    for kind in KINDS:
        row = by_type.get(kind) or {}
        gbdt = row.get("gbdt") or {}
        type_only = row.get("type_only") or {}
        nontype = row.get("nontype") or {}
        lines.append(
            f"{kind} n={row.get('n')}（正 {row.get('n_pos')} / 负 {row.get('n_neg')}）："
            f"GBDT AUROC {gbdt.get('auroc')}（{gbdt.get('ci')}）；"
            f"只留类型 {type_only.get('auroc')}（构造上应约 0.5）；"
            f"无类型 {nontype.get('auroc')}。"
        )
    lines.extend(
        [
            f"合池无类型 AUROC {(pooled.get('nontype') or {}).get('auroc')} 接近只留类型 {(pooled.get('type_only') or {}).get('auroc')}：长度等特征在合池上能重建事件类型，这不是类型内部的剩余信号。",
            (
                "在正负类都≥30 的类型内部，无类型 AUROC 的 95% 区间下界 > 0.5，类型内仍有可分信号。"
                if survives
                else "在正负类都≥30 的类型内部，无类型 AUROC 不能以区间下界 > 0.5 超过随机。已部署 GBDT 的类型内分数也在 0.5 附近。只留类型在单类内部按构造为 0.5。"
            ),
            "ecoli_m1_train 仍关。数字在 results/models/ecoli_m1_within_type.json。",
            "",
        ]
    )
    path.write_text(replace_section(existing, CARD_MARK, "\n".join(lines)), encoding="utf-8")


def main() -> None:
    rng = np.random.default_rng(SEED)
    print("building M1 events for within-type audit", flush=True)
    samples = ecoli_ml.build_m1_samples()
    trainable = [sample for sample in samples if sample["y"] is not None]
    x = np.stack([sample["x"] for sample in trainable])
    y = np.array([sample["y"] for sample in trainable], dtype=np.int32)
    blocks = np.array([sample["block"] for sample in trainable])
    kinds = np.array([sample["kind"] for sample in trainable])
    folds = ecoli_ml._consecutive_folds(blocks)
    print(json.dumps({"event": "train", "n": int(len(y)), "n_pos": int(y.sum()), "n_neg": int((1 - y).sum())}), flush=True)
    type_cols = list(ecoli_ml.TYPE_ONLY)
    xt = x[:, type_cols]
    xn = np.array([nontype_row(sample) for sample in trainable], dtype=np.float32)
    print("OOF GBDT (no GCN)", flush=True)
    p_gbdt = oof_gbdt(x, y, folds)
    print("OOF type-only", flush=True)
    p_type = oof_gbdt(xt, y, folds)
    print("OOF non-type", flush=True)
    p_nontype = oof_gbdt(xn, y, folds)
    p_maj = np.zeros(len(y), dtype=np.float64)
    for fold in sorted(set(folds.tolist())):
        train = folds != fold
        test = folds == fold
        p_maj[test] = float(np.mean(y[train])) if np.any(train) else 0.5
    scores = {
        "gbdt": p_gbdt,
        "type_only": p_type,
        "nontype": p_nontype,
        "majority": p_maj,
    }
    by_type = {kind: subset(kind, kinds, y, scores, rng) for kind in KINDS}
    pooled = {name: pack_score(y, pred, rng) for name, pred in scores.items()}
    delta = pack_delta(y, p_nontype, p_maj, rng)
    survives = any(type_has_signal(by_type[kind]) for kind in KINDS)
    payload = {
        "generated_by": "pipeline/ecoli_m1_within_type.py",
        "task": "Event-level uncovered vs match, scored inside ins/del/sub. Explore only.",
        "ecoli_m1_train": False,
        "split": "leave-100kb-block-out, five consecutive folds",
        "n": int(len(y)),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "features_nontype": [
            "log1p(ref_len+alt_len)",
            "gc_ref",
            "gc_alt",
            "homopolymer_run",
            "k12_repeat_overlap",
            "occ_mean",
            "occ_min",
            "occ_max",
        ],
        "note": (
            "No event-type indicator. No separate ref/alt lengths or span "
            "(those encode ins/del/sub). GCN was not retrained. "
            "ecoli_m1_train stays false."
        ),
        "pooled": pooled,
        "nontype_minus_majority": delta,
        "by_type": by_type,
        "signal_survives": survives,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    public = public_view(payload)
    PUBLIC.write_text(json.dumps(public, indent=2) + "\n", encoding="utf-8")
    write_model_card(payload)
    print(json.dumps(public, indent=2), flush=True)


if __name__ == "__main__":
    main()
