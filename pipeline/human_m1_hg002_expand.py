"""Expand HG002 GIAB-truth labels beyond the five public windows.

T0: 5 Mb high-confidence pilot versus wave HG002 haplotypes. STOP if a region
set of up to 60 Mb would extrapolate to fewer than 300 positives.
T1: tabix Range slices of regions listed in config/hg002_expand.yaml.
T2: cohort-free features; leave-chromosome-out.

Feature groups (same rows):
  A type/length only
  B truth-position density (site_density_500, nearest_truth_distance) =
    label-source adjacent, allowed only as reported-separately
  C wave_density_500 = oracle/label-adjacent, report only, NEVER used for gate
  D reference-sequence context and UCSC annotation overlap, independent of
    both wave outcome and the truth label source

Clean-feature gate (hg002_m1_train) opens ONLY if A+D beats type_snp with a
CI excluding 0, counts are >=300/300, AND D-only beats A-only with a CI
excluding 0. C is never used for that gate. coverage_m1_train is never opened
here. This is single-sample graph self-recall. HG002 may be a
graph-construction member.
"""

from __future__ import annotations

import argparse
import json
from bisect import bisect_left, bisect_right
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import yaml

import giab_highconf
import hg002_annot
import hg002_truth_probe
import human_m1_features as feat
import human_m1_hg002 as base
from wave_vcf_probe import IMAGE, VCF_NAME, RAW as WAVE_RAW

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT / "config" / "hg002_expand.yaml"
PROBE = ROOT / "results" / "human" / "hg002_truth_probe.json"
HEADER = ROOT / "results" / "human" / "wave_vcf_header.json"
PILOT_OUT = ROOT / "results" / "human" / "hg002_expand_pilot.json"
PILOT_PUBLIC = ROOT / "web" / "public" / "hg002_expand_pilot.json"
LABELS = ROOT / "results" / "human" / "hg002_truth_labels_expanded.json"
CLEAN_OUT = ROOT / "results" / "models" / "human_m1_hg002_clean.json"
CLEAN_PUBLIC = ROOT / "web" / "public" / "human_m1_hg002_clean.json"
PUBLIC_LABELS_LIMIT = 10 * 1024 * 1024
SLICE_DIR = Path(r"E:\生物信息学\overnight_raw") / "giab" / "hg002_slices"
PUBLIC_SLICE_DIR = Path(r"E:\生物信息学\overnight_raw") / "giab" / "slices"
PUBLIC_WINDOWS = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
CARD_MARK = "## HG002 GIAB 自召回"
CARD_MARK_CLEAN = "## HG002 无标签邻接特征"
FREQ_BANNED = ("wave_af", "n_alleles", "missing_rate")
BUBBLE_BANNED = ("bubble_member_bp", "bubble_n_members", "bubble_is_tip")
FEATURE_NAMES = (
    "log_ref_len",
    "log_alt_len",
    "log_span",
    "snp",
    "ins",
    "deletion",
    "site_density_500",
    "wave_density_500",
    "nearest_truth_distance",
    "gc_frac",
    "homopolymer_run",
    "dinuc_run",
    "low_complexity",
)
DENSITY_FEATURES = ("site_density_500", "wave_density_500", "nearest_truth_distance")
TYPE_FEATURES = ("log_ref_len", "log_alt_len", "log_span", "snp", "ins", "deletion")
GROUP_A = TYPE_FEATURES
GROUP_B = ("site_density_500", "nearest_truth_distance")
GROUP_C = ("wave_density_500",)
GROUP_D = (
    "ref_homopolymer_run",
    "ref_dinuc_run",
    "gc_50",
    "gc_200",
    "cpg_count_200",
    "ref_low_complexity",
    "in_simple_repeat",
    "in_rmsk",
    "rmsk_class",
    "in_segdup",
)
GROUP_ROLES = {
    "A": "type/length only",
    "B": "label-source adjacent, allowed only as reported-separately",
    "C": "oracle/label-adjacent, report only, NEVER used for gate",
    "D": "sequence/annotation independent of wave outcome and truth positions",
}
MODEL_SPECS = {
    "ad": {"names": GROUP_A + GROUP_D, "groups": ("A", "D"), "role": "clean; this one decides the gate"},
    "abd": {"names": GROUP_A + GROUP_B + GROUP_D, "groups": ("A", "B", "D"), "role": "adds truth-position density; reported separately"},
    "abc_oracle": {"names": GROUP_A + GROUP_B + GROUP_C, "groups": ("A", "B", "C"), "role": "oracle with wave_density_500; report only"},
    "d_only": {"names": GROUP_D, "groups": ("D",), "role": "sequence/annotation only"},
    "a_only": {"names": GROUP_A, "groups": ("A",), "role": "type/length only"},
}
CLEAN_GATE_FEATURES = MODEL_SPECS["ad"]["names"]
FEATURE_INDEX = {name: i for i, name in enumerate(FEATURE_NAMES)}
LOG1P_FEATURES = {
    "site_density_500",
    "wave_density_500",
    "nearest_truth_distance",
    "homopolymer_run",
    "dinuc_run",
    "ref_homopolymer_run",
    "ref_dinuc_run",
    "cpg_count_200",
}
FASTA_CANDIDATES = (
    Path(r"E:\生物信息学\overnight_raw") / "grch38" / "GRCh38.primary_assembly.genome.fa",
    Path(r"E:\生物信息学\overnight_raw") / "grch38" / "hg38.fa",
    Path(r"E:\生物信息学\overnight_raw") / "hs38" / "GCA_000001405.15_GRCh38_no_alt_analysis_set.fna",
)


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def write_json(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def load_config() -> dict:
    return yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))


def dump_config(cfg: dict) -> None:
    CONFIG_PATH.write_text(
        yaml.safe_dump(cfg, sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )


def region_bp(region: dict) -> int:
    return max(0, int(region["end"]) - int(region["start"]) + 1)


def find_fasta() -> Path | None:
    for path in FASTA_CANDIDATES:
        if path.is_file() and path.stat().st_size > 0:
            return path
    return None


def low_complexity(ref: str, alt: str) -> float:
    text = f"{ref or ''}{alt or ''}".upper()
    if not text:
        return 0.0
    counts: dict[str, int] = {}
    for ch in text:
        counts[ch] = counts.get(ch, 0) + 1
    return max(counts.values()) / len(text)


def query_region(
    url_or_path: str,
    chrom: str,
    start: int,
    end: int,
    sample: str,
    mounts: list[tuple[Path, str]] | None = None,
    timeout: int = 900,
) -> str:
    region = f"{chrom}:{int(start)}-{int(end)}"
    return base.docker_bcftools(
        [
            "query",
            "-s",
            sample,
            "-r",
            region,
            "-f",
            "%CHROM\\t%POS\\t%REF\\t%ALT\\t%FILTER\\t[%GT]\\n",
            url_or_path,
        ],
        mounts=mounts,
        timeout=timeout,
    )


def slice_path(kind: str, region_id: str) -> Path:
    return SLICE_DIR / f"{kind}.{region_id}.tsv"


def load_or_query(
    kind: str,
    region_id: str,
    url_or_path: str,
    chrom: str,
    start: int,
    end: int,
    sample: str,
    mounts: list[tuple[Path, str]] | None = None,
) -> list[dict]:
    path = slice_path(kind, region_id)
    if path.is_file() and path.stat().st_size > 0:
        text = path.read_text(encoding="utf-8", errors="replace")
        print(json.dumps({"event": "cache", "kind": kind, "id": region_id, "bytes": path.stat().st_size}), flush=True)
        return base.parse_query_rows(text)
    text = query_region(url_or_path, chrom, start, end, sample, mounts=mounts)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    print(json.dumps({"event": "slice", "kind": kind, "id": region_id, "n_lines": text.count("\n")}), flush=True)
    return base.parse_query_rows(text)


def wave_index_stats() -> dict:
    text = base.docker_bcftools(["index", "-s", f"/vcf/{VCF_NAME}"], mounts=[(WAVE_RAW, "/vcf")], timeout=120)
    rows = []
    for line in text.splitlines():
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        try:
            length = int(parts[1])
            n_records = int(parts[2])
        except ValueError:
            continue
        rows.append({"contig": parts[0], "length": length, "n_records": n_records})
    covered = [row["contig"] for row in rows if row["n_records"] > 0]
    return {
        "image": IMAGE,
        "n_sequences": len(rows),
        "n_covered": len(covered),
        "covered_autosomes": [name for name in covered if name.startswith("chr") and name[3:].isdigit()],
        "rows": rows,
    }


def header_contigs() -> list[str]:
    if HEADER.is_file():
        return list(json.loads(HEADER.read_text(encoding="utf-8")).get("contigs") or [])
    return []


def blocked_intervals() -> dict[str, list[tuple[int, int]]]:
    out: dict[str, list[tuple[int, int]]] = {}
    for window in PUBLIC_WINDOWS:
        chrom = giab_highconf.chrom_key(window["chrom"])
        start = int(window["start"]) - 1 - 1_000_000
        end = int(window["end"]) + 1_000_000
        out.setdefault(chrom, []).append((max(0, start), end))
    return out


def interval_overlap(blocked: list[tuple[int, int]], start0: int, end0: int) -> int:
    total = 0
    for left, right in blocked:
        total += max(0, min(end0, right) - max(start0, left))
    return total


def pick_tiles(bed: dict[str, list[tuple[int, int]]], covered: set[str], cfg: dict, n: int, skip_ids: set[str] | None = None, unique_chroms: bool = False) -> list[dict]:
    skip_ids = skip_ids or set()
    tile_bp = int(cfg.get("tile_bp") or 1_000_000)
    min_frac = float(cfg.get("min_bed_fraction") or 0.95)
    blocked = blocked_intervals()
    ranked: list[tuple[float, int, str, int, int]] = []
    for chrom in (bed.keys()):
        if chrom not in covered:
            continue
        if not (chrom.startswith("chr") and chrom[3:].isdigit()):
            continue
        intervals = bed[chrom]
        chrom_end = max(end for _, end in intervals)
        for start0 in range(0, chrom_end, tile_bp):
            end0 = start0 + tile_bp
            if interval_overlap(blocked.get(chrom) or [], start0, end0):
                continue
            covered_bp = 0
            for left, right in intervals:
                if right <= start0:
                    continue
                if left >= end0:
                    break
                covered_bp += max(0, min(end0, right) - max(start0, left))
            frac = covered_bp / tile_bp
            if frac < min_frac:
                continue
            ranked.append((frac, covered_bp, chrom, start0 + 1, end0))
    ranked.sort(key=lambda item: (-item[0], item[2], item[3]))
    picked = []
    used_chroms: set[str] = set()
    for frac, covered_bp, chrom, start, end in ranked:
        region_id = f"{chrom}_{start // 1_000_000}"
        if region_id in skip_ids:
            continue
        if unique_chroms and chrom in used_chroms:
            continue
        used_chroms.add(chrom)
        picked.append(
            {
                "id": region_id,
                "chrom": chrom,
                "start": start,
                "end": end,
                "bed_overlap_bp": covered_bp,
                "bed_fraction": frac,
            }
        )
        if len(picked) >= n:
            break
    return picked


def cut_intervals(region: dict, bed: dict[str, list[tuple[int, int]]]) -> list[tuple[int, int]]:
    cut = giab_highconf.cut_window(region, bed)
    return [(int(start), int(end)) for start, end in (cut.get("intervals") or [])]


def label_region(
    region: dict,
    bed: dict[str, list[tuple[int, int]]],
    truth_url: str,
    truth_sample: str,
    wave_sample: str,
) -> tuple[list[dict], dict, list[int]]:
    region_id = str(region["id"])
    chrom = giab_highconf.chrom_key(region["chrom"])
    start = int(region["start"])
    end = int(region["end"])
    intervals = cut_intervals(region, bed)
    truth_rows = load_or_query("truth", region_id, truth_url, chrom, start, end, truth_sample)
    wave_rows = load_or_query(
        "wave",
        region_id,
        f"/vcf/{VCF_NAME}",
        chrom,
        start,
        end,
        wave_sample,
        mounts=[(WAVE_RAW, "/vcf")],
    )
    labeled, counts = base.label_truth_rows(truth_rows, wave_rows, intervals, region_id)
    for row in labeled:
        row["chrom"] = chrom
        row["region_start"] = start
        row["region_end"] = end
    wave_pos = sorted({int(row["pos"]) for row in wave_rows})
    counts = dict(counts)
    counts["chrom"] = chrom
    counts["start"] = start
    counts["end"] = end
    counts["bp"] = region_bp(region)
    counts["bed_overlap_bp"] = sum(b - a for a, b in intervals)
    print(json.dumps({"event": "region", "id": region_id, **{k: counts[k] for k in ("n", "n_pos", "n_neg", "n_missing")}}), flush=True)
    return labeled, counts, wave_pos


def nearest_distance(positions: list[int], pos: int) -> int:
    if not positions:
        return 0
    idx = bisect_left(positions, pos)
    left = positions[idx - 1] if idx > 0 else None
    right = positions[idx] if idx < len(positions) and positions[idx] != pos else (positions[idx + 1] if idx + 1 < len(positions) else None)
    if idx < len(positions) and positions[idx] == pos:
        right = positions[idx + 1] if idx + 1 < len(positions) else None
        left = positions[idx - 1] if idx > 0 else None
    choices = [abs(pos - other) for other in (left, right) if other is not None]
    return int(min(choices)) if choices else 0


def attach_features(rows: list[dict], wave_positions: dict[str, list[int]], radius: int = 500) -> list[dict]:
    grouped: dict[str, list[int]] = {}
    for row in rows:
        grouped.setdefault(str(row["region_id"]), []).append(int(row["pos"]))
    for key in grouped:
        grouped[key] = sorted(set(grouped[key]))
    out = []
    for row in rows:
        region_id = str(row["region_id"])
        pos = int(row["pos"])
        truth_pos = grouped.get(region_id) or []
        wave_pos = wave_positions.get(region_id) or []
        density = bisect_right(truth_pos, pos + radius) - bisect_left(truth_pos, pos - radius)
        wave_density = bisect_right(wave_pos, pos + radius) - bisect_left(wave_pos, pos - radius)
        ref = str(row.get("norm_ref") or row.get("ref") or "")
        alt = str(row.get("norm_alt") or row.get("alt") or "")
        extra = dict(row)
        extra.update(
            {
                "site_density_500": density,
                "wave_density_500": wave_density,
                "nearest_truth_distance": nearest_distance(truth_pos, pos),
                "gc_frac": feat.gc_frac(ref, alt),
                "homopolymer_run": max(base.homopolymer_run(ref), base.homopolymer_run(alt)),
                "dinuc_run": max(base.dinuc_run(ref), base.dinuc_run(alt)),
                "low_complexity": low_complexity(ref, alt),
            }
        )
        out.append(extra)
    return out


def matrix(rows: list[dict], names: tuple[str, ...] | None = None) -> tuple[np.ndarray, np.ndarray]:
    names = names or FEATURE_NAMES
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
            elif name in LOG1P_FEATURES:
                values.append(np.log1p(row.get(name) or 0))
            else:
                values.append(float(row.get(name) or 0))
        x.append(values)
        y.append(int(row["y"]))
    return np.asarray(x, dtype=float), np.asarray(y, dtype=int)


def oof_predict(rows: list[dict], names: tuple[str, ...]) -> tuple[dict[str, np.ndarray], dict, dict, np.ndarray]:
    x, y = matrix(rows, names)
    chroms = np.array([str(row["chrom"]) for row in rows])
    snp = np.array([int(row["snp"]) for row in rows])
    oof = {
        "majority": np.zeros(len(rows)),
        "type_snp": np.zeros(len(rows)),
        "gbdt": np.zeros(len(rows)),
        "logit": np.zeros(len(rows)),
    }
    by_chrom = {}
    folds = {}
    held_values = sorted(set(chroms.tolist()))
    for held in held_values:
        train = chroms != held
        test = chroms == held
        folds[held] = {
            "n_train_chroms": int(len(set(chroms[train].tolist()))) if np.any(train) else 0,
            "n_test_chroms": 1 if np.any(test) else 0,
            "n_train": int(train.sum()),
            "n_test": int(test.sum()),
            "held": held,
        }
        if not np.any(test) or not np.any(train) or len(set(y[train].tolist())) < 2:
            folds[held]["skipped"] = True
            continue
        oof["majority"][test] = float(np.mean(y[train]))
        oof["type_snp"][test] = 1.0 - snp[test]
        models = feat.fit_models(x[train], y[train], with_logit=True)
        oof["gbdt"][test] = models["gbdt"].predict_proba(x[test])[:, 1]
        oof["logit"][test] = models["logit"].predict_proba(x[test])[:, 1]
        folds[held]["gbdt_importance"] = [float(v) for v in models["gbdt"].feature_importances_.tolist()]
        by_chrom[held] = {name: feat.score(y[test], oof[name][test]) for name in oof}
        folds[held]["skipped"] = False
        print(json.dumps({"event": "held", "id": held, **{k: folds[held][k] for k in ("n_train", "n_test", "held")}, "gbdt": by_chrom[held]["gbdt"]}), flush=True)
    return oof, by_chrom, folds, y


def subset_scores(y: np.ndarray, oof: dict[str, np.ndarray], mask: np.ndarray) -> dict:
    if not np.any(mask):
        return {name: feat.score(np.array([], dtype=int), np.array([])) for name in oof}
    return {name: feat.score(y[mask], oof[name][mask]) for name in oof}


def public_pilot(payload: dict) -> dict:
    return {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "stop": bool(payload.get("stop")),
        "reason": payload.get("reason"),
        "pilot_bp": payload.get("pilot_bp"),
        "pilot_mb": payload.get("pilot_mb"),
        "n": payload.get("n"),
        "n_pos": payload.get("n_pos"),
        "n_neg": payload.get("n_neg"),
        "pos_per_mb": payload.get("pos_per_mb"),
        "extrapolated_pos_60mb": payload.get("extrapolated_pos_60mb"),
        "max_expand_bp": payload.get("max_expand_bp"),
        "gate": "closed" if payload.get("stop") else "continue",
        "note": payload.get("note"),
        "regions": [item.get("id") for item in (payload.get("regions") or [])],
    }


def public_model(payload: dict) -> dict:
    pooled = payload.get("pooled") or {}
    deployed = payload.get("deployed")
    delta_key = deployed if deployed in {"gbdt", "logit"} else "gbdt"
    delta = ((payload.get("delta_vs_type_snp") or {}).get(delta_key) or {}).get("auroc") or {}
    ci = delta.get("ci") or [None, None]
    by_type = payload.get("by_type") or {}
    ablation = payload.get("ablation") or {}
    return {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "status": payload.get("status"),
        "hg002_m1_train": bool(payload.get("hg002_m1_train")),
        "coverage_m1_train": False,
        "deployed": payload.get("deployed"),
        "split": payload.get("split"),
        "n": payload.get("n"),
        "n_pos": payload.get("n_pos"),
        "n_neg": payload.get("n_neg"),
        "gbdt": (pooled.get("gbdt") or {}).get("auroc"),
        "logit": (pooled.get("logit") or {}).get("auroc"),
        "type_snp": (pooled.get("type_snp") or {}).get("auroc"),
        "delta": delta.get("mean"),
        "lo": ci[0] if len(ci) > 0 else None,
        "hi": ci[1] if len(ci) > 1 else None,
        "snv_n": (by_type.get("snv") or {}).get("n"),
        "snv_gbdt": ((by_type.get("snv") or {}).get("gbdt") or {}).get("auroc"),
        "snv_type_snp": ((by_type.get("snv") or {}).get("type_snp") or {}).get("auroc"),
        "indel_n": (by_type.get("indel") or {}).get("n"),
        "indel_gbdt": ((by_type.get("indel") or {}).get("gbdt") or {}).get("auroc"),
        "indel_type_snp": ((by_type.get("indel") or {}).get("type_snp") or {}).get("auroc"),
        "ablation_no_density": ((ablation.get("no_density") or {}).get("gbdt") or {}).get("auroc"),
        "ablation_type_only": ((ablation.get("type_only") or {}).get("gbdt") or {}).get("auroc"),
        "ablation_collapses_to_type_only": bool(payload.get("ablation_collapses_to_type_only")),
        "n_train_chroms": payload.get("n_train_chroms"),
        "gate": "open" if payload.get("hg002_m1_train") else "closed",
        "note": payload.get("note"),
    }


def replace_section(text: str, marker: str, body: str) -> str:
    if marker not in text:
        return text.rstrip() + "\n\n" + body
    before, rest = text.split(marker, 1)
    nxt = rest.find("\n## ")
    after = rest[nxt:] if nxt >= 0 else ""
    return before.rstrip() + "\n\n" + body.rstrip() + ("\n" + after if after else "\n")


def write_model_card(payload: dict, pilot: dict | None = None) -> None:
    path = ROOT / "docs" / "model-card-m1.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M1\n"
    pooled = payload.get("pooled") or {}
    delta = ((payload.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    by_type = payload.get("by_type") or {}
    by_region = payload.get("by_region_counts") or {}
    ablation = payload.get("ablation") or {}
    region_bits = []
    for key, row in (by_region or {}).items():
        region_bits.append(f"{key} 正 {row.get('n_pos', 0)} / 负 {row.get('n_neg', 0)}（n={row.get('n', 0)}）")
    if payload.get("status") == "compared":
        train_line = (
            f"划分：leave-chromosome-out（每折训练染色体数见 results/models/human_m1_hg002.json 的 folds，最少 {payload.get('n_train_chroms')}）。"
            f"GBDT AUROC {(pooled.get('gbdt') or {}).get('auroc')} vs type_snp {(pooled.get('type_snp') or {}).get('auroc')}，"
            f"差 {delta.get('mean')}（{delta.get('ci')}）。logit {(pooled.get('logit') or {}).get('auroc')}。"
        )
        type_line = (
            f"SNV n={(by_type.get('snv') or {}).get('n')} GBDT {((by_type.get('snv') or {}).get('gbdt') or {}).get('auroc')} vs type_snp {((by_type.get('snv') or {}).get('type_snp') or {}).get('auroc')}；"
            f"indel n={(by_type.get('indel') or {}).get('n')} GBDT {((by_type.get('indel') or {}).get('gbdt') or {}).get('auroc')} vs type_snp {((by_type.get('indel') or {}).get('type_snp') or {}).get('auroc')}。"
            f"去密度 GBDT {((ablation.get('no_density') or {}).get('gbdt') or {}).get('auroc')}；只留类型 {((ablation.get('type_only') or {}).get('gbdt') or {}).get('auroc')}。"
            f"消融塌到只留类型={'是' if payload.get('ablation_collapses_to_type_only') else '否'}。"
        )
    else:
        train_line = "未训练：正负类未同时达到 300，或扩窗可行性未过。"
        type_line = ""
    pilot_line = ""
    if pilot:
        pilot_line = (
            f"扩窗试点 {pilot.get('pilot_mb')} Mb，正 {pilot.get('n_pos')} / 负 {pilot.get('n_neg')}，"
            f"每 Mb 正 {pilot.get('pos_per_mb')}，60 Mb 外推正 {pilot.get('extrapolated_pos_60mb')}。"
            f"{'停止扩窗。' if pilot.get('stop') else '继续扩窗。'}"
        )
    lines = [
        CARD_MARK,
        "",
        "标签是 GIAB HG002 GRCh38 v4.2.1 高置信区内的真变异（het/hom-alt，PASS，SNV+indel）对照 wave VCF 的 HG002 单倍型。正类 = 图未带上同一等位；负类 = 任一 HG002 单倍型带上该等位。缺失基因型丢掉，不填。特征不含 wave_af/n_alleles/missing_rate，也不含标签来源，扩窗区不含气泡特征。",
        "wave VCF 与 Minigraph-Cactus 图同源；GIAB 真值与图独立。HG002 可能是构图用的 HPRC 成员，所以这是训练成员上的图自召回，不是对未见样本的推广，也不是群体覆盖度。",
        f"合池 n={payload.get('n')}（正 {payload.get('n_pos')} / 负 {payload.get('n_neg')}）。按区：{'；'.join(region_bits) if region_bits else '见 json'}。",
        train_line,
        type_line,
        pilot_line,
        f"300/300={'通过' if payload.get('ready_300') else '未通过'}。hg002_m1_train={'开' if payload.get('hg002_m1_train') else '关'}。coverage_m1_train 不复用（这不是群体覆盖度标签）。部署 `{payload.get('deployed')}`。",
        "数字由 pipeline/human_m1_hg002_expand.py 写入 results/models/human_m1_hg002.json 与 results/human/hg002_expand_pilot.json。",
        "",
    ]
    path.write_text(replace_section(existing, CARD_MARK, "\n".join(line for line in lines if line is not None)), encoding="utf-8")


def patch_gates(payload: dict) -> None:
    open_gate = bool(payload.get("hg002_m1_train"))
    note = (
        f"hg002_m1_train {'opened' if open_gate else 'closed'}: HG002 GIAB self-recall "
        f"n_pos={payload.get('n_pos')} n_neg={payload.get('n_neg')} deployed={payload.get('deployed')}. "
        "This is single-sample graph self-recall, not population coverage."
    )
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data.setdefault("gates", {})["hg002_m1_train"] = open_gate
    notes = [item for item in (data.get("notes") or []) if "hg002_m1_train" not in item]
    notes.insert(0, note)
    data["notes"] = notes
    data["generated_by_human_m1_hg002"] = "pipeline/human_m1_hg002_expand.py"
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    compact = public_model(payload)
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        doc.setdefault("metrics", {})["human_m1_hg002"] = compact
        notes_doc = [item for item in (doc.get("notes") or []) if "hg002_m1_train" not in item]
        doc["notes"] = [note] + notes_doc
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def compact_labels(rows: list[dict], summary: dict) -> dict:
    keep = (
        "region_id",
        "chrom",
        "pos",
        "ref",
        "alt",
        "ref_len",
        "alt_len",
        "span",
        "snp",
        "ins",
        "deletion",
        "y",
        "category",
        "norm_pos",
        "norm_ref",
        "norm_alt",
    )
    compact = [{key: row.get(key) for key in keep} for row in rows]
    doc = {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "generated_at": utc_now(),
        "status": "labeled",
        "n": summary["n"],
        "n_pos": summary["n_pos"],
        "n_neg": summary["n_neg"],
        "by_region": summary.get("by_region"),
        "truth_sample": summary.get("truth_sample"),
        "wave_sample": summary.get("wave_sample"),
        "slice_method": "tabix_range",
        "truth_url": summary.get("truth_url"),
        "line": int(summary.get("line") or 300),
        "ready_300": summary["n_pos"] >= 300 and summary["n_neg"] >= 300,
        "fasta_used": False,
        "note": (
            "Positive = GIAB truth alt not carried by either wave HG002 haplotype. "
            "Negative = truth alt present on either haplotype. Missing genotypes excluded. "
            "Wave VCF is Minigraph-Cactus-derived; GIAB truth is independent. "
            "HG002 may be a graph-training member, so this is self-recall, not generalization."
        ),
        "rows": compact,
        "row_storage": "all",
    }
    text = json.dumps(doc, indent=2) + "\n"
    if len(text.encode("utf-8")) <= PUBLIC_LABELS_LIMIT:
        return doc
    rng = np.random.default_rng(feat.SEED)
    pos_rows = [row for row in compact if int(row["y"]) == 1]
    neg_rows = [row for row in compact if int(row["y"]) == 0]
    n_keep = min(400, len(pos_rows), len(neg_rows))
    sample = []
    if n_keep:
        sample.extend(pos_rows[i] for i in rng.choice(len(pos_rows), size=n_keep, replace=False))
        sample.extend(neg_rows[i] for i in rng.choice(len(neg_rows), size=n_keep, replace=False))
    doc["rows"] = sample
    doc["row_storage"] = "seeded_sample"
    doc["n_sample"] = len(sample)
    doc["sample_seed"] = feat.SEED
    doc["note"] = doc["note"] + " Label JSON exceeded 10 MB; stored counts plus a seeded sample."
    return doc


def beats(delta: dict, type_auc: float | None) -> bool:
    return feat._beats_type_snp(delta, type_auc)


def mean_importance(folds: dict, names: tuple[str, ...]) -> dict:
    rows = [item.get("gbdt_importance") for item in folds.values() if item.get("gbdt_importance")]
    if not rows:
        return {"features": {}, "groups": {}}
    arr = np.asarray(rows, dtype=float)
    per_feature = {name: float(arr[:, i].mean()) for i, name in enumerate(names)}
    groups = {
        "A": float(sum(per_feature.get(name, 0.0) for name in GROUP_A)),
        "D": float(sum(per_feature.get(name, 0.0) for name in GROUP_D)),
    }
    return {"features": per_feature, "groups": groups, "n_folds": len(rows)}


def pack_variant_model(y: np.ndarray, oof: dict[str, np.ndarray], rng: np.random.Generator, snp: np.ndarray) -> dict:
    pooled = {name: feat.score(y, oof[name]) for name in oof}
    deltas = {}
    for method in ("gbdt", "logit"):
        if method not in oof:
            continue
        boot = feat.bootstrap_compare(y, oof[method], oof["type_snp"], rng)
        deltas[method] = {"auroc": boot["delta_auroc"], "auprc": boot["delta_auprc"]}
    return {
        "pooled": pooled,
        "delta_vs_type_snp": deltas,
        "by_type": {
            "snv": {"n": int(snp.sum()), **subset_scores(y, oof, snp == 1)},
            "indel": {"n": int((1 - snp).sum()), **subset_scores(y, oof, snp == 0)},
        },
        "beats_type_snp": beats((deltas.get("gbdt") or {}).get("auroc") or {}, (pooled.get("type_snp") or {}).get("auroc")),
    }


def load_wave_positions_from_cache(region_ids: list[str]) -> dict[str, list[int]]:
    out: dict[str, list[int]] = {}
    for region_id in region_ids:
        path = SLICE_DIR / f"wave.{region_id}.tsv"
        if not path.is_file():
            path = PUBLIC_SLICE_DIR / f"wave.{region_id}.tsv"
        if not path.is_file():
            continue
        rows = base.parse_query_rows(path.read_text(encoding="utf-8", errors="replace"))
        out[region_id] = sorted({int(item["pos"]) for item in rows})
    return out


def load_expanded_training_rows() -> tuple[list[dict], dict]:
    if not LABELS.is_file():
        raise SystemExit("results/human/hg002_truth_labels_expanded.json is missing")
    doc = json.loads(LABELS.read_text(encoding="utf-8"))
    rows = list(doc.get("rows") or [])
    if doc.get("row_storage") not in {None, "all"}:
        raise SystemExit("expanded labels are a sample; rerun labeling before clean-feature training")
    if len(rows) != int(doc.get("n") or 0):
        raise SystemExit("expanded label row count does not match n")
    region_ids = sorted({str(row["region_id"]) for row in rows})
    wave_positions = load_wave_positions_from_cache(region_ids)
    summary = {
        "n": int(doc["n"]),
        "n_pos": int(doc["n_pos"]),
        "n_neg": int(doc["n_neg"]),
        "by_region": doc.get("by_region") or {},
        "truth_sample": doc.get("truth_sample"),
        "wave_sample": doc.get("wave_sample"),
        "truth_url": doc.get("truth_url"),
        "line": int(doc.get("line") or 300),
        "density_radius": 500,
        "wave_positions": wave_positions,
    }
    return rows, summary


def public_clean_model(payload: dict) -> dict:
    models = payload.get("models") or {}
    ad = models.get("ad") or {}
    pooled = ad.get("pooled") or {}
    delta = ((ad.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    ci = delta.get("ci") or [None, None]
    d_only = models.get("d_only") or {}
    a_only = models.get("a_only") or {}
    d_vs_a = ((payload.get("d_vs_a") or {}).get("auroc") or {})
    d_ci = d_vs_a.get("ci") or [None, None]
    by_type = ad.get("by_type") or {}
    return {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "status": payload.get("status"),
        "hg002_m1_train": bool(payload.get("hg002_m1_train")),
        "coverage_m1_train": False,
        "deployed": payload.get("deployed"),
        "split": payload.get("split"),
        "n": payload.get("n"),
        "n_pos": payload.get("n_pos"),
        "n_neg": payload.get("n_neg"),
        "ad": (pooled.get("gbdt") or {}).get("auroc"),
        "gbdt": (pooled.get("gbdt") or {}).get("auroc"),
        "logit": (pooled.get("logit") or {}).get("auroc"),
        "type_snp": (pooled.get("type_snp") or {}).get("auroc"),
        "delta": delta.get("mean"),
        "lo": ci[0] if len(ci) > 0 else None,
        "hi": ci[1] if len(ci) > 1 else None,
        "d_only": ((d_only.get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "a_only": ((a_only.get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "d_vs_a": d_vs_a.get("mean"),
        "d_vs_a_lo": d_ci[0] if len(d_ci) > 0 else None,
        "d_vs_a_hi": d_ci[1] if len(d_ci) > 1 else None,
        "abd": (((models.get("abd") or {}).get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "abc_oracle": (((models.get("abc_oracle") or {}).get("pooled") or {}).get("gbdt") or {}).get("auroc"),
        "snv_n": (by_type.get("snv") or {}).get("n"),
        "snv_gbdt": ((by_type.get("snv") or {}).get("gbdt") or {}).get("auroc"),
        "indel_n": (by_type.get("indel") or {}).get("n"),
        "indel_gbdt": ((by_type.get("indel") or {}).get("gbdt") or {}).get("auroc"),
        "importance_A": ((payload.get("ad_importance") or {}).get("groups") or {}).get("A"),
        "importance_D": ((payload.get("ad_importance") or {}).get("groups") or {}).get("D"),
        "gate": "open" if payload.get("hg002_m1_train") else "closed",
        "note": payload.get("note"),
    }


def write_clean_model_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m1.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M1\n"
    models = payload.get("models") or {}
    ad = models.get("ad") or {}
    pooled = ad.get("pooled") or {}
    delta = ((ad.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    d_vs_a = (payload.get("d_vs_a") or {}).get("auroc") or {}
    by_type = ad.get("by_type") or {}
    importance = payload.get("ad_importance") or {}
    lines = [
        CARD_MARK_CLEAN,
        "",
        "同一批 HG002 自召回行，按特征组重训。A=类型/长度；B=真值位点密度（标签来源相邻，只另报）；C=wave_density_500（oracle/标签相邻，只报，从不用来开闸）；D=参考序列上下文与 UCSC 注释重叠（与 wave 召回结果和真值位点都独立）。",
        "wave VCF 与 Minigraph-Cactus 图同源；GIAB 真值与图独立。HG002 可能是构图用的 HPRC 成员，所以这是训练成员上的图自召回，不是对未见样本的推广，也不是群体覆盖度。coverage_m1_train 不复用。",
        f"合池 n={payload.get('n')}（正 {payload.get('n_pos')} / 负 {payload.get('n_neg')}）。划分：leave-chromosome-out。注释来源见 results/human/hg002_annot_probe.json。",
        (
            f"(1) A+D GBDT AUROC {(pooled.get('gbdt') or {}).get('auroc')} vs type_snp {(pooled.get('type_snp') or {}).get('auroc')}，"
            f"差 {delta.get('mean')}（{delta.get('ci')}）。"
            f"(2) A+B+D {(((models.get('abd') or {}).get('pooled') or {}).get('gbdt') or {}).get('auroc')}。"
            f"(3) A+B+C oracle {(((models.get('abc_oracle') or {}).get('pooled') or {}).get('gbdt') or {}).get('auroc')}。"
            f"(4) 只留 D {(((models.get('d_only') or {}).get('pooled') or {}).get('gbdt') or {}).get('auroc')}。"
            f"(5) 只留 A {(((models.get('a_only') or {}).get('pooled') or {}).get('gbdt') or {}).get('auroc')}。"
            f"只留 D 减只留 A {d_vs_a.get('mean')}（{d_vs_a.get('ci')}）。"
        ),
        (
            f"A+D SNV n={(by_type.get('snv') or {}).get('n')} GBDT {((by_type.get('snv') or {}).get('gbdt') or {}).get('auroc')}；"
            f"indel n={(by_type.get('indel') or {}).get('n')} GBDT {((by_type.get('indel') or {}).get('gbdt') or {}).get('auroc')}。"
            f"A+D 特征组重要性 A={(importance.get('groups') or {}).get('A')} D={(importance.get('groups') or {}).get('D')}。"
        ),
        f"300/300={'通过' if payload.get('ready_300') else '未通过'}。A+D 超过 type_snp={'是' if payload.get('ad_beats_type_snp') else '否'}。只留 D 超过只留 A={'是' if payload.get('d_beats_a') else '否'}。hg002_m1_train={'开' if payload.get('hg002_m1_train') else '关'}。coverage_m1_train 不复用。部署 `{payload.get('deployed')}`。旧的 density 模型文件 results/models/human_m1_hg002.json 未改。",
        "数字由 pipeline/human_m1_hg002_expand.py 写入 results/models/human_m1_hg002_clean.json。",
        "",
    ]
    path.write_text(replace_section(existing, CARD_MARK_CLEAN, "\n".join(lines)), encoding="utf-8")


def patch_clean_gates(payload: dict) -> None:
    open_gate = bool(payload.get("hg002_m1_train"))
    note = (
        f"hg002_m1_train {'opened' if open_gate else 'closed'}: HG002 GIAB self-recall "
        f"A+D n_pos={payload.get('n_pos')} n_neg={payload.get('n_neg')} deployed={payload.get('deployed')}. "
        "This is single-sample graph self-recall, not population coverage. coverage_m1_train untouched."
    )
    path = ROOT / "results" / "ml_feasibility.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    coverage = bool((data.get("gates") or {}).get("coverage_m1_train"))
    data.setdefault("gates", {})["hg002_m1_train"] = open_gate
    data["gates"]["coverage_m1_train"] = coverage
    notes = [item for item in (data.get("notes") or []) if "hg002_m1_train" not in item]
    notes.insert(0, note)
    data["notes"] = notes
    data["generated_by_human_m1_hg002_clean"] = "pipeline/human_m1_hg002_expand.py"
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    compact = public_clean_model(payload)
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        doc.setdefault("metrics", {})["human_m1_hg002_clean"] = compact
        notes_doc = [item for item in (doc.get("notes") or []) if "hg002_m1_train" not in item]
        doc["notes"] = [note] + notes_doc
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def train_clean_models(rows: list[dict], summary: dict, annot_meta: dict) -> dict:
    n_pos = int(summary["n_pos"])
    n_neg = int(summary["n_neg"])
    ready = n_pos >= summary["line"] and n_neg >= summary["line"]
    note = (
        "GIAB HG002 small-variant truth versus wave HG002 haplotypes, in-BED only. "
        "Feature groups: A=type/length; B=truth-position density (label-source adjacent, reported separately); "
        "C=wave_density_500 (oracle/label-adjacent, report only, never used for the gate); "
        "D=reference-sequence context and UCSC annotation overlap, independent of wave outcome and truth positions. "
        "The gate uses A+D only. Wave VCF is from the same Minigraph-Cactus graph; GIAB truth is independent of the graph. "
        "HG002 may be in the HPRC release used to build the graph, so this is self-recall on a "
        "training-member sample, not generalization and not population coverage."
    )
    groups = {
        "A": {"names": list(GROUP_A), "role": GROUP_ROLES["A"]},
        "B": {"names": list(GROUP_B), "role": GROUP_ROLES["B"]},
        "C": {"names": list(GROUP_C), "role": GROUP_ROLES["C"]},
        "D": {"names": list(GROUP_D), "role": GROUP_ROLES["D"]},
    }
    if not ready:
        return {
            "generated_by": "pipeline/human_m1_hg002_expand.py",
            "generated_at": utc_now(),
            "status": "labeled",
            "task": "HG002 GIAB truth vs wave HG002 haplotypes (clean feature groups)",
            "split": "leave-chromosome-out",
            "feature_groups": groups,
            "n": len(rows),
            "n_pos": n_pos,
            "n_neg": n_neg,
            "ready_300": False,
            "hg002_m1_train": False,
            "coverage_m1_train": False,
            "deployed": None,
            "annot": annot_meta,
            "line": summary["line"],
            "note": note + " Training stopped: positives and negatives did not both reach 300.",
        }
    featured = attach_features(rows, summary.get("wave_positions") or {}, radius=int(summary.get("density_radius") or 500))
    featured, d_stats = hg002_annot.attach_d_features(featured, summary.get("annot") or {})
    rng = np.random.default_rng(feat.SEED)
    snp = np.array([int(row["snp"]) for row in featured])
    packed_models = {}
    importances = {}
    y_ref = None
    oof_store = {}
    for key, spec in MODEL_SPECS.items():
        oof, by_chrom, folds, y = oof_predict(featured, spec["names"])
        y_ref = y
        packed = pack_variant_model(y, oof, rng, snp)
        packed["by_chrom"] = by_chrom
        packed["folds"] = {held: {k: v for k, v in item.items() if k != "gbdt_importance"} for held, item in folds.items()}
        packed["features"] = list(spec["names"])
        packed["groups"] = list(spec["groups"])
        packed["role"] = spec["role"]
        packed_models[key] = packed
        oof_store[key] = oof
        if key == "ad":
            importances = mean_importance(folds, spec["names"])
    assert y_ref is not None
    d_vs_a_boot = feat.bootstrap_compare(y_ref, oof_store["d_only"]["gbdt"], oof_store["a_only"]["gbdt"], rng)
    d_vs_a = {"auroc": d_vs_a_boot["delta_auroc"], "auprc": d_vs_a_boot["delta_auprc"]}
    ad_beats = bool(packed_models["ad"]["beats_type_snp"])
    d_beats_a = bool(
        (d_vs_a["auroc"].get("mean") or 0) > 0
        and (d_vs_a["auroc"].get("ci") or [0, 0])[0] > 0
    )
    open_gate = ready and ad_beats and d_beats_a
    train_chroms = [
        item["n_train_chroms"]
        for item in (packed_models["ad"].get("folds") or {}).values()
        if not item.get("skipped")
    ]
    return {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "generated_at": utc_now(),
        "status": "compared",
        "task": "HG002 GIAB truth vs wave HG002 haplotypes (clean feature groups)",
        "split": "leave-chromosome-out",
        "feature_groups": groups,
        "models": packed_models,
        "ad_importance": importances,
        "d_vs_a": d_vs_a,
        "annot": {**annot_meta, **d_stats},
        "n": int(y_ref.size),
        "n_pos": int(y_ref.sum()),
        "n_neg": int((1 - y_ref).sum()),
        "ready_300": True,
        "ad_beats_type_snp": ad_beats,
        "d_beats_a": d_beats_a,
        "hg002_m1_train": open_gate,
        "coverage_m1_train": False,
        "deployed": "gbdt" if open_gate else "type_snp",
        "n_train_chroms": int(min(train_chroms)) if train_chroms else 0,
        "by_region_counts": summary.get("by_region"),
        "line": summary["line"],
        "note": note,
    }


def run_clean_features() -> dict:
    rows, summary = load_expanded_training_rows()
    print(json.dumps({"event": "clean_rows", "n": summary["n"], "n_pos": summary["n_pos"], "n_neg": summary["n_neg"]}), flush=True)
    probe_tile = hg002_annot.probe_one_tile()
    if not probe_tile.get("ok"):
        fetched, probe_doc = {}, {
            "generated_by": "pipeline/human_m1_hg002_expand.py",
            "generated_at": utc_now(),
            "status": "not_obtained",
            "source": "UCSC REST",
            "base": hg002_annot.UCSC_BASE,
            "ssl": "certifi",
            "cache_dir": str(hg002_annot.ANNOT_DIR),
            "probe_tile": probe_tile,
            "n_tiles": 0,
            "files": [],
            "note": "UCSC probe failed; annotation tiles were not fetched.",
        }
        hg002_annot.write_probe(probe_doc)
    else:
        fetched, probe_doc = hg002_annot.fetch_all(probe_tile)
    if probe_doc.get("status") == "not_obtained" or not fetched:
        reason = "UCSC annotation/sequence probe failed; D features were not obtained."
        payload = stop_model(reason, {"n": summary["n"], "n_pos": summary["n_pos"], "n_neg": summary["n_neg"], "annot": probe_doc})
        payload["coverage_m1_train"] = False
        write_json(CLEAN_OUT, payload)
        write_json(CLEAN_PUBLIC, public_clean_model(payload))
        print(json.dumps({"event": "stop", "reason": reason, "probe": probe_doc.get("probe_tile")}, indent=2), flush=True)
        return payload
    if probe_doc.get("status") == "partial":
        reason = "UCSC annotation/sequence fetch was partial; D features were not complete."
        payload = stop_model(reason, {"n": summary["n"], "n_pos": summary["n_pos"], "n_neg": summary["n_neg"], "annot": probe_doc})
        write_json(CLEAN_OUT, payload)
        write_json(CLEAN_PUBLIC, public_clean_model(payload))
        print(json.dumps({"event": "stop", "reason": reason}, indent=2), flush=True)
        return payload
    summary["annot"] = fetched
    annot_meta = {key: probe_doc[key] for key in probe_doc if key != "files"}
    annot_meta["n_files"] = len(probe_doc.get("files") or [])
    payload = train_clean_models(rows, summary, annot_meta)
    write_json(CLEAN_OUT, payload)
    write_json(CLEAN_PUBLIC, public_clean_model(payload))
    patch_clean_gates(payload)
    write_clean_model_card(payload)
    print(json.dumps(public_clean_model(payload), indent=2), flush=True)
    return payload


def train_models(rows: list[dict], summary: dict) -> dict:
    n_pos = int(summary["n_pos"])
    n_neg = int(summary["n_neg"])
    ready = n_pos >= summary["line"] and n_neg >= summary["line"]
    note = (
        "GIAB HG002 small-variant truth versus wave HG002 haplotypes, in-BED only. "
        "Wave VCF is from the same Minigraph-Cactus graph; GIAB truth is independent of the graph. "
        "HG002 may be in the HPRC release used to build the graph, so this is self-recall on a "
        "training-member sample, not generalization and not population coverage. "
        "Features exclude wave_af/n_alleles/missing_rate, bubble columns outside the five windows, "
        "and the label source. Split is leave-chromosome-out."
    )
    if not ready:
        return {
            "generated_by": "pipeline/human_m1_hg002_expand.py",
            "generated_at": utc_now(),
            "status": "labeled",
            "task": "HG002 GIAB truth vs wave HG002 haplotypes (expanded in-BED SNV+indel PASS)",
            "split": "leave-chromosome-out",
            "features": list(FEATURE_NAMES),
            "freq_features_dropped": list(FREQ_BANNED),
            "bubble_features_dropped": list(BUBBLE_BANNED),
            "n": len(rows),
            "n_pos": n_pos,
            "n_neg": n_neg,
            "ready_300": False,
            "hg002_m1_train": False,
            "coverage_m1_train": False,
            "deployed": None,
            "by_region_counts": summary.get("by_region"),
            "line": summary["line"],
            "note": note + " Training stopped: positives and negatives did not both reach 300.",
        }
    featured = attach_features(rows, summary.get("wave_positions") or {}, radius=int(summary.get("density_radius") or 500))
    rng = np.random.default_rng(feat.SEED)
    oof, by_chrom, folds, y = oof_predict(featured, FEATURE_NAMES)
    pooled = {name: feat.score(y, oof[name]) for name in oof}
    deltas = {}
    for method in ("gbdt", "logit"):
        boot = feat.bootstrap_compare(y, oof[method], oof["type_snp"], rng)
        deltas[method] = {"auroc": boot["delta_auroc"], "auprc": boot["delta_auprc"]}
    no_density_names = tuple(name for name in FEATURE_NAMES if name not in DENSITY_FEATURES)
    oof_ab, _, _, y_ab = oof_predict(featured, no_density_names)
    oof_type, _, _, _ = oof_predict(featured, TYPE_FEATURES)
    ablation = {
        "no_density": {name: feat.score(y_ab, oof_ab[name]) for name in oof_ab},
        "type_only": {name: feat.score(y, oof_type[name]) for name in oof_type},
    }
    ab_delta = feat.bootstrap_compare(y_ab, oof_ab["gbdt"], oof_ab["type_snp"], rng)["delta_auroc"]
    type_auc = pooled["type_snp"].get("auroc")
    collapses = not beats(ab_delta, (ablation["no_density"].get("type_snp") or {}).get("auroc") or type_auc)
    winner = "type_snp"
    winner_delta = None
    for method in ("gbdt", "logit"):
        delta = deltas[method]["auroc"]
        if beats(delta, type_auc):
            mean = delta.get("mean")
            if winner == "type_snp" or (winner_delta is not None and mean is not None and mean > winner_delta):
                winner = method
                winner_delta = mean
    snp = np.array([row["snp"] for row in featured])
    by_type = {
        "snv": {"n": int(snp.sum()), **subset_scores(y, oof, snp == 1)},
        "indel": {"n": int((1 - snp).sum()), **subset_scores(y, oof, snp == 0)},
    }
    train_chroms = [item["n_train_chroms"] for item in folds.values() if not item.get("skipped")]
    open_gate = winner != "type_snp" and not collapses
    return {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "generated_at": utc_now(),
        "status": "compared",
        "task": "HG002 GIAB truth vs wave HG002 haplotypes (expanded in-BED SNV+indel PASS)",
        "split": "leave-chromosome-out",
        "features": list(FEATURE_NAMES),
        "freq_features_dropped": list(FREQ_BANNED),
        "bubble_features_dropped": list(BUBBLE_BANNED),
        "fasta_window_gc": False,
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "ready_300": True,
        "hg002_m1_train": open_gate,
        "coverage_m1_train": False,
        "deployed": winner if open_gate else "type_snp",
        "pooled": pooled,
        "by_chrom": by_chrom,
        "by_region_counts": summary.get("by_region"),
        "folds": folds,
        "n_train_chroms": int(min(train_chroms)) if train_chroms else 0,
        "delta_vs_type_snp": deltas,
        "by_type": by_type,
        "ablation": ablation,
        "ablation_no_density_delta_vs_type_snp": ab_delta,
        "ablation_collapses_to_type_only": collapses,
        "beats_type_snp": winner != "type_snp",
        "line": summary["line"],
        "note": note,
    }


def load_public_labels() -> list[dict]:
    path = ROOT / "results" / "human" / "hg002_truth_labels.json"
    if not path.is_file():
        return []
    doc = json.loads(path.read_text(encoding="utf-8"))
    return list(doc.get("rows") or [])


def run_pilot(cfg: dict, bed: dict, probe: dict, index: dict, fasta: Path | None) -> dict:
    line = int(cfg.get("line") or 300)
    max_bp = int(cfg.get("max_expand_bp") or 60_000_000)
    regions = list(cfg.get("pilot_regions") or [])
    if not regions:
        raise RuntimeError("config/hg002_expand.yaml has no pilot_regions")
    covered = {row["contig"] for row in (index.get("rows") or []) if row.get("n_records")}
    header = header_contigs()
    for region in regions:
        chrom = giab_highconf.chrom_key(region["chrom"])
        if chrom not in covered:
            raise RuntimeError(f"pilot region {region['id']} chrom {chrom} is absent from the wave tabix index")
    hits = ((probe.get("wave") or {}).get("hg002") or {}).get("hits") or []
    if not hits:
        raise RuntimeError("HG002 is absent from the wave VCF")
    wave_sample = hits[0]["sample"]
    truth_url = ((probe.get("truth") or {}).get("url") or hg002_truth_probe.TRUTH_URL)
    sample = base.truth_sample(truth_url)
    print(json.dumps({"event": "truth_sample", "sample": sample, "wave_sample": wave_sample}), flush=True)
    rows: list[dict] = []
    by_region: dict[str, dict] = {}
    wave_positions: dict[str, list[int]] = {}
    for region in regions:
        labeled, counts, wave_pos = label_region(region, bed, truth_url, sample, wave_sample)
        by_region[str(region["id"])] = counts
        wave_positions[str(region["id"])] = wave_pos
        rows.extend(labeled)
    n_pos = sum(int(row["y"]) for row in rows)
    n_neg = len(rows) - n_pos
    bp = sum(region_bp(region) for region in regions)
    mb = bp / 1_000_000
    pos_per_mb = (n_pos / mb) if mb else 0.0
    extrapolated = pos_per_mb * (max_bp / 1_000_000)
    stop = extrapolated < line
    reason = None
    if stop:
        reason = (
            f"T0 stop: 5 Mb pilot positives extrapolate to {extrapolated} over {max_bp} bp, "
            f"below {line}. Unique high-conf sequence does not yield 300 graph-miss labels."
        )
    note = (
        "Pilot uses GIAB high-confidence unique-sequence tiles listed in config/hg002_expand.yaml. "
        "Wave coverage is the local tabix index, not the header contig list alone. "
        "HG002 GIAB self-recall is not population coverage."
    )
    payload = {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "generated_at": utc_now(),
        "status": "pilot",
        "stop": stop,
        "reason": reason,
        "pilot_bp": bp,
        "pilot_mb": mb,
        "max_expand_bp": max_bp,
        "line": line,
        "n": len(rows),
        "n_pos": n_pos,
        "n_neg": n_neg,
        "pos_per_mb": pos_per_mb,
        "neg_per_mb": (n_neg / mb) if mb else 0.0,
        "extrapolated_pos_60mb": extrapolated,
        "extrapolated_neg_60mb": ((n_neg / mb) * (max_bp / 1_000_000)) if mb else 0.0,
        "fasta_present": bool(fasta),
        "fasta_path": str(fasta) if fasta else None,
        "wave_index": {
            "n_sequences": index.get("n_sequences"),
            "n_covered": index.get("n_covered"),
            "covered_autosomes": index.get("covered_autosomes"),
            "header_contig_count": len(header),
            "header_autosomes_in_index": [
                name for name in (index.get("covered_autosomes") or []) if name in set(header)
            ],
        },
        "regions": [
            {
                "id": region["id"],
                "chrom": region["chrom"],
                "start": region["start"],
                "end": region["end"],
                **(by_region.get(str(region["id"])) or {}),
            }
            for region in regions
        ],
        "by_region": by_region,
        "truth_sample": sample,
        "wave_sample": wave_sample,
        "truth_url": truth_url,
        "slice_method": "tabix_range",
        "note": note if not stop else note + " " + (reason or ""),
        "rows_preview_n": min(len(rows), 0),
        "density_radius": int(cfg.get("density_radius") or 500),
        "wave_positions_n": {key: len(val) for key, val in wave_positions.items()},
    }
    write_json(PILOT_OUT, payload)
    write_json(PILOT_PUBLIC, public_pilot(payload))
    payload["_rows"] = rows
    payload["_wave_positions"] = wave_positions
    return payload


def choose_expand_regions(cfg: dict, bed: dict, covered: set[str], pilot: dict) -> list[dict]:
    existing = list(cfg.get("expand_regions") or [])
    if existing:
        return existing
    line = int(cfg.get("line") or 300)
    max_bp = int(cfg.get("max_expand_bp") or 60_000_000)
    pos_per_mb = float(pilot.get("pos_per_mb") or 0)
    public_rows = load_public_labels() if cfg.get("include_public_windows") else []
    public_pos = sum(int(row.get("y") or 0) for row in public_rows)
    public_neg = len(public_rows) - public_pos
    pilot_pos = int(pilot.get("n_pos") or 0)
    pilot_neg = int(pilot.get("n_neg") or 0)
    chosen = list(cfg.get("pilot_regions") or [])
    if pilot_pos + public_pos >= line and pilot_neg + public_neg >= line:
        cfg["expand_regions"] = [
            {"id": item["id"], "chrom": item["chrom"], "start": int(item["start"]), "end": int(item["end"])}
            for item in chosen
        ]
        dump_config(cfg)
        return chosen
    need_pos = max(0, line - public_pos - pilot_pos)
    if pos_per_mb <= 0:
        need_mb = max_bp / 1_000_000
    else:
        need_mb = min(max_bp / 1_000_000, max(0.0, (need_pos / pos_per_mb) * 1.5))
    n_tiles = int(np.ceil(need_mb))
    n_tiles = min(max(n_tiles, 0), int(max_bp / int(cfg.get("tile_bp") or 1_000_000)))
    skip = {str(item["id"]) for item in chosen}
    extra = pick_tiles(bed, covered, cfg, n=n_tiles, skip_ids=skip, unique_chroms=False)
    chosen = chosen + extra
    bp = sum(region_bp(item) for item in chosen)
    while bp > max_bp and extra:
        extra.pop()
        chosen = list(cfg.get("pilot_regions") or []) + extra
        bp = sum(region_bp(item) for item in chosen)
    cfg["expand_regions"] = [
        {"id": item["id"], "chrom": item["chrom"], "start": int(item["start"]), "end": int(item["end"])}
        for item in chosen
    ]
    dump_config(cfg)
    return chosen


def build_labels(cfg: dict, bed: dict, probe: dict, regions: list[dict], pilot: dict) -> tuple[list[dict], dict]:
    hits = ((probe.get("wave") or {}).get("hg002") or {}).get("hits") or []
    wave_sample = hits[0]["sample"]
    truth_url = ((probe.get("truth") or {}).get("url") or hg002_truth_probe.TRUTH_URL)
    sample = pilot.get("truth_sample") or base.truth_sample(truth_url)
    rows: list[dict] = []
    by_region: dict[str, dict] = {}
    wave_positions: dict[str, list[int]] = dict(pilot.get("_wave_positions") or {})
    seen = set()
    for region in regions:
        region_id = str(region["id"])
        if region_id in (pilot.get("by_region") or {}) and region_id in wave_positions:
            labeled = [row for row in (pilot.get("_rows") or []) if row.get("region_id") == region_id]
            by_region[region_id] = dict(pilot["by_region"][region_id])
            rows.extend(labeled)
            seen.add(region_id)
            continue
        labeled, counts, wave_pos = label_region(region, bed, truth_url, sample, wave_sample)
        by_region[region_id] = counts
        wave_positions[region_id] = wave_pos
        rows.extend(labeled)
        seen.add(region_id)
    if cfg.get("include_public_windows"):
        public_slice = Path(r"E:\生物信息学\overnight_raw") / "giab" / "slices"
        for row in load_public_labels():
            rows.append(row)
        public_counts = {}
        path = ROOT / "results" / "human" / "hg002_truth_labels.json"
        if path.is_file():
            public_counts = json.loads(path.read_text(encoding="utf-8")).get("by_window") or {}
        for key, counts in public_counts.items():
            by_region[f"public_{key}"] = counts
        for window in PUBLIC_WINDOWS:
            region_id = str(window["id"])
            wave_file = public_slice / f"wave.{region_id}.tsv"
            if wave_file.is_file() and region_id not in wave_positions:
                wave_rows = base.parse_query_rows(wave_file.read_text(encoding="utf-8", errors="replace"))
                wave_positions[region_id] = sorted({int(item["pos"]) for item in wave_rows})
    n_pos = sum(int(row["y"]) for row in rows)
    summary = {
        "n": len(rows),
        "n_pos": n_pos,
        "n_neg": len(rows) - n_pos,
        "by_region": by_region,
        "truth_sample": sample,
        "wave_sample": wave_sample,
        "truth_url": truth_url,
        "line": int(cfg.get("line") or 300),
        "density_radius": int(cfg.get("density_radius") or 500),
        "wave_positions": wave_positions,
        "regions": [{"id": item["id"], "chrom": item["chrom"], "start": item["start"], "end": item["end"]} for item in regions],
    }
    return rows, summary


def stop_model(reason: str, extra: dict | None = None) -> dict:
    payload = {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "generated_at": utc_now(),
        "status": "not_obtained",
        "reason": reason,
        "hg002_m1_train": False,
        "coverage_m1_train": False,
        "deployed": None,
        "n": extra.get("n") if extra else 0,
        "n_pos": extra.get("n_pos") if extra else 0,
        "n_neg": extra.get("n_neg") if extra else 0,
        "ready_300": False,
        "note": (
            "HG002 GIAB self-recall expansion did not train. "
            "This is not population coverage."
        ),
    }
    if extra:
        payload.update(extra)
    return payload


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pilot-only", action="store_true")
    parser.add_argument("--probe-annot", action="store_true")
    parser.add_argument("--clean-features", action="store_true")
    args = parser.parse_args(argv)
    if args.probe_annot:
        probe = hg002_annot.probe_one_tile()
        doc = {
            "generated_by": "pipeline/human_m1_hg002_expand.py",
            "generated_at": utc_now(),
            "status": "probed" if probe.get("ok") else "not_obtained",
            "source": "UCSC REST",
            "base": hg002_annot.UCSC_BASE,
            "ssl": "certifi",
            "cache_dir": str(hg002_annot.ANNOT_DIR),
            "probe_tile": probe,
            "n_tiles": 0,
            "files": [],
            "note": "Single 1 Mb tile probe. Whole genome was not fetched.",
        }
        hg002_annot.write_probe(doc)
        print(json.dumps(doc, indent=2), flush=True)
        return
    if args.clean_features:
        run_clean_features()
        return
    cfg = load_config()
    fasta = find_fasta()
    print(json.dumps({"event": "fasta", "present": bool(fasta), "path": str(fasta) if fasta else None}), flush=True)
    if not PROBE.is_file():
        raise SystemExit("results/human/hg002_truth_probe.json is missing")
    probe = json.loads(PROBE.read_text(encoding="utf-8"))
    plan = probe.get("slice_plan") or {}
    if plan.get("method") != "tabix_range":
        raise SystemExit("GIAB truth VCF is not eligible for a full local download; tabix_range is required")
    bed_path = giab_highconf.BED_PATH
    if not bed_path.is_file():
        raise SystemExit(f"GIAB high-confidence BED is missing: {bed_path}")
    bed = giab_highconf.parse_bed(bed_path)
    print(json.dumps({"event": "wave_index", "status": "query"}), flush=True)
    index = wave_index_stats()
    print(json.dumps({"event": "wave_index", "n_covered": index["n_covered"], "n_autosomes": len(index["covered_autosomes"])}), flush=True)
    pilot = run_pilot(cfg, bed, probe, index, fasta)
    if pilot.get("stop"):
        existing = {}
        if base.OUT.is_file():
            existing = json.loads(base.OUT.read_text(encoding="utf-8"))
        payload = {
            "generated_by": "pipeline/human_m1_hg002_expand.py",
            "generated_at": utc_now(),
            "status": existing.get("status") or "labeled",
            "task": existing.get("task") or "HG002 GIAB truth vs wave HG002 haplotypes (in-BED SNV+indel PASS)",
            "split": existing.get("split") or "leave-window-out",
            "n": existing.get("n"),
            "n_pos": existing.get("n_pos"),
            "n_neg": existing.get("n_neg"),
            "ready_300": False,
            "hg002_m1_train": False,
            "coverage_m1_train": False,
            "deployed": None,
            "by_window_counts": existing.get("by_window_counts"),
            "by_region_counts": {item["id"]: item for item in (pilot.get("regions") or [])},
            "line": int(cfg.get("line") or 300),
            "pilot": public_pilot(pilot),
            "note": pilot.get("note"),
        }
        write_model_card(payload, pilot)
        print(json.dumps(public_pilot(pilot), indent=2), flush=True)
        return
    if args.pilot_only:
        print(json.dumps(public_pilot(pilot), indent=2), flush=True)
        return
    covered = {row["contig"] for row in (index.get("rows") or []) if row.get("n_records")}
    regions = choose_expand_regions(cfg, bed, covered, pilot)
    rows, summary = build_labels(cfg, bed, probe, regions, pilot)
    labels_doc = compact_labels(rows, summary)
    write_json(LABELS, labels_doc)
    payload = train_models(rows, summary)
    payload["pilot"] = public_pilot(pilot)
    payload["expand_regions"] = summary["regions"]
    write_json(base.OUT, payload)
    write_json(base.PUBLIC, public_model(payload))
    patch_gates(payload)
    write_model_card(payload, pilot)
    print(json.dumps(public_model(payload), indent=2), flush=True)


if __name__ == "__main__":
    main()
