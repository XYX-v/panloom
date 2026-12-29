"""Graph-side site features for human M1. No new downloads.

Features come from wave alleles.json, bubbles.json, and the GIAB in-BED flag.
The HGSVC3 label source is not a feature. Window one-hot is not a feature.

Labels are wave-VCF site vs HGSVC3 match / graph_only / allele_mismatch.
That is not a coverage or linear-pipeline blind-spot label.

The graph-side claim and any new M1 deploy are valid only if the model
WITHOUT frequency/cohort features {wave_af, n_alleles, missing_rate} still
beats type_snp on the same leave-window-out split with a paired AUROC CI
that excludes 0. Otherwise restore type_snp and keep coverage_m1_train false.
The in-BED coverage gate uses the same reduced-feature rule.
"""

from __future__ import annotations

import json
from bisect import bisect_left, bisect_right
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

import giab_highconf
import human_m1

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "human_m1_features.json"
SEED = 0
N_BOOT = 200
FEATURE_NAMES = (
    "log_ref_len",
    "log_alt_len",
    "log_span",
    "snp",
    "ins",
    "deletion",
    "wave_af",
    "missing_rate",
    "n_alleles",
    "site_density_500",
    "edge_distance",
    "bubble_member_bp",
    "bubble_n_members",
    "bubble_is_tip",
    "gc_frac",
    "in_giab_highconf",
)
FREQ_FEATURES = ("wave_af", "n_alleles", "missing_rate")
FEATURE_INDEX = {name: i for i, name in enumerate(FEATURE_NAMES)}
ABLATIONS = {
    "type_only": ("log_ref_len", "log_alt_len", "log_span", "snp", "ins", "deletion"),
    "minus_freq": tuple(name for name in FEATURE_NAMES if name not in FREQ_FEATURES),
    "wave_af_only": ("wave_af",),
    "freq_only": FREQ_FEATURES,
    "minus_density_edge": tuple(name for name in FEATURE_NAMES if name not in {"site_density_500", "edge_distance"}),
    "minus_in_giab": tuple(name for name in FEATURE_NAMES if name != "in_giab_highconf"),
}
AF_BINS = ("zero", "singleton", "lt_1pct", "1_to_5", "5_to_20", "gt_20")
DECISION_SET = "minus_freq"


def gc_frac(ref: str, alt: str) -> float:
    text = f"{ref or ''}{alt or ''}".upper()
    if not text:
        return 0.0
    return sum(ch in "GC" for ch in text) / len(text)


def load_giab_windows() -> dict:
    path = giab_highconf.OUT
    if not path.is_file():
        return {}
    doc = json.loads(path.read_text(encoding="utf-8"))
    return doc.get("windows") or {}


def site_table(region_id: str, window: dict, giab_windows: dict) -> dict[int, dict]:
    alleles = json.loads((ROOT / "results" / region_id / "alleles.json").read_text(encoding="utf-8"))
    bubbles_path = ROOT / "results" / region_id / "bubbles.json"
    bubbles = {}
    if bubbles_path.is_file():
        for item in json.loads(bubbles_path.read_text(encoding="utf-8")).get("bubbles") or []:
            bubbles[str(item.get("id"))] = item
    sites = alleles.get("sites") or []
    calls = alleles.get("calls") or []
    n_hap = len(calls)
    positions = [int(site["pos"]) for site in sites]
    start = int(window["start"])
    end = int(window["end"])
    intervals = []
    cut = giab_windows.get(region_id) or {}
    for a, b in cut.get("intervals") or []:
        intervals.append((int(a), int(b)))
    table: dict[int, dict] = {}
    for j, site in enumerate(sites):
        pos = int(site["pos"])
        encoded = []
        n_missing = 0
        for row in calls:
            if j >= len(row):
                n_missing += 1
                encoded.append(-1)
                continue
            char = row[j]
            if char in {".", "u", "*"}:
                n_missing += 1
                encoded.append(-1)
            elif char.isdigit():
                encoded.append(int(char))
            else:
                encoded.append(-1)
        called = [value for value in encoded if value >= 0]
        missing_rate = (n_missing / n_hap) if n_hap else 1.0
        n_alleles = len(set(called))
        n_nonref = sum(value != 0 for value in called)
        wave_af = (n_nonref / len(called)) if called else 0.0
        lo = bisect_left(positions, pos - 500)
        hi = bisect_right(positions, pos + 500)
        density = hi - lo
        edge = min(max(pos - start, 0), max(end - pos, 0))
        mapped = None
        for bubble_id in site.get("bubble_ids") or []:
            item = bubbles.get(str(bubble_id))
            if not item:
                continue
            if mapped is None or int(item.get("member_bp") or 0) < int(mapped.get("member_bp") or 0):
                mapped = item
        ref = str(site.get("ref") or "")
        alts = site.get("alt") or []
        alt = str(alts[0] if alts else "")
        in_bed = 0
        if intervals and giab_highconf.contains(intervals, pos):
            in_bed = 1
        table[pos] = {
            "wave_af": wave_af,
            "missing_rate": missing_rate,
            "n_alleles": n_alleles,
            "n_nonref": n_nonref,
            "site_density_500": density,
            "edge_distance": edge,
            "bubble_member_bp": int(mapped.get("member_bp") or 0) if mapped else 0,
            "bubble_n_members": len(mapped.get("members") or []) if mapped else 0,
            "bubble_is_tip": int((mapped or {}).get("kind") == "tip") if mapped else 0,
            "gc_frac": gc_frac(ref, alt),
            "in_giab_highconf": in_bed,
            "ref": ref,
            "alt": alt,
        }
    return table


def attach_features(rows: list[dict]) -> tuple[list[dict], int]:
    giab_windows = load_giab_windows()
    by_region: dict[str, dict[int, dict]] = {}
    n_unmapped = 0
    out = []
    windows = {item["id"]: item for item in human_m1.WINDOWS}
    for row in rows:
        region_id = row["region_id"]
        if region_id not in by_region:
            by_region[region_id] = site_table(region_id, windows[region_id], giab_windows)
        feat = by_region[region_id].get(int(row["pos"]))
        extra = dict(row)
        if feat is None:
            n_unmapped += 1
            extra.update(
                {
                    "wave_af": 0.0,
                    "missing_rate": 1.0,
                    "n_alleles": 0,
                    "n_nonref": 0,
                    "site_density_500": 0,
                    "edge_distance": 0,
                    "bubble_member_bp": 0,
                    "bubble_n_members": 0,
                    "bubble_is_tip": 0,
                    "gc_frac": 0.0,
                    "in_giab_highconf": 0,
                }
            )
        else:
            extra.update(feat)
        out.append(extra)
    return out, n_unmapped


def matrix(rows: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    x = []
    y = []
    for row in rows:
        x.append(
            [
                np.log1p(row["ref_len"]),
                np.log1p(row["alt_len"]),
                np.log1p(row["span"]),
                row["snp"],
                row["ins"],
                row["deletion"],
                row["wave_af"],
                row["missing_rate"],
                row["n_alleles"],
                np.log1p(row["site_density_500"]),
                np.log1p(row["edge_distance"]),
                np.log1p(row["bubble_member_bp"]),
                np.log1p(row["bubble_n_members"]),
                row["bubble_is_tip"],
                row["gc_frac"],
                row["in_giab_highconf"],
            ]
        )
        y.append(row["y"])
    return np.asarray(x, dtype=float), np.asarray(y, dtype=int)


def columns_for(names: tuple[str, ...] | list[str]) -> list[int]:
    return [FEATURE_INDEX[name] for name in names]


def af_bin(row: dict) -> str:
    n_nonref = int(row.get("n_nonref") or 0)
    af = float(row.get("wave_af") or 0.0)
    if n_nonref == 1:
        return "singleton"
    if af <= 0:
        return "zero"
    if af < 0.01:
        return "lt_1pct"
    if af < 0.05:
        return "1_to_5"
    if af < 0.20:
        return "5_to_20"
    return "gt_20"


def wave_af_label_table(rows: list[dict]) -> dict:
    def pack(subset: list[dict]) -> dict:
        out = {}
        for name in AF_BINS:
            part = [row for row in subset if af_bin(row) == name]
            n = len(part)
            n_pos = int(sum(int(row["y"]) for row in part))
            out[name] = {
                "n": n,
                "n_pos": n_pos,
                "n_neg": n - n_pos,
                "frac_pos": (n_pos / n) if n else None,
            }
        return out

    windows = [item["id"] for item in human_m1.WINDOWS]
    in_bed = [row for row in rows if int(row.get("in_giab_highconf") or 0) == 1]
    return {
        "bins": list(AF_BINS),
        "definition": (
            "singleton = exactly one non-reference call among called haplotypes; "
            "zero = no non-reference calls; remaining bins are wave_af."
        ),
        "note": (
            "Positive is graph_only|allele_mismatch versus HGSVC3, not a coverage label. "
            "A falling positive rate as wave_af rises is cohort/HGSVC3 detectability."
        ),
        "pooled": pack(rows),
        "in_bed": pack(in_bed),
        "by_window": {wid: pack([row for row in rows if row["region_id"] == wid]) for wid in windows},
    }


def score(y: np.ndarray, p: np.ndarray) -> dict:
    if y.size == 0 or len(set(y.tolist())) < 2:
        return {"auroc": None, "auprc": None, "n": int(y.size), "n_pos": int(y.sum()) if y.size else 0, "n_neg": int((1 - y).sum()) if y.size else 0}
    return {
        "auroc": float(roc_auc_score(y, p)),
        "auprc": float(average_precision_score(y, p)),
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
    }


def _pack_boot(values: list[float], exclude_zero: bool = False) -> dict:
    if not values:
        packed = {"mean": None, "ci": None, "n": 0}
        if exclude_zero:
            packed["excludes_zero"] = False
        return packed
    arr = np.array(values, dtype=float)
    lo, hi = np.percentile(arr, [2.5, 97.5])
    packed = {"mean": float(arr.mean()), "ci": [float(lo), float(hi)], "n": int(arr.size)}
    if exclude_zero:
        packed["excludes_zero"] = bool(lo > 0 or hi < 0)
    return packed


def bootstrap_compare(y: np.ndarray, p_model: np.ndarray, p_base: np.ndarray, rng: np.random.Generator) -> dict:
    n = int(y.size)
    auroc = []
    auprc = []
    d_auroc = []
    d_auprc = []
    for _ in range(N_BOOT):
        idx = rng.integers(0, n, size=n)
        yy = y[idx]
        if np.unique(yy).size < 2:
            continue
        left_a = roc_auc_score(yy, p_model[idx])
        right_a = roc_auc_score(yy, p_base[idx])
        left_p = average_precision_score(yy, p_model[idx])
        right_p = average_precision_score(yy, p_base[idx])
        auroc.append(float(left_a))
        auprc.append(float(left_p))
        d_auroc.append(float(left_a - right_a))
        d_auprc.append(float(left_p - right_p))
    return {
        "auroc": _pack_boot(auroc),
        "auprc": _pack_boot(auprc),
        "delta_auroc": _pack_boot(d_auroc, exclude_zero=True),
        "delta_auprc": _pack_boot(d_auprc, exclude_zero=True),
    }


def bootstrap_delta(y: np.ndarray, p_model: np.ndarray, p_base: np.ndarray, rng: np.random.Generator, kind: str) -> dict:
    n = int(y.size)
    deltas = []
    for _ in range(N_BOOT):
        idx = rng.integers(0, n, size=n)
        yy = y[idx]
        if np.unique(yy).size < 2:
            continue
        if kind == "auroc":
            left = roc_auc_score(yy, p_model[idx])
            right = roc_auc_score(yy, p_base[idx])
        else:
            left = average_precision_score(yy, p_model[idx])
            right = average_precision_score(yy, p_base[idx])
        deltas.append(float(left - right))
    packed = _pack_boot(deltas, exclude_zero=True)
    return packed


def fit_models(x_train: np.ndarray, y_train: np.ndarray, with_logit: bool = True) -> dict:
    gbdt = XGBClassifier(
        n_estimators=80,
        max_depth=3,
        learning_rate=0.1,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=SEED,
        n_jobs=2,
        eval_metric="logloss",
    )
    gbdt.fit(x_train, y_train)
    out = {"gbdt": gbdt}
    if with_logit:
        logit = Pipeline(
            [
                ("scale", StandardScaler()),
                ("clf", LogisticRegression(max_iter=400, random_state=SEED)),
            ]
        )
        logit.fit(x_train, y_train)
        out["logit"] = logit
    return out


def oof_predict(
    rows: list[dict],
    columns: list[int] | None = None,
    with_logit: bool = True,
) -> tuple[dict[str, np.ndarray], dict, np.ndarray, np.ndarray]:
    x, y = matrix(rows)
    if columns is not None:
        x = x[:, columns]
    regions = np.array([row["region_id"] for row in rows])
    snp = np.array([row["snp"] for row in rows])
    oof = {
        "majority": np.zeros(len(rows)),
        "type_snp": np.zeros(len(rows)),
        "gbdt": np.zeros(len(rows)),
    }
    if with_logit:
        oof["logit"] = np.zeros(len(rows))
    by_window = {}
    for held in [item["id"] for item in human_m1.WINDOWS]:
        train = regions != held
        test = regions == held
        if not np.any(test) or len(set(y[train].tolist())) < 2:
            continue
        oof["majority"][test] = float(np.mean(y[train]))
        oof["type_snp"][test] = 1.0 - snp[test]
        models = fit_models(x[train], y[train], with_logit=with_logit)
        oof["gbdt"][test] = models["gbdt"].predict_proba(x[test])[:, 1]
        if with_logit:
            oof["logit"][test] = models["logit"].predict_proba(x[test])[:, 1]
        by_window[held] = {name: score(y[test], oof[name][test]) for name in oof}
        print(
            json.dumps(
                {
                    "event": "held",
                    "id": held,
                    "n_features": int(x.shape[1]),
                    "gbdt": by_window[held]["gbdt"],
                    "logit": by_window[held].get("logit"),
                }
            ),
            flush=True,
        )
    return oof, by_window, x, y


def _beats_type_snp(delta: dict, type_auc: float | None) -> bool:
    mean = delta.get("mean")
    ci = delta.get("ci")
    return bool(mean is not None and type_auc is not None and mean > 0 and ci and ci[0] > 0)


def summarize_split(
    name: str,
    rows: list[dict],
    rng: np.random.Generator,
    columns: list[int] | None = None,
    with_logit: bool = True,
    paired_ci: bool = False,
) -> dict:
    oof, by_window, _x, y = oof_predict(rows, columns=columns, with_logit=with_logit)
    pooled = {method: score(y, oof[method]) for method in oof}
    deltas = {}
    metric_ci = {}
    learned = [method for method in ("gbdt", "logit") if method in oof]
    for method in learned:
        if paired_ci:
            boot = bootstrap_compare(y, oof[method], oof["type_snp"], rng)
            metric_ci[method] = {"auroc": boot["auroc"], "auprc": boot["auprc"]}
            deltas[method] = {"auroc": boot["delta_auroc"], "auprc": boot["delta_auprc"]}
        else:
            deltas[method] = {
                "auroc": bootstrap_delta(y, oof[method], oof["type_snp"], rng, "auroc"),
                "auprc": bootstrap_delta(y, oof[method], oof["type_snp"], rng, "auprc"),
            }
    type_auc = pooled["type_snp"].get("auroc")
    winner = "type_snp"
    winner_delta = None
    for method in learned:
        delta = deltas[method]["auroc"]
        if _beats_type_snp(delta, type_auc):
            mean = delta.get("mean")
            if winner == "type_snp" or (winner_delta is not None and mean > winner_delta):
                winner = method
                winner_delta = mean
    out = {
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "pooled": pooled,
        "by_window": by_window,
        "delta_vs_type_snp": deltas,
        "beats_type_snp": winner != "type_snp",
        "deployed": winner,
        "split": "leave-window-out",
        "task": name,
    }
    if metric_ci:
        out["metric_ci"] = metric_ci
    return out


def compact_ablation(split: dict) -> dict:
    gbdt = split["pooled"].get("gbdt") or {}
    type_row = split["pooled"].get("type_snp") or {}
    delta = (split.get("delta_vs_type_snp") or {}).get("gbdt") or {}
    return {
        "n": split["n"],
        "n_pos": split["n_pos"],
        "n_neg": split["n_neg"],
        "pooled": {
            "type_snp": type_row,
            "gbdt": gbdt,
            **({"logit": split["pooled"]["logit"]} if "logit" in split["pooled"] else {}),
        },
        "metric_ci": split.get("metric_ci"),
        "delta_vs_type_snp": split.get("delta_vs_type_snp"),
        "beats_type_snp": split["beats_type_snp"],
        "deployed": split["deployed"],
        "split": split["split"],
    }


def patch_deploy(full: dict, feature_names: list[str], note: str) -> None:
    deployed = full["deployed"]
    type_auc = full["pooled"]["type_snp"].get("auroc")
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["human_m1"] = {
        "n": full["n"],
        "n_pos": full["n_pos"],
        "n_neg": full["n_neg"],
        "deployed": deployed,
        "pooled": full["pooled"],
        "features": list(feature_names),
    }
    data["generated_by_human_m1_features"] = "pipeline/human_m1_features.py"
    notes = [
        item
        for item in (data.get("notes") or [])
        if "Human M1 site-level" not in item and "graph-side features" not in item and "Human M1 reduced" not in item
    ]
    notes.insert(
        0,
        f"Human M1 reduced (no {','.join(FREQ_FEATURES)}) leave-window-out deployed {deployed} "
        f"AUROC {full['pooled'][deployed].get('auroc')} vs type_snp {type_auc} "
        f"(n_pos={full['n_pos']}, n_neg={full['n_neg']}). Uncovered remains undefined.",
    )
    data["notes"] = notes
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    m1_path = ROOT / "results" / "models" / "human_m1.json"
    if m1_path.is_file():
        compact = json.loads(m1_path.read_text(encoding="utf-8"))
        compact["deployed"] = deployed
        compact["pooled"] = full["pooled"]
        compact["features"] = (
            "allele length, SNP/indel indicators, and graph-side features without "
            + ",".join(FREQ_FEATURES)
            + "; no window id, no occupancy, no HGSVC3 label"
        )
        compact["generated_by"] = "pipeline/human_m1.py; pipeline/human_m1_features.py"
        compact["note"] = note
        m1_path.write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        doc["metrics"] = doc.get("metrics") or {}
        doc["metrics"]["human_m1"] = {
            "deployed": deployed,
            "n": full["n"],
            "n_pos": full["n_pos"],
            "n_neg": full["n_neg"],
            "pooled": full["pooled"],
            "note": note,
        }
        notes_doc = [
            item
            for item in (doc.get("notes") or [])
            if "Human M1 site-level" not in item and "graph-side features" not in item and "Human M1 reduced" not in item
        ]
        doc["notes"] = [notes[0]] + notes_doc
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def write_coverage_gate(open_gate: bool) -> None:
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data.setdefault("gates", {})["coverage_m1_train"] = bool(open_gate)
    notes = [item for item in (data.get("notes") or []) if "coverage_m1_train" not in item]
    if open_gate:
        notes.insert(
            0,
            "coverage_m1_train opened: in-BED 300/300 and reduced model without "
            f"{','.join(FREQ_FEATURES)} beat type_snp.",
        )
    else:
        notes.insert(
            0,
            "coverage_m1_train closed: reduced model without "
            f"{','.join(FREQ_FEATURES)} did not beat type_snp on in-BED, "
            "or 300/300 failed, or graph-side deploy was rejected as a cohort-size artifact.",
        )
    data["notes"] = notes
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        notes_doc = [item for item in (doc.get("notes") or []) if "coverage_m1_train" not in item]
        doc["notes"] = [notes[0]] + notes_doc
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def _drop_graph_side_notes(notes: list) -> list:
    return [
        item
        for item in notes
        if "graph-side features" not in item and "Human M1 reduced" not in item
    ]


def restore_type_snp() -> None:
    human_m1.main()
    note = (
        "Graph-side deploy requires the model without wave_af/n_alleles/missing_rate "
        "to beat type_snp with a paired AUROC CI excluding 0. That test failed, so "
        "type_snp remains deployed. Occupancy is not used. This is not a coverage label."
    )
    m1_path = ROOT / "results" / "models" / "human_m1.json"
    if m1_path.is_file():
        compact = json.loads(m1_path.read_text(encoding="utf-8"))
        compact["note"] = note
        compact["generated_by"] = "pipeline/human_m1.py; pipeline/human_m1_features.py"
        m1_path.write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["notes"] = _drop_graph_side_notes(list(data.get("notes") or []))
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        if "human_m1" in (doc.get("metrics") or {}):
            doc["metrics"]["human_m1"]["note"] = note
        doc["gates"] = data["gates"]
        doc["notes"] = _drop_graph_side_notes(list(doc.get("notes") or []))
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def write_model_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m1.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M1\n"
    marker = "## 图侧额外特征"
    if marker in existing:
        existing = existing.split(marker)[0].rstrip() + "\n\n"
    else:
        existing = existing.rstrip() + "\n\n"
    old_heads = (
        "## 人类位点级（已部署 type_snp）",
        "## 人类位点级（长度特征部署过 type_snp；图侧特征后部署 gbdt）",
        "## 人类位点级（长度特征部署过 type_snp；去频率特征后部署 gbdt）",
        "## 人类位点级（已部署 type_snp；图侧增益来自频率/队列特征，未部署）",
        "## 人类位点级（wave 对照 HGSVC3；已部署 type_snp；图侧增益来自频率/队列特征，未部署）",
    )
    if payload.get("deployed_full"):
        new_head = "## 人类位点级（长度特征部署过 type_snp；去频率特征后部署 gbdt）"
    else:
        new_head = "## 人类位点级（wave 对照 HGSVC3；已部署 type_snp；图侧增益来自频率/队列特征，未部署）"
    for head in old_heads:
        existing = existing.replace(head, new_head)
    full = payload["full"]
    bed = payload["in_bed"]
    ablation = payload.get("ablation") or {}
    sets = ablation.get("sets") or {}
    minus = (sets.get(DECISION_SET) or {}).get("full") or {}
    minus_bed = (sets.get(DECISION_SET) or {}).get("in_bed") or {}
    freq_only = (sets.get("freq_only") or {}).get("full") or {}
    type_only = (sets.get("type_only") or {}).get("full") or {}
    artifact = not bool(payload.get("graph_side_signal"))
    lines = [
        "## 图侧额外特征（leave-window-out）",
        "",
        "特征来自 wave `alleles.json` / `bubbles.json` 和 GIAB 区内旗标，不含 HGSVC3 标签，不含窗口 one-hot。",
        "标签是 wave 位点对照 HGSVC3 的 match / graph_only / allele_mismatch，不是覆盖度，也不是线性流程盲区。",
        f"特征：{', '.join(FEATURE_NAMES)}。未映射位点 {payload.get('n_unmapped')}。",
        f"全量 n={full['n']}（正 {full['n_pos']} / 负 {full['n_neg']}）。",
        f"type_snp AUROC {full['pooled']['type_snp'].get('auroc')} AUPRC {full['pooled']['type_snp'].get('auprc')}。",
        f"全特征 GBDT AUROC {full['pooled']['gbdt'].get('auroc')} AUPRC {full['pooled']['gbdt'].get('auprc')}；相对 type_snp AUROC 差 {full['delta_vs_type_snp']['gbdt']['auroc'].get('mean')}（{full['delta_vs_type_snp']['gbdt']['auroc'].get('ci')}）。",
        f"logit AUROC {full['pooled']['logit'].get('auroc')} AUPRC {full['pooled']['logit'].get('auprc')}；相对 type_snp AUROC 差 {full['delta_vs_type_snp']['logit']['auroc'].get('mean')}（{full['delta_vs_type_snp']['logit']['auroc'].get('ci')}）。",
        (
            f"消融 type_only GBDT AUROC {(type_only.get('pooled') or {}).get('gbdt', {}).get('auroc')}；"
            f"minus_freq（去掉 {','.join(FREQ_FEATURES)}）AUROC {(minus.get('pooled') or {}).get('gbdt', {}).get('auroc')}，"
            f"差 {(minus.get('delta_vs_type_snp') or {}).get('gbdt', {}).get('auroc', {}).get('mean')}（{(minus.get('delta_vs_type_snp') or {}).get('gbdt', {}).get('auroc', {}).get('ci')}）；"
            f"freq_only AUROC {(freq_only.get('pooled') or {}).get('gbdt', {}).get('auroc')}。"
        ),
        (
            "去掉频率/队列特征后仍超过 type_snp、配对区间不含 0，图侧结构信号成立，部署该缩减模型。"
            if payload.get("graph_side_signal")
            else "去掉频率/队列特征 {wave_af, n_alleles, missing_rate} 后不能超过 type_snp。全特征增益是 HGSVC3/队列可检出性（wave 队列里罕见 ⇒ 易被标成 graph_only），不是线性流程盲区。未部署新的 M1 模型，恢复 type_snp。"
            if artifact
            else "去频率特征后的判定见 ablation。"
        ),
        f"全量部署：`{payload.get('deployed_method')}`。{'已写入 ml_feasibility.json / models.json。' if payload.get('deployed_full') else '未部署图侧模型。'}",
        f"GIAB 区内 n={bed['n']}（正 {bed['n_pos']} / 负 {bed['n_neg']}）。300/300={'通过' if payload.get('in_bed_ready') else '未通过'}。",
        f"区内全特征 type_snp AUROC {bed['pooled']['type_snp'].get('auroc')}；GBDT {bed['pooled']['gbdt'].get('auroc')}；logit {bed['pooled']['logit'].get('auroc')}。",
        f"区内 minus_freq GBDT AUROC {(minus_bed.get('pooled') or {}).get('gbdt', {}).get('auroc')}。",
        (
            "coverage_m1_train=开。区内正负类都过 300，且去掉频率特征后的模型超过 type_snp、配对区间不含 0。"
            if payload.get("coverage_m1_train")
            else "coverage_m1_train=关。区内覆盖度关口要求去掉频率特征后仍超过 type_snp；本标签仍不是覆盖度标签。"
        ),
        "wave_af 分箱阳性率见 results/models/human_m1_features.json 的 wave_af_bins。",
        "数字在 results/models/human_m1_features.json。",
        "",
    ]
    path.write_text(existing + "\n".join(lines), encoding="utf-8")


def main() -> None:
    rows, n_unmapped = attach_features(human_m1.load_rows())
    print(json.dumps({"event": "rows", "n": len(rows), "n_unmapped": n_unmapped}), flush=True)
    full = summarize_split("all labeled sites", rows, np.random.default_rng(SEED), with_logit=True)
    in_bed_rows = [row for row in rows if int(row.get("in_giab_highconf") or 0) == 1]
    bed = summarize_split("GIAB in-BED graph_only|allele_mismatch vs match", in_bed_rows, np.random.default_rng(SEED), with_logit=True)
    in_bed_ready = bed["n_pos"] >= 300 and bed["n_neg"] >= 300
    ablation_sets = {}
    for key, names in ABLATIONS.items():
        print(json.dumps({"event": "ablation", "name": key, "features": list(names)}), flush=True)
        use_logit = key == DECISION_SET
        ablation_sets[key] = {
            "features": list(names),
            "full": compact_ablation(
                summarize_split(
                    f"ablation {key} all labeled sites",
                    rows,
                    np.random.default_rng(SEED),
                    columns=columns_for(names),
                    with_logit=use_logit,
                    paired_ci=True,
                )
            ),
            "in_bed": compact_ablation(
                summarize_split(
                    f"ablation {key} in-BED",
                    in_bed_rows,
                    np.random.default_rng(SEED),
                    columns=columns_for(names),
                    with_logit=use_logit,
                    paired_ci=True,
                )
            ),
        }
    reduced_full = ablation_sets[DECISION_SET]["full"]
    reduced_bed = ablation_sets[DECISION_SET]["in_bed"]
    graph_side_signal = bool(reduced_full.get("beats_type_snp"))
    deployed_full = graph_side_signal
    coverage_open = bool(graph_side_signal and in_bed_ready and reduced_bed.get("beats_type_snp"))
    deployed_method = reduced_full["deployed"] if deployed_full else "type_snp"
    decision_note = (
        "Graph-side deploy is valid only if the model without "
        f"{','.join(FREQ_FEATURES)} beats type_snp with a paired AUROC CI excluding 0. "
        "wave_af-type features measure HGSVC3/cohort detectability when they carry the signal. "
        "The label is not a coverage or blind-spot label."
    )
    payload = {
        "generated_by": "pipeline/human_m1_features.py",
        "task_change": "Site-level wave vs HGSVC3 SNV/indel with graph-side features. Uncovered is undefined.",
        "features": list(FEATURE_NAMES),
        "feature_note": "No HGSVC3 label fields. No window one-hot.",
        "n_unmapped": n_unmapped,
        "full": full,
        "in_bed": bed,
        "in_bed_ready": in_bed_ready,
        "ablation": {
            "rule": (
                "Deploy a graph-side model only if minus_freq "
                f"(full minus {list(FREQ_FEATURES)}) beats type_snp with paired AUROC CI excluding 0. "
                "Otherwise restore type_snp and keep coverage_m1_train false. "
                "The in-BED coverage gate uses the same reduced set."
            ),
            "freq_features": list(FREQ_FEATURES),
            "decision_set": DECISION_SET,
            "graph_side_signal": graph_side_signal,
            "sets": ablation_sets,
        },
        "wave_af_bins": wave_af_label_table(rows),
        "graph_side_signal": graph_side_signal,
        "deployed_full": deployed_full,
        "deployed_method": deployed_method,
        "coverage_m1_train": coverage_open,
        "note": decision_note,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    if deployed_full:
        patch_deploy(reduced_full, list(ABLATIONS[DECISION_SET]), decision_note)
        write_coverage_gate(coverage_open)
    else:
        write_coverage_gate(False)
        restore_type_snp()
        write_coverage_gate(False)
    write_model_card(payload)
    print(
        json.dumps(
            {
                "graph_side_signal": graph_side_signal,
                "deployed_method": deployed_method,
                "full_gbdt": full["pooled"]["gbdt"],
                "minus_freq_gbdt": (reduced_full.get("pooled") or {}).get("gbdt"),
                "freq_only_gbdt": (ablation_sets["freq_only"]["full"].get("pooled") or {}).get("gbdt"),
                "type_only_gbdt": (ablation_sets["type_only"]["full"].get("pooled") or {}).get("gbdt"),
                "in_bed_gbdt": bed["pooled"]["gbdt"],
                "in_bed_minus_freq_gbdt": (reduced_bed.get("pooled") or {}).get("gbdt"),
                "coverage_m1_train": coverage_open,
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
