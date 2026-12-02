"""De-confound human M1 by restricting to high wave_af sites.

Frequency/cohort features are dropped. Training is leave-window-out on the
restricted rows only. Deploy / coverage_m1_train follow the existing rule:
beat type_snp with a paired AUROC CI excluding 0, and in-BED n_pos/n_neg
both >= 300. Negative results are recorded; type_snp is not replaced unless
that rule holds.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

import human_m1
import human_m1_features as feat

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m1_matched.json"
PUBLIC = ROOT / "web" / "public" / "human_m1_matched.json"
SEED = feat.SEED
AF_CUTS = (0.05, 0.10)
MATCH_BINS = ("singleton", "lt_1pct", "1_to_5", "5_to_20", "gt_20")
MATCH_FEATURES = tuple(
    name for name in feat.FEATURE_NAMES if name not in feat.FREQ_FEATURES
)
CARD_MARK = "## 频率限制 / 匹配"


def restrict(rows: list[dict], af_min: float) -> list[dict]:
    return [row for row in rows if float(row.get("wave_af") or 0.0) >= af_min]


def counts(rows: list[dict]) -> dict:
    n_pos = int(sum(int(row["y"]) for row in rows))
    n = len(rows)
    return {"n": n, "n_pos": n_pos, "n_neg": n - n_pos, "ready_300": n_pos >= 300 and (n - n_pos) >= 300}


def compact_split(split: dict) -> dict:
    packed = feat.compact_ablation(split)
    packed["ready_300"] = int(split["n_pos"]) >= 300 and int(split["n_neg"]) >= 300
    packed["opens_gate"] = bool(packed["ready_300"] and packed.get("beats_type_snp"))
    return packed


def within_bin_scores(rows: list[dict], oof: dict[str, np.ndarray], y: np.ndarray) -> dict:
    out = {}
    weighted_model = 0.0
    weighted_base = 0.0
    weight = 0
    for name in MATCH_BINS:
        part = [i for i, row in enumerate(rows) if feat.af_bin(row) == name]
        idx = np.array(part, dtype=int)
        n = int(idx.size)
        if n == 0:
            out[name] = {
                "n": 0,
                "n_pos": 0,
                "n_neg": 0,
                "minus_freq": {"auroc": None, "auprc": None, "n": 0, "n_pos": 0, "n_neg": 0},
                "type_snp": {"auroc": None, "auprc": None, "n": 0, "n_pos": 0, "n_neg": 0},
            }
            continue
        yy = y[idx]
        n_pos = int(yy.sum())
        model = feat.score(yy, oof["gbdt"][idx])
        base = feat.score(yy, oof["type_snp"][idx])
        out[name] = {
            "n": n,
            "n_pos": n_pos,
            "n_neg": n - n_pos,
            "minus_freq": model,
            "type_snp": base,
        }
        if model.get("auroc") is not None:
            weighted_model += float(model["auroc"]) * n
            weight += n
        if base.get("auroc") is not None:
            weighted_base += float(base["auroc"]) * n
    return {
        "bins": list(MATCH_BINS),
        "by_bin": out,
        "weighted_minus_freq": (weighted_model / weight) if weight else None,
        "weighted_type_snp": (weighted_base / weight) if weight else None,
        "weighted_n": int(weight),
        "note": (
            "Leave-window-out GBDT without wave_af/n_alleles/missing_rate, "
            "then AUROC inside each wave_af bin. Weighted average uses bins "
            "where both classes are present. type_snp is 1-snp on the same rows."
        ),
    }


def frequency_matched(rows: list[dict], rng: np.random.Generator, label: str) -> dict:
    columns = feat.columns_for(MATCH_FEATURES)
    oof, by_window, _x, y = feat.oof_predict(rows, columns=columns, with_logit=False)
    pooled = {name: feat.score(y, oof[name]) for name in oof}
    return {
        "task": label,
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "features": list(MATCH_FEATURES),
        "pooled": pooled,
        "by_window": by_window,
        "within_bin": within_bin_scores(rows, oof, y),
        "split": "leave-window-out",
    }


def fit_restricted(rows: list[dict], rng: np.random.Generator, label: str) -> dict:
    tally = counts(rows)
    if tally["n"] < 10 or tally["n_pos"] == 0 or tally["n_neg"] == 0:
        empty = {
            "n": tally["n"],
            "n_pos": tally["n_pos"],
            "n_neg": tally["n_neg"],
            "pooled": {},
            "beats_type_snp": False,
            "deployed": "type_snp",
            "ready_300": False,
            "opens_gate": False,
            "task": label,
            "features": list(MATCH_FEATURES),
            "counts": tally,
            "note": "too few rows or a single class",
        }
        return empty
    packed = compact_split(
        feat.summarize_split(
            label,
            rows,
            rng,
            columns=feat.columns_for(MATCH_FEATURES),
            with_logit=True,
            paired_ci=True,
        )
    )
    packed["task"] = label
    packed["features"] = list(MATCH_FEATURES)
    packed["counts"] = tally
    return packed


def public_view(payload: dict) -> dict:
    cuts = payload.get("restricted") or {}
    af05 = (cuts.get("0.05") or {}).get("all") or {}
    af10 = (cuts.get("0.10") or {}).get("all") or {}
    bed05 = (cuts.get("0.05") or {}).get("in_bed") or {}
    bed10 = (cuts.get("0.10") or {}).get("in_bed") or {}
    matched = ((payload.get("frequency_matched") or {}).get("all") or {}).get("within_bin") or {}
    delta05 = ((af05.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    delta10 = ((af10.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    ci05 = delta05.get("ci") or [None, None]
    ci10 = delta10.get("ci") or [None, None]
    return {
        "generated_by": "pipeline/human_m1_matched.py",
        "coverage_m1_train": bool(payload.get("coverage_m1_train")),
        "deployed": payload.get("deployed_method"),
        "beats_type_snp": bool(payload.get("beats_type_snp")),
        "cut": "0.05",
        "n": af05.get("n"),
        "n_pos": af05.get("n_pos"),
        "n_neg": af05.get("n_neg"),
        "gbdt": ((af05.get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "logit": ((af05.get("pooled") or {}).get("logit") or {}).get("auroc"),
        "type_snp": ((af05.get("pooled") or {}).get("type_snp") or {}).get("auroc"),
        "delta": delta05.get("mean"),
        "lo": ci05[0] if len(ci05) > 0 else None,
        "hi": ci05[1] if len(ci05) > 1 else None,
        "af10_n": af10.get("n"),
        "af10_n_pos": af10.get("n_pos"),
        "af10_n_neg": af10.get("n_neg"),
        "af10_gbdt": ((af10.get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "af10_type_snp": ((af10.get("pooled") or {}).get("type_snp") or {}).get("auroc"),
        "af10_delta": delta10.get("mean"),
        "af10_lo": ci10[0] if len(ci10) > 0 else None,
        "af10_hi": ci10[1] if len(ci10) > 1 else None,
        "in_bed_n": bed05.get("n"),
        "in_bed_n_pos": bed05.get("n_pos"),
        "in_bed_n_neg": bed05.get("n_neg"),
        "in_bed_gbdt": ((bed05.get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "in_bed_type_snp": ((bed05.get("pooled") or {}).get("type_snp") or {}).get("auroc"),
        "in_bed_ready": bool((bed05.get("counts") or {}).get("ready_300") or bed05.get("ready_300")),
        "in_bed_10_n_pos": bed10.get("n_pos"),
        "in_bed_10_n_neg": bed10.get("n_neg"),
        "weighted_minus_freq": matched.get("weighted_minus_freq"),
        "weighted_type_snp": matched.get("weighted_type_snp"),
        "gate": "open" if payload.get("coverage_m1_train") else "closed",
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
    cuts = payload.get("restricted") or {}
    af05 = (cuts.get("0.05") or {}).get("all") or {}
    af10 = (cuts.get("0.10") or {}).get("all") or {}
    bed05 = (cuts.get("0.05") or {}).get("in_bed") or {}
    bed10 = (cuts.get("0.10") or {}).get("in_bed") or {}
    matched = ((payload.get("frequency_matched") or {}).get("all") or {}).get("within_bin") or {}
    d05 = ((af05.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    d10 = ((af10.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    dbed = ((bed05.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    lines = [
        CARD_MARK,
        "",
        "限制到 wave 等位频率高到 HGSVC3 几乎应当收得到的位点，去掉 {wave_af, n_alleles, missing_rate}，只留长度、类型、site_density_500、edge_distance、气泡、gc_frac、in_giab_highconf。划分仍是按窗口留出，对照 type_snp 用配对 bootstrap。",
        f"wave_af≥0.05 全量 n={af05.get('n')}（正 {af05.get('n_pos')} / 负 {af05.get('n_neg')}）。GBDT AUROC {((af05.get('pooled') or {}).get('gbdt') or {}).get('auroc')} vs type_snp {((af05.get('pooled') or {}).get('type_snp') or {}).get('auroc')}，差 {d05.get('mean')}（{d05.get('ci')}）。logit {((af05.get('pooled') or {}).get('logit') or {}).get('auroc')}。300/300={'通过' if af05.get('ready_300') else '未通过'}。",
        f"wave_af≥0.10 全量 n={af10.get('n')}（正 {af10.get('n_pos')} / 负 {af10.get('n_neg')}）。GBDT AUROC {((af10.get('pooled') or {}).get('gbdt') or {}).get('auroc')} vs type_snp {((af10.get('pooled') or {}).get('type_snp') or {}).get('auroc')}，差 {d10.get('mean')}（{d10.get('ci')}）。300/300={'通过' if af10.get('ready_300') else '未通过'}。",
        f"区内 wave_af≥0.05 n={bed05.get('n')}（正 {bed05.get('n_pos')} / 负 {bed05.get('n_neg')}）。GBDT {((bed05.get('pooled') or {}).get('gbdt') or {}).get('auroc')} vs type_snp {((bed05.get('pooled') or {}).get('type_snp') or {}).get('auroc')}，差 {dbed.get('mean')}（{dbed.get('ci')}）。区内≥0.10 正 {bed10.get('n_pos')} / 负 {bed10.get('n_neg')}。",
        f"频率匹配（全量、去频率特征后按箱评估）加权 AUROC {matched.get('weighted_minus_freq')} vs type_snp {matched.get('weighted_type_snp')}（权 n={matched.get('weighted_n')}）。分箱见 results/models/human_m1_matched.json。",
        (
            f"超过 type_snp 且区内 300/300，coverage_m1_train=开。部署 `{payload.get('deployed_method')}`。"
            if payload.get("coverage_m1_train")
            else (
                "全量限制集 GBDT 超过 type_snp、配对区间不含 0，但区内正类未过 300，coverage_m1_train 仍关，全量仍部署 type_snp。"
                if payload.get("gate_cuts_all")
                else "未超过 type_snp（或区内未过 300/300）。coverage_m1_train 仍关。全量仍部署 type_snp。这是负结果。"
            )
        ),
        "数字由 pipeline/human_m1_matched.py 写入 results/models/human_m1_matched.json。",
        "",
    ]
    path.write_text(replace_section(existing, CARD_MARK, "\n".join(lines)), encoding="utf-8")


def maybe_open_gate(payload: dict) -> None:
    open_gate = bool(payload.get("coverage_m1_train"))
    if not open_gate:
        return
    winner = payload.get("gate_split") or {}
    feat.write_coverage_gate(True)
    if payload.get("deploy_full") and winner:
        feat.patch_deploy(winner, list(MATCH_FEATURES), payload.get("note") or "")


def main() -> None:
    rows, n_unmapped = feat.attach_features(human_m1.load_rows())
    print(json.dumps({"event": "rows", "n": len(rows), "n_unmapped": n_unmapped}), flush=True)
    in_bed_rows = [row for row in rows if int(row.get("in_giab_highconf") or 0) == 1]
    restricted: dict[str, dict] = {}
    for cut in AF_CUTS:
        key = f"{cut:.2f}"
        all_rows = restrict(rows, cut)
        bed_rows = restrict(in_bed_rows, cut)
        print(json.dumps({"event": "restrict", "af_min": cut, "n": len(all_rows), "in_bed": len(bed_rows)}), flush=True)
        restricted[key] = {
            "af_min": cut,
            "all": fit_restricted(
                all_rows,
                np.random.default_rng(SEED),
                f"wave_af>={cut} all labeled sites, no frequency features",
            ),
            "in_bed": fit_restricted(
                bed_rows,
                np.random.default_rng(SEED),
                f"wave_af>={cut} GIAB in-BED, no frequency features",
            ),
        }
    print(json.dumps({"event": "frequency_matched"}), flush=True)
    frequency = {
        "all": frequency_matched(rows, np.random.default_rng(SEED), "all labeled sites, minus_freq within wave_af bins"),
        "in_bed": frequency_matched(
            in_bed_rows,
            np.random.default_rng(SEED),
            "GIAB in-BED, minus_freq within wave_af bins",
        ),
    }
    bed_wins = []
    all_wins = []
    for key, block in restricted.items():
        if block["in_bed"].get("opens_gate"):
            bed_wins.append(key)
        if block["all"].get("opens_gate"):
            all_wins.append(key)
    coverage_open = bool(bed_wins)
    deploy_full = bool(all_wins and coverage_open)
    deployed_method = "type_snp"
    gate_split = None
    if coverage_open:
        pick = "0.10" if "0.10" in bed_wins else bed_wins[0]
        gate_split = restricted[pick]["in_bed"]
        if deploy_full:
            full_pick = "0.10" if "0.10" in all_wins else all_wins[0]
            gate_split = restricted[full_pick]["all"]
            deployed_method = gate_split.get("deployed") or "gbdt"
    note = (
        "High wave_af restriction drops HGSVC3/cohort detectability. "
        "Features exclude wave_af, n_alleles, missing_rate. "
        "coverage_m1_train opens only if in-BED n_pos/n_neg >= 300 and the "
        "model beats type_snp with a paired AUROC CI excluding 0."
    )
    payload = {
        "generated_by": "pipeline/human_m1_matched.py",
        "task": (
            "Site-level wave vs HGSVC3 on high wave_af rows, graph-side features "
            "without frequency/cohort columns. Not a coverage label."
        ),
        "features": list(MATCH_FEATURES),
        "freq_features_dropped": list(feat.FREQ_FEATURES),
        "n_unmapped": n_unmapped,
        "restricted": restricted,
        "frequency_matched": frequency,
        "beats_type_snp": bool(all_wins or bed_wins),
        "coverage_m1_train": coverage_open,
        "deploy_full": deploy_full,
        "deployed_method": deployed_method,
        "gate_cuts_in_bed": bed_wins,
        "gate_cuts_all": all_wins,
        "note": note,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    public = public_view(payload)
    PUBLIC.write_text(json.dumps(public, indent=2) + "\n", encoding="utf-8")
    write_model_card(payload)
    maybe_open_gate({**payload, "gate_split": gate_split})
    print(json.dumps(public, indent=2), flush=True)


if __name__ == "__main__":
    main()
