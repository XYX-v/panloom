"""HG002 GIAB-truth labels versus the wave VCF HG002 haplotypes.

Positive: a GIAB truth alt (het or hom-alt, PASS, SNV or indel, in-BED) that
neither wave HG002 haplotype carries after the same left-trim. Negative: the
truth alt is present on either wave haplotype. Missing wave genotypes are
dropped, never filled.

This is graph self-recall on a sample that may belong to the HPRC release used
to build the Minigraph-Cactus graph. It is not population coverage. Features
exclude cohort frequency columns and the label source.
"""

from __future__ import annotations

import json
import subprocess
from bisect import bisect_left, bisect_right
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import yaml

import giab_highconf
import hg002_truth_probe
import human_m1
import human_m1_features as feat
from wave_alleles import site_overlaps_bubble
from wave_vcf_probe import IMAGE, VCF_NAME, RAW as WAVE_RAW

ROOT = Path(__file__).resolve().parents[1]
PROBE = ROOT / "results" / "human" / "hg002_truth_probe.json"
LABELS = ROOT / "results" / "human" / "hg002_truth_labels.json"
OUT = ROOT / "results" / "models" / "human_m1_hg002.json"
PUBLIC = ROOT / "web" / "public" / "human_m1_hg002.json"
SLICE_DIR = Path(r"E:\生物信息学\overnight_raw") / "giab" / "slices"
WINDOWS = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
LINE = 300
SEED = feat.SEED
DNA = set("ACGTN")
FREQ_BANNED = ("wave_af", "n_alleles", "missing_rate")
FEATURE_NAMES = (
    "log_ref_len",
    "log_alt_len",
    "log_span",
    "snp",
    "ins",
    "deletion",
    "site_density_500",
    "edge_distance",
    "bubble_member_bp",
    "bubble_n_members",
    "bubble_is_tip",
    "gc_frac",
    "homopolymer_run",
    "dinuc_run",
)
CARD_MARK = "## HG002 GIAB 自召回"


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def compact_seq(text: str, limit: int = 16) -> str:
    value = text or ""
    if len(value) <= limit:
        return value
    return f"N:{len(value)}"


def is_snv_indel(ref: str, alt: str) -> bool:
    if not ref or not alt:
        return False
    if "<" in ref or "<" in alt or "*" in alt or alt == ".":
        return False
    return all(ch.upper() in DNA for ch in ref + alt)


def normalize_allele(pos: int, ref: str, alt: str) -> tuple[int, str, str]:
    ref_n = (ref or "").upper()
    alt_n = (alt or "").upper()
    while len(ref_n) > 1 and len(alt_n) > 1 and ref_n[-1] == alt_n[-1]:
        ref_n = ref_n[:-1]
        alt_n = alt_n[:-1]
    shift = 0
    while len(ref_n) > 1 and len(alt_n) > 1 and ref_n[0] == alt_n[0]:
        ref_n = ref_n[1:]
        alt_n = alt_n[1:]
        shift += 1
    return int(pos) + shift, ref_n, alt_n


def gt_indices(gt: str | None) -> list[int] | None:
    if gt is None:
        return None
    token = str(gt).strip().split(":")[0]
    if not token or token in {".", "./.", ".|."}:
        return None
    parts = token.replace("|", "/").split("/")
    if any(part in {"", "."} for part in parts):
        return None
    try:
        return [int(part) for part in parts]
    except ValueError:
        return None


def allele_at(ref: str, alts: list[str], index: int) -> str | None:
    if index == 0:
        return ref
    if 1 <= index <= len(alts):
        return alts[index - 1]
    return None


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


def dinuc_run(seq: str) -> int:
    text = (seq or "").upper()
    best = 0
    if len(text) < 2:
        return 0
    i = 0
    while i + 1 < len(text):
        pair = text[i : i + 2]
        run = 1
        j = i + 2
        while j + 1 < len(text) and text[j : j + 2] == pair:
            run += 1
            j += 2
        if run > best:
            best = run
        i += 1
    return best


def docker_bcftools(args: list[str], mounts: list[tuple[Path, str]] | None = None, timeout: int = 300) -> str:
    command = ["docker", "run", "--rm", "-e", "HTS_USER_AGENT=PanLoom/0.1"]
    for host, dest in mounts or []:
        command.extend(["-v", f"{host}:{dest}:ro"])
    command.extend([IMAGE, "bcftools", *args])
    result = subprocess.run(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=timeout,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr or result.stdout or f"docker exited {result.returncode}")
    return result.stdout


def parse_alts(text: str) -> list[str]:
    return [part for part in (text or "").split(",") if part and part != "."]


def parse_query_rows(text: str) -> list[dict]:
    rows = []
    for line in text.splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        if len(parts) < 6:
            continue
        try:
            pos = int(parts[1])
        except ValueError:
            continue
        rows.append(
            {
                "chrom": parts[0],
                "pos": pos,
                "ref": parts[2],
                "alts": parse_alts(parts[3]),
                "filter": parts[4],
                "gt": parts[5],
            }
        )
    return rows


def query_region(url_or_path: str, chrom: str, start: int, end: int, sample: str, mounts: list[tuple[Path, str]] | None = None) -> str:
    region = f"{chrom}:{int(start)}-{int(end)}"
    return docker_bcftools(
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
        timeout=300,
    )


def slice_path(kind: str, region_id: str) -> Path:
    return SLICE_DIR / f"{kind}.{region_id}.tsv"


def load_or_query(kind: str, region_id: str, url_or_path: str, chrom: str, start: int, end: int, sample: str, mounts: list[tuple[Path, str]] | None = None) -> list[dict]:
    path = slice_path(kind, region_id)
    if path.is_file() and path.stat().st_size > 0:
        text = path.read_text(encoding="utf-8", errors="replace")
        print(json.dumps({"event": "cache", "kind": kind, "id": region_id, "bytes": path.stat().st_size}), flush=True)
        return parse_query_rows(text)
    text = query_region(url_or_path, chrom, start, end, sample, mounts=mounts)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    print(json.dumps({"event": "slice", "kind": kind, "id": region_id, "n_lines": text.count("\n")}), flush=True)
    return parse_query_rows(text)


def truth_sample(url: str) -> str:
    samples = [line.strip() for line in docker_bcftools(["query", "-l", url], timeout=120).splitlines() if line.strip()]
    for name in samples:
        if name.upper() in {"HG002", "NA24385"}:
            return name
    if len(samples) == 1:
        return samples[0]
    raise RuntimeError(f"GIAB truth VCF has no HG002/NA24385 sample: {samples[:8]}")


def wave_index(rows: list[dict]) -> dict:
    carried: set[tuple[int, str, str]] = set()
    missing_pos: set[int] = set()
    called_pos: set[int] = set()
    for row in rows:
        indices = gt_indices(row.get("gt"))
        pos = int(row["pos"])
        if indices is None:
            missing_pos.add(pos)
            continue
        called_pos.add(pos)
        ref = str(row.get("ref") or "")
        alts = list(row.get("alts") or [])
        for index in indices:
            if index <= 0:
                continue
            alt = allele_at(ref, alts, index)
            if not alt or not is_snv_indel(ref, alt):
                continue
            carried.add(normalize_allele(pos, ref, alt))
    return {"carried": carried, "missing_pos": missing_pos, "called_pos": called_pos}


def label_truth_rows(truth_rows: list[dict], wave_rows: list[dict], intervals: list[tuple[int, int]], region_id: str) -> tuple[list[dict], dict]:
    index = wave_index(wave_rows)
    n_pass = n_in_bed = n_skipped_homref = n_missing = n_not_snv = 0
    labeled = []
    for row in truth_rows:
        filt = str(row.get("filter") or "")
        if filt not in {"PASS", "."}:
            continue
        n_pass += 1
        pos = int(row["pos"])
        if not giab_highconf.contains(intervals, pos):
            continue
        n_in_bed += 1
        indices = gt_indices(row.get("gt"))
        if indices is None:
            n_missing += 1
            continue
        alts_used = sorted({idx for idx in indices if idx > 0})
        if not alts_used:
            n_skipped_homref += 1
            continue
        if pos in index["missing_pos"]:
            n_missing += 1
            continue
        ref = str(row.get("ref") or "")
        alts = list(row.get("alts") or [])
        for alt_i in alts_used:
            alt = allele_at(ref, alts, alt_i)
            if not alt or not is_snv_indel(ref, alt):
                n_not_snv += 1
                continue
            key = normalize_allele(pos, ref, alt)
            matched = key in index["carried"]
            ref_len = len(ref)
            alt_len = len(alt)
            labeled.append(
                {
                    "region_id": region_id,
                    "chrom": row.get("chrom"),
                    "pos": pos,
                    "ref": compact_seq(ref),
                    "alt": compact_seq(alt),
                    "ref_len": ref_len,
                    "alt_len": alt_len,
                    "span": abs(alt_len - ref_len),
                    "snp": int(ref_len == 1 and alt_len == 1),
                    "ins": int(alt_len > ref_len),
                    "deletion": int(ref_len > alt_len),
                    "y": 0 if matched else 1,
                    "category": "match" if matched else "miss",
                    "truth_gt": row.get("gt"),
                    "norm_pos": key[0],
                    "norm_ref": compact_seq(key[1]),
                    "norm_alt": compact_seq(key[2]),
                }
            )
    n_pos = sum(int(item["y"]) for item in labeled)
    counts = {
        "n_truth_rows": len(truth_rows),
        "n_wave_rows": len(wave_rows),
        "n_pass": n_pass,
        "n_in_bed": n_in_bed,
        "n_skipped_homref": n_skipped_homref,
        "n_missing": n_missing,
        "n_not_snv": n_not_snv,
        "n": len(labeled),
        "n_pos": n_pos,
        "n_neg": len(labeled) - n_pos,
    }
    return labeled, counts


def load_intervals(highconf: dict, region_id: str) -> list[tuple[int, int]]:
    cut = (highconf.get("windows") or {}).get(region_id) or {}
    return [(int(start), int(end)) for start, end in (cut.get("intervals") or [])]


def graph_context(region_id: str, window: dict) -> dict:
    alleles_path = ROOT / "results" / region_id / "alleles.json"
    bubbles_path = ROOT / "results" / region_id / "bubbles.json"
    positions: list[int] = []
    bubbles: list[dict] = []
    if alleles_path.is_file():
        alleles = json.loads(alleles_path.read_text(encoding="utf-8"))
        positions = [int(site["pos"]) for site in (alleles.get("sites") or [])]
    if bubbles_path.is_file():
        bubbles = json.loads(bubbles_path.read_text(encoding="utf-8")).get("bubbles") or []
    return {
        "positions": positions,
        "bubbles": bubbles,
        "start": int(window["start"]),
        "end": int(window["end"]),
    }


def attach_features(rows: list[dict]) -> list[dict]:
    windows = {item["id"]: item for item in WINDOWS}
    cache: dict[str, dict] = {}
    out = []
    for row in rows:
        region_id = str(row["region_id"])
        if region_id not in cache:
            cache[region_id] = graph_context(region_id, windows[region_id])
        ctx = cache[region_id]
        pos = int(row["pos"])
        positions = ctx["positions"]
        density = bisect_right(positions, pos + 500) - bisect_left(positions, pos - 500)
        edge = min(max(pos - ctx["start"], 0), max(ctx["end"] - pos, 0))
        mapped = None
        for bubble in ctx["bubbles"]:
            if not site_overlaps_bubble(pos, bubble):
                continue
            if mapped is None or int(bubble.get("member_bp") or 0) < int(mapped.get("member_bp") or 0):
                mapped = bubble
        ref = str(row.get("norm_ref") or row.get("ref") or "")
        alt = str(row.get("norm_alt") or row.get("alt") or "")
        extra = dict(row)
        extra.update(
            {
                "site_density_500": density,
                "edge_distance": edge,
                "bubble_member_bp": int(mapped.get("member_bp") or 0) if mapped else 0,
                "bubble_n_members": len(mapped.get("members") or []) if mapped else 0,
                "bubble_is_tip": int((mapped or {}).get("kind") == "tip") if mapped else 0,
                "gc_frac": feat.gc_frac(ref, alt),
                "homopolymer_run": max(homopolymer_run(ref), homopolymer_run(alt)),
                "dinuc_run": max(dinuc_run(ref), dinuc_run(alt)),
            }
        )
        out.append(extra)
    return out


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
                np.log1p(row["site_density_500"]),
                np.log1p(row["edge_distance"]),
                np.log1p(row["bubble_member_bp"]),
                np.log1p(row["bubble_n_members"]),
                row["bubble_is_tip"],
                row["gc_frac"],
                np.log1p(row["homopolymer_run"]),
                np.log1p(row["dinuc_run"]),
            ]
        )
        y.append(row["y"])
    return np.asarray(x, dtype=float), np.asarray(y, dtype=int)


def oof_predict(rows: list[dict]) -> tuple[dict[str, np.ndarray], dict, dict, np.ndarray]:
    x, y = matrix(rows)
    regions = np.array([row["region_id"] for row in rows])
    snp = np.array([row["snp"] for row in rows])
    oof = {
        "majority": np.zeros(len(rows)),
        "type_snp": np.zeros(len(rows)),
        "gbdt": np.zeros(len(rows)),
        "logit": np.zeros(len(rows)),
    }
    by_window = {}
    folds = {}
    window_ids = [item["id"] for item in WINDOWS]
    for held in window_ids:
        train = regions != held
        test = regions == held
        n_train_windows = int(len(set(regions[train].tolist()))) if np.any(train) else 0
        folds[held] = {
            "n_train_windows": n_train_windows,
            "n_test_windows": 1 if np.any(test) else 0,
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
        by_window[held] = {name: feat.score(y[test], oof[name][test]) for name in oof}
        folds[held]["skipped"] = False
        print(json.dumps({"event": "held", "id": held, **folds[held], "gbdt": by_window[held]["gbdt"]}), flush=True)
    return oof, by_window, folds, y


def subset_scores(y: np.ndarray, oof: dict[str, np.ndarray], mask: np.ndarray) -> dict:
    if not np.any(mask):
        return {name: feat.score(np.array([], dtype=int), np.array([])) for name in oof}
    return {name: feat.score(y[mask], oof[name][mask]) for name in oof}


def public_view(payload: dict) -> dict:
    pooled = payload.get("pooled") or {}
    delta = ((payload.get("delta_vs_type_snp") or {}).get(payload.get("deployed") or "gbdt") or {}).get("auroc") or {}
    if payload.get("deployed") == "type_snp":
        delta = ((payload.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    ci = delta.get("ci") or [None, None]
    by_type = payload.get("by_type") or {}
    return {
        "generated_by": "pipeline/human_m1_hg002.py",
        "status": payload.get("status"),
        "hg002_m1_train": bool(payload.get("hg002_m1_train")),
        "coverage_m1_train": False,
        "deployed": payload.get("deployed"),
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
        "n_train_windows": payload.get("n_train_windows"),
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


def write_model_card(payload: dict) -> None:
    path = ROOT / "docs" / "model-card-m1.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# Model card: M1\n"
    pooled = payload.get("pooled") or {}
    delta = ((payload.get("delta_vs_type_snp") or {}).get("gbdt") or {}).get("auroc") or {}
    by_type = payload.get("by_type") or {}
    by_window = payload.get("by_window_counts") or {}
    window_bits = []
    for item in WINDOWS:
        row = (by_window or {}).get(item["id"]) or {}
        window_bits.append(
            f"{item['id']} 正 {row.get('n_pos', 0)} / 负 {row.get('n_neg', 0)}（n={row.get('n', 0)}）"
        )
    lines = [
        CARD_MARK,
        "",
        "标签是 GIAB HG002 GRCh38 v4.2.1 高置信区内的真变异（het/hom-alt，PASS，SNV+indel）对照 wave VCF 的 HG002 单倍型。正类 = 图未带上同一等位；负类 = 任一 HG002 单倍型带上该等位。缺失基因型丢掉，不填。特征不含 wave_af/n_alleles/missing_rate，也不含标签来源。",
        "wave VCF 与 Minigraph-Cactus 图同源；GIAB 真值与图独立。HG002 可能是构图用的 HPRC 成员，所以这是训练成员上的图自召回，不是对未见样本的推广，也不是群体覆盖度。",
        f"合池 n={payload.get('n')}（正 {payload.get('n_pos')} / 负 {payload.get('n_neg')}）。按窗：{'；'.join(window_bits)}。",
        (
            f"leave-window-out：每个测试折 1 个窗口，训练折窗口数见 results/models/human_m1_hg002.json 的 folds（每折训练窗 {payload.get('n_train_windows')}）。GBDT AUROC {(pooled.get('gbdt') or {}).get('auroc')} vs type_snp {(pooled.get('type_snp') or {}).get('auroc')}，差 {delta.get('mean')}（{delta.get('ci')}）。logit {(pooled.get('logit') or {}).get('auroc')}。"
            if pooled
            else "未训练：正负类未同时达到 300，没有 leave-window-out 折。"
        ),
        (
            f"SNV n={(by_type.get('snv') or {}).get('n')} GBDT {((by_type.get('snv') or {}).get('gbdt') or {}).get('auroc')} vs type_snp {((by_type.get('snv') or {}).get('type_snp') or {}).get('auroc')}；"
            f"indel n={(by_type.get('indel') or {}).get('n')} GBDT {((by_type.get('indel') or {}).get('gbdt') or {}).get('auroc')} vs type_snp {((by_type.get('indel') or {}).get('type_snp') or {}).get('auroc')}。"
            if by_type
            else ""
        ),
        f"300/300={'通过' if payload.get('ready_300') else '未通过'}。hg002_m1_train={'开' if payload.get('hg002_m1_train') else '关'}。coverage_m1_train 不复用（这不是群体覆盖度标签）。部署 `{payload.get('deployed')}`。",
        "数字由 pipeline/human_m1_hg002.py 写入 results/models/human_m1_hg002.json。",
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
    data["generated_by_human_m1_hg002"] = "pipeline/human_m1_hg002.py"
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    compact = public_view(payload)
    for models_path in (ROOT / "results" / "models.json", ROOT / "web" / "public" / "models.json"):
        if not models_path.is_file():
            continue
        doc = json.loads(models_path.read_text(encoding="utf-8"))
        doc["gates"] = data["gates"]
        doc.setdefault("metrics", {})["human_m1_hg002"] = compact
        notes_doc = [item for item in (doc.get("notes") or []) if "hg002_m1_train" not in item]
        doc["notes"] = [note] + notes_doc
        models_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def write_json(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def stop_payload(reason: str, extra: dict | None = None) -> dict:
    payload = {
        "generated_by": "pipeline/human_m1_hg002.py",
        "generated_at": utc_now(),
        "status": "not_obtained",
        "reason": reason,
        "hg002_m1_train": False,
        "coverage_m1_train": False,
        "deployed": None,
        "n": 0,
        "n_pos": 0,
        "n_neg": 0,
        "ready_300": False,
        "note": (
            "HG002 GIAB self-recall did not run to a trained model. "
            "This is not population coverage."
        ),
    }
    if extra:
        payload.update(extra)
    return payload


def build_labels(probe: dict) -> tuple[list[dict], dict]:
    plan = probe.get("slice_plan") or {}
    if plan.get("method") != "tabix_range" and not plan.get("may_download_local"):
        raise RuntimeError(plan.get("reason") or "no allowed fetch method for GIAB truth VCF")
    if plan.get("method") != "tabix_range":
        raise RuntimeError("GIAB truth VCF is not eligible for a full local download; tabix_range is required")
    hits = ((probe.get("wave") or {}).get("hg002") or {}).get("hits") or []
    if not hits:
        raise RuntimeError("HG002 is absent from the wave VCF")
    wave_sample = hits[0]["sample"]
    truth_url = ((probe.get("truth") or {}).get("url") or hg002_truth_probe.TRUTH_URL)
    sample = truth_sample(truth_url)
    print(json.dumps({"event": "truth_sample", "sample": sample, "wave_sample": wave_sample}), flush=True)
    highconf = json.loads(giab_highconf.OUT.read_text(encoding="utf-8")) if giab_highconf.OUT.is_file() else {}
    if highconf.get("status") != "compared":
        raise RuntimeError("GIAB high-confidence BED is not cut")
    wave_vcf = f"/vcf/{VCF_NAME}"
    wave_mounts = [(WAVE_RAW, "/vcf")]
    rows: list[dict] = []
    by_window: dict[str, dict] = {}
    for window in WINDOWS:
        region_id = window["id"]
        chrom = giab_highconf.chrom_key(window["chrom"])
        start = int(window["start"])
        end = int(window["end"])
        intervals = load_intervals(highconf, region_id)
        truth_rows = load_or_query("truth", region_id, truth_url, chrom, start, end, sample)
        wave_rows = load_or_query("wave", region_id, wave_vcf, chrom, start, end, wave_sample, mounts=wave_mounts)
        labeled, counts = label_truth_rows(truth_rows, wave_rows, intervals, region_id)
        by_window[region_id] = counts
        rows.extend(labeled)
        print(json.dumps({"event": "window", "id": region_id, **counts}), flush=True)
    n_pos = sum(int(row["y"]) for row in rows)
    summary = {
        "n": len(rows),
        "n_pos": n_pos,
        "n_neg": len(rows) - n_pos,
        "by_window": by_window,
        "truth_sample": sample,
        "wave_sample": wave_sample,
        "slice_method": "tabix_range",
        "truth_url": truth_url,
    }
    return rows, summary


def train_or_stop(rows: list[dict], summary: dict) -> dict:
    n_pos = int(summary["n_pos"])
    n_neg = int(summary["n_neg"])
    ready = n_pos >= LINE and n_neg >= LINE
    note = (
        "GIAB HG002 small-variant truth versus wave HG002 haplotypes, in-BED only. "
        "Wave VCF is from the same Minigraph-Cactus graph; GIAB truth is independent of the graph. "
        "HG002 may be in the HPRC release used to build the graph, so this is self-recall on a "
        "training-member sample, not generalization and not population coverage. "
        "Features exclude wave_af/n_alleles/missing_rate and the label source."
    )
    if not ready:
        return {
            "generated_by": "pipeline/human_m1_hg002.py",
            "generated_at": utc_now(),
            "status": "labeled",
            "task": "HG002 GIAB truth vs wave HG002 haplotypes (in-BED SNV+indel PASS)",
            "split": "leave-window-out",
            "features": list(FEATURE_NAMES),
            "freq_features_dropped": list(FREQ_BANNED),
            "n": len(rows),
            "n_pos": n_pos,
            "n_neg": n_neg,
            "ready_300": False,
            "hg002_m1_train": False,
            "coverage_m1_train": False,
            "deployed": None,
            "by_window_counts": summary.get("by_window"),
            "line": LINE,
            "note": note + " Training stopped: positives and negatives did not both reach 300.",
        }
    featured = attach_features(rows)
    rng = np.random.default_rng(SEED)
    oof, by_window, folds, y = oof_predict(featured)
    pooled = {name: feat.score(y, oof[name]) for name in oof}
    deltas = {}
    for method in ("gbdt", "logit"):
        boot = feat.bootstrap_compare(y, oof[method], oof["type_snp"], rng)
        deltas[method] = {"auroc": boot["delta_auroc"], "auprc": boot["delta_auprc"]}
    type_auc = pooled["type_snp"].get("auroc")
    winner = "type_snp"
    winner_delta = None
    for method in ("gbdt", "logit"):
        delta = deltas[method]["auroc"]
        if feat._beats_type_snp(delta, type_auc):
            mean = delta.get("mean")
            if winner == "type_snp" or (winner_delta is not None and mean is not None and mean > winner_delta):
                winner = method
                winner_delta = mean
    snp = np.array([row["snp"] for row in featured])
    by_type = {
        "snv": {"n": int(snp.sum()), **subset_scores(y, oof, snp == 1)},
        "indel": {"n": int((1 - snp).sum()), **subset_scores(y, oof, snp == 0)},
    }
    train_windows = [item["n_train_windows"] for item in folds.values() if not item.get("skipped")]
    open_gate = winner != "type_snp"
    return {
        "generated_by": "pipeline/human_m1_hg002.py",
        "generated_at": utc_now(),
        "status": "compared",
        "task": "HG002 GIAB truth vs wave HG002 haplotypes (in-BED SNV+indel PASS)",
        "split": "leave-window-out",
        "features": list(FEATURE_NAMES),
        "freq_features_dropped": list(FREQ_BANNED),
        "n": int(y.size),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "ready_300": True,
        "hg002_m1_train": open_gate,
        "coverage_m1_train": False,
        "deployed": winner,
        "pooled": pooled,
        "by_window": by_window,
        "by_window_counts": summary.get("by_window"),
        "folds": folds,
        "n_train_windows": int(min(train_windows)) if train_windows else 0,
        "delta_vs_type_snp": deltas,
        "by_type": by_type,
        "beats_type_snp": open_gate,
        "line": LINE,
        "note": note,
    }


def main() -> None:
    if not PROBE.is_file():
        payload = stop_payload("results/human/hg002_truth_probe.json is missing")
        write_json(OUT, payload)
        write_json(PUBLIC, public_view(payload))
        print(json.dumps(payload, indent=2))
        return
    probe = json.loads(PROBE.read_text(encoding="utf-8"))
    if probe.get("stop") or not ((probe.get("wave") or {}).get("hg002") or {}).get("present"):
        payload = stop_payload(probe.get("reason") or "HG002 absent or T0 stop")
        write_json(LABELS, {"generated_by": "pipeline/human_m1_hg002.py", "status": "not_obtained", "reason": payload["reason"], "rows": []})
        write_json(OUT, payload)
        write_json(PUBLIC, public_view(payload))
        patch_gates(payload)
        write_model_card(payload)
        print(json.dumps(payload, indent=2))
        return
    try:
        rows, summary = build_labels(probe)
    except Exception as error:  # noqa: BLE001 — missing slices must stay not_obtained
        payload = stop_payload(str(error))
        write_json(LABELS, {"generated_by": "pipeline/human_m1_hg002.py", "status": "not_obtained", "reason": str(error), "rows": []})
        write_json(OUT, payload)
        write_json(PUBLIC, public_view(payload))
        patch_gates(payload)
        write_model_card(payload)
        print(json.dumps(payload, indent=2))
        return
    labels_doc = {
        "generated_by": "pipeline/human_m1_hg002.py",
        "generated_at": utc_now(),
        "status": "labeled",
        "n": summary["n"],
        "n_pos": summary["n_pos"],
        "n_neg": summary["n_neg"],
        "by_window": summary["by_window"],
        "truth_sample": summary["truth_sample"],
        "wave_sample": summary["wave_sample"],
        "slice_method": summary["slice_method"],
        "truth_url": summary["truth_url"],
        "line": LINE,
        "ready_300": summary["n_pos"] >= LINE and summary["n_neg"] >= LINE,
        "note": (
            "Positive = GIAB truth alt not carried by either wave HG002 haplotype. "
            "Negative = truth alt present on either haplotype. Missing genotypes excluded. "
            "Wave VCF is Minigraph-Cactus-derived; GIAB truth is independent. "
            "HG002 may be a graph-training member, so this is self-recall, not generalization."
        ),
        "rows": rows,
    }
    write_json(LABELS, labels_doc)
    payload = train_or_stop(rows, summary)
    write_json(OUT, payload)
    write_json(PUBLIC, public_view(payload))
    patch_gates(payload)
    write_model_card(payload)
    print(json.dumps(public_view(payload), indent=2), flush=True)


if __name__ == "__main__":
    main()
