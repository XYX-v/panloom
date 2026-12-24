"""C4 decision packets from the frozen attention_v2 model.

Protocol: docs/decision-protocol-c4.md v1.0.
No training. Single-site hold-out is the distance with that site removed,
which is the same quantity as masking only the target site.
"""

from __future__ import annotations

import csv
import hashlib
import json
import sys
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

_PIPE = Path(__file__).resolve().parent
if str(_PIPE) not in sys.path:
    sys.path.insert(0, str(_PIPE))

import human_m2
import human_m2_attention_v2 as v2

ROOT = Path(__file__).resolve().parents[1]
PROTOCOL_C4 = "c4-decision-1.0"
PROTOCOL_M2 = "m2-decision-1.0"
PROTOCOL = PROTOCOL_C4
SEED = 20261217
SEED_SENS = 20261218
TAU = 0.002
BETA = 0.0
TOP_M = 10
N_BOOT = 1000
N_TARGET = 64
K_GRID = (0, 10, 25, 50, 100, 200, 400, 800, 970)
RANDOM_REPEATS = 5
WINDOWS = ("c4", "mhc-ii", "amy1", "lpa", "kir", "cfh")
HIGHLIGHT = {
    "c4": ["C4A", "C4B", "CYP21A2", "TNXB"],
    "mhc-ii": ["HLA-DRB1", "HLA-DRB5", "HLA-DRB6"],
    "amy1": ["AMY1B", "AMY1C", "AMYP1"],
    "lpa": ["LPA"],
    "kir": ["KIR2DL3", "KIR2DP1", "KIR2DL1", "KIR3DP1", "KIR2DL4", "KIR3DL1", "KIR2DS4"],
    "cfh": ["CFH", "CFHR3", "CFHR1"],
}
PANEL_URL = (
    "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/"
    "integrated_call_samples_v3.20130502.ALL.panel"
)
PEDIGREE_URL = (
    "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/technical/working/"
    "20130606_sample_info/20130606_sample_info.txt"
)
HPRC_URL = (
    "https://raw.githubusercontent.com/human-pangenomics/"
    "hprc_intermediate_assembly/main/data_tables/sample/"
    "hprc_release2_sample_metadata.csv"
)
CN_REASON = (
    "No public diploid copy-number table keyed to these 232 sample IDs passed a "
    "match/concordance check. Gene overlap is not copy number."
)
UPSTREAM = ROOT / "results" / "decision" / "c4" / "upstream"


def protocol_for(window: str) -> str:
    return PROTOCOL_C4 if window == "c4" else PROTOCOL_M2


def relatedness_for(window: str) -> dict:
    audit = json.loads((ROOT / "results" / "models" / "human_m2_audit.json").read_text(encoding="utf-8"))
    block = audit["relatedness"]["per_window"]
    if window in block:
        return block[window]
    cache = ROOT / "results" / "decision" / window / f"{window}.relatedness.json"
    if cache.is_file():
        return json.loads(cache.read_text(encoding="utf-8"))
    import human_m2_audit as audit_mod

    doc = human_m2.load_window(window)
    haplotypes = list(doc["haplotypes"])
    mat = human_m2.encode_calls(doc["calls"])
    cfg = human_m2.load_config()
    people = human_m2.unique_individuals(haplotypes)
    folds = human_m2.individual_folds(people, int(cfg["n_folds"]), int(cfg["seed"]))
    print(f"{window}: computing relatedness (not in frozen audit)", flush=True)
    hap_d = audit_mod.hap_frac_dist(mat)
    dist, people = audit_mod.individual_pair_dist(hap_d, haplotypes)
    report = audit_mod.relatedness_report(dist, people, folds)
    slim = {key: report[key] for key in report if key != "flagged_pairs"}
    slim["generated_by"] = "pipeline/decision_c4.py relatedness_for"
    slim["note"] = "Computed on this window because human_m2_audit.json has no CFH block. Same cutoff rule as the audit. flagged_pairs omitted."
    write_json(cache, slim)
    return slim


def k_grid_for(n_site: int) -> tuple[int, ...]:
    base = [0, 10, 25, 50, 100, 200, 400, 800, 1600, 3200, 6400]
    out = [k for k in base if k < n_site]
    out.append(n_site)
    return tuple(out)


def out_dirs(window: str) -> tuple[Path, Path]:
    return ROOT / "results" / "decision" / window, ROOT / "web" / "public" / "decision" / window


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_bytes(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 0:
        return
    urllib.request.urlretrieve(url, dest)


def load_panel(path: Path) -> dict[str, dict[str, str]]:
    rows: dict[str, dict[str, str]] = {}
    lines = path.read_text(encoding="utf-8").splitlines()
    header = lines[0].split()
    for line in lines[1:]:
        parts = line.split()
        if len(parts) < 4:
            continue
        record = dict(zip(header, parts))
        sample = record.get("sample") or parts[0]
        rows[sample] = {
            "pop": record.get("pop", ""),
            "super_pop": record.get("super_pop", ""),
            "gender": record.get("gender", ""),
        }
    return rows


def load_pedigree(path: Path) -> dict[str, str]:
    """Family ID by sample. Empty when the file has no Family ID column."""
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    if not lines:
        return {}
    header = lines[0].split("\t") if "\t" in lines[0] else lines[0].split()
    key_sample = next((name for name in header if name.lower() in {"sample", "sample_id"}), header[0])
    key_family = next((name for name in header if name.replace(" ", "").lower() in {"familyid", "family_id"}), None)
    if key_family is None:
        return {}
    families: dict[str, str] = {}
    use_tab = "\t" in lines[0]
    for line in lines[1:]:
        parts = line.split("\t") if use_tab else line.split()
        if len(parts) < len(header):
            continue
        record = dict(zip(header, parts))
        sample = record.get(key_sample)
        family = record.get(key_family)
        if sample and family and family not in {".", "0", "NA"}:
            families[sample] = family
    return families


def load_synonyms(path: Path) -> dict[str, str]:
    """Official two-column alias table, if one was hashed into upstream/."""
    if not path.is_file():
        return {}
    out: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) < 2 or parts[0].lower() in {"from", "alias", "sample"}:
            continue
        out[parts[0]] = parts[1]
        out[parts[1]] = parts[0]
    return out


def blank(value: str | None) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if text in {"", "N/A", "NA", ".", "None", "null"}:
        return None
    return text


def load_hprc(path: Path) -> dict[str, dict[str, str]]:
    rows: dict[str, dict[str, str]] = {}
    with path.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            sid = (row.get("sample_id") or "").strip()
            if not sid:
                continue
            rows[sid] = {key: (val or "").strip() for key, val in row.items()}
    return rows


def pop_to_super(panel: dict[str, dict[str, str]]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for row in panel.values():
        pop = blank(row.get("pop"))
        super_pop = blank(row.get("super_pop"))
        if pop and super_pop:
            mapping[pop] = super_pop
    return mapping


def sample_role(sample: str, hprc_row: dict[str, str] | None) -> str | None:
    if sample == "CHM13":
        return "reference"
    collection = blank(hprc_row.get("collection") if hprc_row else None)
    if collection == "GIAB":
        return "giab"
    return None


def panel_size_after_leaveout(n_hap: int) -> int:
    """Drop both haplotypes of the target individual."""
    return n_hap - 2


def cell_decision(
    *,
    raw: str,
    missing_frac: float,
    n_ref_obs: int,
    allele_count: int,
    freq: float,
    accuracy: float | None,
    ci_lo: float | None,
    acc_min: float = 0.95,
    ci_min: float = 0.90,
) -> tuple[str, str]:
    """Return (label code, reason). Order is the v1.0 rule."""
    if raw == ".":
        return "?", "target_missing"
    if raw == "*":
        return "?", "allele_star"
    if raw == "u":
        return "?", "target_missing"
    if missing_frac > 0.50:
        return "?", "high_missing"
    if n_ref_obs < 10:
        return "?", "low_n"
    if allele_count == 0:
        return "A", "absent_in_panel"
    unreliable = (
        freq < 0.05
        or allele_count < 5
        or accuracy is None
        or ci_lo is None
        or accuracy < acc_min
        or ci_lo < ci_min
    )
    if unreliable:
        return "R", "rare_unreliable"
    return "I", "imputable"


def vote_shared(dist: np.ndarray, train: np.ndarray, maj: np.ndarray, tau: float, top_m: int) -> np.ndarray:
    """One distance for every site. dist is (query, train), train is (train, site)."""
    n_query, n_train = dist.shape
    n_site = train.shape[1]
    keep = min(top_m, n_train)
    order = np.argsort(dist, axis=1, kind="mergesort")[:, :keep]
    top_dist = np.take_along_axis(dist, order, axis=1)
    finite = np.isfinite(top_dist)
    logits = np.where(finite, -top_dist / max(tau, 1e-6), -1e30)
    logits = logits - np.max(logits, axis=1, keepdims=True)
    weight = np.where(finite, np.exp(logits), 0.0)
    weight = weight / np.maximum(weight.sum(axis=1, keepdims=True), 1e-12)
    top_alleles = train[order]  # (query, keep, site)
    max_allele = int(max(int(train.max(initial=0)), 0))
    scores = np.full((n_query, n_site, max_allele + 1), -1.0, dtype=np.float64)
    for allele in range(max_allele + 1):
        pick = top_alleles == allele
        if not np.any(pick):
            continue
        scores[:, :, allele] = (weight[:, :, None] * pick).sum(axis=1)
    chosen = scores.argmax(axis=2).astype(np.int16)
    chosen[scores.max(axis=2) < 0] = human_m2.MISSING
    return np.where(chosen >= 0, chosen, maj[None, :]).astype(np.int16)


def vote_sites(dist: np.ndarray, train: np.ndarray, maj: np.ndarray, tau: float, top_m: int) -> np.ndarray:
    """dist is (query, site, train). train is (train, site). Matches vote_global + majority fill at beta 0."""
    n_query, n_site, n_train = dist.shape
    keep = min(top_m, n_train)
    order = np.argsort(dist, axis=2, kind="mergesort")[:, :, :keep]
    top_dist = np.take_along_axis(dist, order, axis=2)
    alleles = np.take_along_axis(np.broadcast_to(train.T[None, :, :], (n_query, n_site, n_train)), order, axis=2)
    finite = np.isfinite(top_dist)
    logits = np.where(finite, -top_dist / max(tau, 1e-6), -1e30)
    logits = logits - np.max(logits, axis=2, keepdims=True)
    weight = np.where(finite, np.exp(logits), 0.0)
    weight = weight / np.maximum(weight.sum(axis=2, keepdims=True), 1e-12)
    max_allele = int(max(int(train.max(initial=0)), 0))
    scores = np.full((n_query, n_site, max_allele + 1), -1.0, dtype=np.float64)
    for allele in range(max_allele + 1):
        pick = alleles == allele
        if not np.any(pick):
            continue
        scores[:, :, allele] = (weight * pick).sum(axis=2)
    chosen = scores.argmax(axis=2).astype(np.int16)
    chosen[scores.max(axis=2) < 0] = human_m2.MISSING
    return np.where(chosen >= 0, chosen, maj[None, :]).astype(np.int16)


def leave_one_site_distance(query: np.ndarray, train: np.ndarray) -> np.ndarray:
    """Hamming fraction on every site except the one being scored. Shape (query, site, train)."""
    valid = (query[:, None, :] >= 0) & (train[None, :, :] >= 0)
    mismatch = (query[:, None, :] != train[None, :, :]) & valid
    mis_site = np.transpose(mismatch, (0, 2, 1))
    val_site = np.transpose(valid, (0, 2, 1))
    mis_leave = mis_site.sum(axis=1)[:, None, :] - mis_site
    val_leave = val_site.sum(axis=1)[:, None, :] - val_site
    frac = mis_leave / np.maximum(val_leave, 1)
    return np.where(val_leave > 0, frac, 1e9).astype(np.float64)


def visible_distance(query: np.ndarray, train: np.ndarray, visible: np.ndarray) -> np.ndarray:
    if not np.any(visible):
        return np.full((query.shape[0], train.shape[0]), 1e9, dtype=np.float64)
    q = query[:, visible]
    t = train[:, visible]
    valid = (q[:, None, :] >= 0) & (t[None, :, :] >= 0)
    mismatch = (q[:, None, :] != t[None, :, :]) & valid
    mis = mismatch.sum(axis=2)
    val = valid.sum(axis=2)
    frac = mis / np.maximum(val, 1)
    return np.where(val > 0, frac, 1e9).astype(np.float64)


def column_entropy(col: np.ndarray) -> float:
    observed = col[col >= 0]
    if observed.size == 0:
        return 0.0
    counts = np.bincount(observed)
    probs = counts[counts > 0] / observed.size
    return float(-(probs * np.log(probs)).sum())


def site_ranks(train: np.ndarray) -> dict[str, np.ndarray]:
    """Training-fold site order. must_type sites carry a rare allele or an allele seen < 5 times."""
    n_site = train.shape[1]
    entropy = np.zeros(n_site, dtype=np.float64)
    rare_load = np.zeros(n_site, dtype=np.int32)
    must = np.zeros(n_site, dtype=bool)
    for site in range(n_site):
        col = train[:, site]
        observed = col[col >= 0]
        entropy[site] = column_entropy(col)
        if observed.size == 0:
            must[site] = True
            continue
        counts = np.bincount(observed)
        for allele, count in enumerate(counts):
            if count == 0:
                continue
            freq = count / observed.size
            if freq < 0.05 or count < 5:
                must[site] = True
                rare_load[site] += int(count)
    rare_order = np.argsort(-rare_load, kind="mergesort")
    entropy_order = np.argsort(-entropy, kind="mergesort")
    return {"must": must, "rare_order": rare_order, "entropy_order": entropy_order, "rare_load": rare_load}


def choose_typed(ranks: dict[str, np.ndarray], k: int, target: str) -> np.ndarray:
    """Return the k typed site indexes. k is |must_type ∪ anchors|."""
    n_site = ranks["must"].size
    if k >= n_site:
        return np.arange(n_site)
    if k <= 0:
        return np.zeros(0, dtype=int)
    must_idx = np.flatnonzero(ranks["must"])
    order = ranks["rare_order"] if target == "rare-aware" else ranks["entropy_order"]
    if target == "rare-aware":
        must_ranked = [int(site) for site in order if ranks["must"][site]]
    else:
        must_ranked = [int(site) for site in order if ranks["must"][site]]
    if len(must_ranked) >= k:
        return np.array(must_ranked[:k], dtype=int)
    chosen = list(must_ranked)
    chosen_set = set(chosen)
    for site in order:
        if int(site) in chosen_set:
            continue
        chosen.append(int(site))
        if len(chosen) >= k:
            break
    return np.array(chosen, dtype=int)


def score_mask(truth: np.ndarray, hat: np.ndarray, hidden: np.ndarray, freqs: list[dict[int, float]]) -> dict[str, tuple[int, int]]:
    """Pooled (correct, n) on hidden, observed cells, split by the true allele's train frequency."""
    out = {name: [0, 0] for name in ("overall", "rare", "mid", "common")}
    for row in range(truth.shape[0]):
        for site in np.flatnonzero(hidden):
            true = int(truth[row, site])
            if true < 0:
                continue
            pred = int(hat[row, site])
            freq = freqs[site].get(true, 0.0)
            name = human_m2.bin_name(freq)
            hit = int(pred == true)
            out["overall"][0] += hit
            out["overall"][1] += 1
            out[name][0] += hit
            out[name][1] += 1
    return {key: (val[0], val[1]) for key, val in out.items()}


def bootstrap_accuracy(correct: np.ndarray, n_obs: np.ndarray, rng: np.random.Generator) -> dict:
    """Mean of per-individual accuracies. Individuals with no evaluated cells are left out."""
    keep = n_obs > 0
    correct = correct[keep]
    n_obs = n_obs[keep]
    if correct.size == 0:
        return {"accuracy": None, "ci": None, "n_individuals": 0, "n": 0, "correct": 0}
    acc = correct / n_obs
    point = float(acc.mean())
    pooled_n = int(n_obs.sum())
    pooled_correct = int(correct.sum())
    if acc.size == 1:
        lo = hi = point
    else:
        draw = rng.integers(0, acc.size, size=(N_BOOT, acc.size))
        means = acc[draw].mean(axis=1)
        lo = float(np.quantile(means, 0.025))
        hi = float(np.quantile(means, 0.975))
    return {
        "accuracy": point,
        "ci": [lo, hi],
        "n_individuals": int(acc.size),
        "n": pooled_n,
        "correct": pooled_correct,
        "pooled_accuracy": pooled_correct / pooled_n,
    }


def stratified_sample(individuals: list[str], labels: dict[str, str], n: int, rng: np.random.Generator) -> list[str]:
    groups: dict[str, list[str]] = defaultdict(list)
    for person in individuals:
        groups[labels.get(person, "unmatched")].append(person)
    for name in groups:
        order = rng.permutation(len(groups[name]))
        groups[name] = [groups[name][int(i)] for i in order]
    total = len(individuals)
    raw = {name: len(members) / total * n for name, members in groups.items()}
    alloc = {name: min(len(groups[name]), int(np.floor(share))) for name, share in raw.items()}
    left = n - sum(alloc.values())
    remainder = sorted(groups, key=lambda name: (raw[name] - alloc[name], name), reverse=True)
    for name in remainder:
        if left <= 0:
            break
        if alloc[name] < len(groups[name]):
            alloc[name] += 1
            left -= 1
    picked: list[str] = []
    for name, count in alloc.items():
        picked.extend(groups[name][:count])
    return picked[:n]


def ensure_upstream() -> tuple[Path, Path, Path]:
    UPSTREAM.mkdir(parents=True, exist_ok=True)
    panel = UPSTREAM / "integrated_call_samples_v3.20130502.ALL.panel"
    pedigree = UPSTREAM / "20130606_sample_info.txt"
    hprc = UPSTREAM / "hprc_release2_sample_metadata.csv"
    download(PANEL_URL, panel)
    download(PEDIGREE_URL, pedigree)
    download(HPRC_URL, hprc)
    return panel, pedigree, hprc


def build_samples(doc: dict, panel_path: Path, pedigree_path: Path, window: str = "c4", hprc_path: Path | None = None) -> dict:
    panel = load_panel(panel_path)
    families = load_pedigree(pedigree_path)
    synonyms = load_synonyms(UPSTREAM / "synonyms.tsv")
    hprc = load_hprc(hprc_path) if hprc_path and hprc_path.is_file() else {}
    super_map = pop_to_super(panel)
    rel = relatedness_for(window)
    samples = []
    pop_counts: dict[str, int] = defaultdict(int)
    unmatched = []
    n_1000g = 0
    n_hprc = 0
    n_pop = 0
    for sample in doc["samples"]:
        key = sample
        if key not in panel and key in synonyms and synonyms[key] in panel:
            key = synonyms[key]
        hprc_row = hprc.get(sample)
        if hprc_row is None:
            alias = synonyms.get(sample)
            if alias:
                hprc_row = hprc.get(alias)
        kg = panel.get(key)
        if kg is None and hprc_row:
            alt = blank(hprc_row.get("alternative_id"))
            if alt and alt in panel:
                kg = panel[alt]
                key = alt
        haps = [f"{sample}#1", f"{sample}#2"]
        pop = blank(kg["pop"]) if kg else blank(hprc_row.get("population_abbreviation") if hprc_row else None)
        super_pop = blank(kg["super_pop"]) if kg else (super_map.get(pop) if pop else None)
        gender = blank(kg["gender"]) if kg else blank(hprc_row.get("sex") if hprc_row else None)
        family = families.get(key) if kg else None
        if family is None:
            family = blank(hprc_row.get("family_id") if hprc_row else None)
        hit_kg = kg is not None
        hit_hprc = hprc_row is not None
        if hit_kg:
            n_1000g += 1
        if hit_hprc:
            n_hprc += 1
        if pop:
            pop_counts[pop] += 1
            n_pop += 1
        if not hit_kg and not hit_hprc:
            unmatched.append(sample)
        samples.append(
            {
                "id": sample,
                "haplotypes": haps,
                "match": "matched" if (hit_kg or hit_hprc) else "unmatched",
                "match_1000g": hit_kg,
                "match_hprc": hit_hprc,
                "panel_id": key if hit_kg else None,
                "hprc_id": sample if hit_hprc else None,
                "alternative_id": blank(hprc_row.get("alternative_id") if hprc_row else None),
                "pop": pop,
                "super_pop": super_pop,
                "gender": gender,
                "family_id": family,
                "role": sample_role(sample, hprc_row),
            }
        )
    n = len(samples)
    n_matched = n - len(unmatched)
    return {
        "protocol_version": protocol_for(window),
        "generated_by": "pipeline/decision_c4.py",
        "region": window,
        "n_samples": n,
        "n_haplotypes": n * 2,
        "note": (
            "Roster matching uses HPRC Release 2 sample metadata plus the 1000 Genomes phase 3 panel. "
            "Population abbreviations are copied from those tables. They are not a genetic-ancestry call. "
            "Counts are individuals, not haplotypes. C targets stay the frozen simple-random 64 from when "
            "only the 1000 Genomes exact match (0.431) was available."
        ),
        "sources": {
            "panel": {"url": PANEL_URL, "sha256": sha256_file(panel_path), "fields": ["sample", "pop", "super_pop", "gender"]},
            "pedigree": {
                "url": PEDIGREE_URL,
                "sha256": sha256_file(pedigree_path),
                "family_id": "Family ID" if families else None,
            },
            "hprc": {
                "url": HPRC_URL,
                "sha256": sha256_file(hprc_path) if hprc_path and hprc_path.is_file() else None,
                "fields": ["sample_id", "population_abbreviation", "sex", "collection", "alternative_id", "family_id"],
            },
            "synonyms": {"path": "upstream/synonyms.tsv", "sha256": sha256_file(UPSTREAM / "synonyms.tsv")}
            if (UPSTREAM / "synonyms.tsv").is_file()
            else {"path": None, "note": "Aliases come from HPRC alternative_id when present. No handwritten names."},
        },
        "match_rate": n_matched / n if n else 0.0,
        "match_rate_1000g": n_1000g / n if n else 0.0,
        "n_matched": n_matched,
        "n_matched_1000g": n_1000g,
        "n_matched_hprc": n_hprc,
        "n_with_population": n_pop,
        "n_unmatched": len(unmatched),
        "unmatched": unmatched,
        "population_counts": dict(sorted(pop_counts.items())),
        "relatedness": {
            "source": "results/models/human_m2_audit.json",
            "n_flagged_pairs": rel["n_flagged_pairs"],
            "n_split_across_folds": rel["n_split_across_folds"],
            "cutoff_rule": rel["cutoff_rule"],
        },
        "samples": samples,
    }


def predict_leave_one_individual(mat: np.ndarray, haplotypes: list[str]) -> np.ndarray:
    pred = np.full(mat.shape, human_m2.MISSING, dtype=np.int16)
    individuals = human_m2.unique_individuals(haplotypes)
    index = {name: i for i, name in enumerate(haplotypes)}
    for person_i, person in enumerate(individuals):
        rows = [index[f"{person}#1"], index[f"{person}#2"]]
        train_rows = [i for i in range(mat.shape[0]) if i not in rows]
        query = mat[rows]
        train = mat[train_rows]
        dist = leave_one_site_distance(query, train)
        maj = human_m2.majority_row(train)
        pred[rows] = vote_sites(dist, train, maj, TAU, TOP_M)
        if (person_i + 1) % 40 == 0:
            print(f"predicted {person_i + 1}/{len(individuals)}", flush=True)
    return pred


def allele_stats(
    mat: np.ndarray,
    pred: np.ndarray,
    haplotypes: list[str],
    rng: np.random.Generator,
) -> tuple[list[list[str]], list[dict]]:
    """Per-cell label strings and per-site allele aggregates."""
    individuals = human_m2.unique_individuals(haplotypes)
    index = {name: i for i, name in enumerate(haplotypes)}
    # Per (site, allele) list of (correct, n) per individual, only observed targets.
    buckets: dict[tuple[int, int], list[tuple[int, int]]] = defaultdict(list)
    raw = []
    calls_path_note = []
    for person in individuals:
        rows = [index[f"{person}#1"], index[f"{person}#2"]]
        train_rows = [i for i in range(len(haplotypes)) if i not in rows]
        train = mat[train_rows]
        observed_n = (train >= 0).sum(axis=0)
        missing_frac = 1.0 - observed_n / max(train.shape[0], 1)
        for local, row in enumerate(rows):
            for site in range(mat.shape[1]):
                true = int(mat[row, site])
                if true < 0:
                    continue
                hit = int(pred[row, site] == true)
                buckets[(site, true)].append((hit, 1))
        calls_path_note.append((person, missing_frac, observed_n, train))
    # Collapse buckets to per-individual totals already 1 cell each; group by individual order.
    # Re-group: buckets currently flatten both haps. Bootstrap unit is the individual,
    # so pair the two haplotype contributions.
    grouped: dict[tuple[int, int], list[tuple[int, int]]] = {}
    cursor: dict[tuple[int, int], int] = defaultdict(int)
    # Rebuild properly below; the flat list is in person-major order with both haps.
    # Do a second pass that is individual-grouped. Clear and redo.
    buckets = defaultdict(list)
    person_cache = []
    for person in individuals:
        rows = [index[f"{person}#1"], index[f"{person}#2"]]
        train_rows = [i for i in range(len(haplotypes)) if i not in rows]
        train = mat[train_rows]
        observed_n = (train >= 0).sum(axis=0).astype(np.int32)
        missing_frac = 1.0 - observed_n / train.shape[0]
        counts = []
        for site in range(mat.shape[1]):
            col = train[:, site]
            col = col[col >= 0]
            if col.size == 0:
                counts.append({})
            else:
                bc = np.bincount(col)
                counts.append({int(a): int(c) for a, c in enumerate(bc) if c})
        person_cache.append(
            {
                "person": person,
                "rows": rows,
                "missing_frac": missing_frac,
                "observed_n": observed_n,
                "counts": counts,
            }
        )
        for row in rows:
            for site in range(mat.shape[1]):
                true = int(mat[row, site])
                if true < 0:
                    continue
                hit = int(int(pred[row, site]) == true)
                buckets[(site, true)].append((person, hit))

    summary = {}
    for key, hits in buckets.items():
        by_person: dict[str, list[int]] = defaultdict(list)
        for person, hit in hits:
            by_person[person].append(hit)
        correct = np.array([sum(vals) for vals in by_person.values()], dtype=np.float64)
        n_obs = np.array([len(vals) for vals in by_person.values()], dtype=np.float64)
        summary[key] = bootstrap_accuracy(correct, n_obs, rng)

    # Raw characters are recovered by the caller via the original strings. Here we only
    # have the encoded matrix, so star/dot must be passed in. The caller overwrites
    # those cells. This function treats encoded < 0 as target_missing.
    labels = ["?" * mat.shape[1] for _ in haplotypes]
    sites_out: list[dict] = []
    # Filled by label_matrix, which knows raw characters.
    _ = (labels, sites_out, summary, person_cache, cursor, grouped, calls_path_note, raw)
    return summary, person_cache


def label_matrix(
    mat: np.ndarray,
    pred: np.ndarray,
    raw_calls: list[str],
    haplotypes: list[str],
    rng: np.random.Generator,
    acc_min: float = 0.95,
    ci_min: float = 0.90,
) -> tuple[list[str], list[str], dict]:
    summary, person_cache = allele_stats(mat, pred, haplotypes, rng)
    n_site = mat.shape[1]
    labels = ["?" * n_site for _ in haplotypes]
    reasons = ["." * n_site for _ in haplotypes]
    reason_code = {
        "target_missing": ".",
        "allele_star": "*",
        "high_missing": "m",
        "low_n": "n",
        "absent_in_panel": "a",
        "rare_unreliable": "r",
        "imputable": "i",
    }
    index = {name: i for i, name in enumerate(haplotypes)}
    for cache in person_cache:
        for local, row in enumerate(cache["rows"]):
            label_chars = ["?"] * n_site
            reason_chars = ["."] * n_site
            raw = raw_calls[row]
            for site in range(n_site):
                true = int(mat[row, site])
                stats = summary.get((site, true)) if true >= 0 else None
                code, reason = cell_decision(
                    raw=raw[site],
                    missing_frac=float(cache["missing_frac"][site]),
                    n_ref_obs=int(cache["observed_n"][site]),
                    allele_count=int(cache["counts"][site].get(true, 0)) if true >= 0 else 0,
                    freq=(cache["counts"][site].get(true, 0) / cache["observed_n"][site]) if true >= 0 and cache["observed_n"][site] else 0.0,
                    accuracy=None if stats is None else stats["accuracy"],
                    ci_lo=None if stats is None or not stats["ci"] else stats["ci"][0],
                    acc_min=acc_min,
                    ci_min=ci_min,
                )
                label_chars[site] = code
                reason_chars[site] = reason_code[reason]
            labels[row] = "".join(label_chars)
            reasons[row] = "".join(reason_chars)
        _ = index
    return labels, reasons, summary


def count_letters(rows: list[str]) -> dict[str, int]:
    counts = {"I": 0, "R": 0, "A": 0, "?": 0}
    for row in rows:
        for letter in row:
            counts[letter] += 1
    return counts


def site_records(
    doc: dict,
    summary: dict,
    genes: list[dict],
) -> list[dict]:
    records = []
    for site_index, site in enumerate(doc["sites"]):
        pos = int(site["pos"])
        overlap = [gene["symbol"] for gene in genes if gene["start"] <= pos <= gene["end"]]
        alleles = []
        for (idx, allele), stats in summary.items():
            if idx != site_index:
                continue
            alleles.append(
                {
                    "allele": human_m2.allele_char(allele),
                    "accuracy": stats["accuracy"],
                    "ci": stats["ci"],
                    "n": stats["n"],
                    "correct": stats["correct"],
                    "n_individuals": stats["n_individuals"],
                    "pooled_accuracy": stats["pooled_accuracy"],
                }
            )
        alleles.sort(key=lambda row: row["allele"])
        records.append(
            {
                "site_index": site_index,
                "pos": pos,
                "ref": site.get("ref"),
                "alt": site.get("alt") or [],
                "bubble_ids": site.get("bubble_ids") or [],
                "gene_overlap": overlap,
                "alleles": alleles,
            }
        )
    return records


def bin_of_freq(freq: float) -> str:
    return human_m2.bin_name(freq)


def evaluate_typed(
    mat: np.ndarray,
    haplotypes: list[str],
    typed_by_person: list[np.ndarray] | None,
    shared_typed: np.ndarray | None,
) -> dict[str, np.ndarray]:
    """Per-individual (correct, n) for overall/rare/mid/common."""
    individuals = human_m2.unique_individuals(haplotypes)
    index = {name: i for i, name in enumerate(haplotypes)}
    n_person = len(individuals)
    out = {name: (np.zeros(n_person), np.zeros(n_person)) for name in ("overall", "rare", "mid", "common")}
    for person_i, person in enumerate(individuals):
        rows = [index[f"{person}#1"], index[f"{person}#2"]]
        train_rows = [i for i in range(len(haplotypes)) if i not in rows]
        train = mat[train_rows]
        query = mat[rows]
        typed = shared_typed if shared_typed is not None else typed_by_person[person_i]
        hidden = np.ones(mat.shape[1], dtype=bool)
        hidden[typed] = False
        if typed.size == 0:
            hat = np.repeat(human_m2.majority_row(train)[None, :], 2, axis=0)
        elif typed.size == mat.shape[1]:
            hat = query.copy()
        else:
            dist = visible_distance(query, train, ~hidden)
            maj = human_m2.majority_row(train)
            hat = vote_shared(dist, train, maj, TAU, TOP_M)
            hat[:, ~hidden] = query[:, ~hidden]
        freqs = human_m2.allele_frequency(train)
        scored = score_mask(query, hat, hidden if typed.size < mat.shape[1] else np.ones(mat.shape[1], dtype=bool), freqs)
        if typed.size == mat.shape[1]:
            scored = score_mask(query, query, np.ones(mat.shape[1], dtype=bool), freqs)
        for name, (correct, n_obs) in scored.items():
            out[name][0][person_i] = correct
            out[name][1][person_i] = n_obs
    return out


def pack_curve(scored: dict[str, np.ndarray], k: int, rng: np.random.Generator, extra: dict | None = None) -> dict:
    point = {"k": k}
    if extra:
        point.update(extra)
    for name, (correct, n_obs) in scored.items():
        point[name] = bootstrap_accuracy(correct, n_obs, rng)
    return point


def run_budget(mat: np.ndarray, haplotypes: list[str], rng: np.random.Generator, k_grid: tuple[int, ...] | None = None, protocol: str = PROTOCOL) -> dict:
    individuals = human_m2.unique_individuals(haplotypes)
    index = {name: i for i, name in enumerate(haplotypes)}
    n_site = mat.shape[1]
    fold_ranks = []
    for person in individuals:
        rows = {index[f"{person}#1"], index[f"{person}#2"]}
        train = mat[[i for i in range(len(haplotypes)) if i not in rows]]
        fold_ranks.append(site_ranks(train))
    full_ranks = site_ranks(mat)
    grid = list(k_grid) if k_grid is not None else list(k_grid_for(n_site))
    curves = {"random": [], "selected_overall": [], "selected_rare_aware": []}
    for k in grid:
        if k == 0:
            scored = evaluate_typed(mat, haplotypes, None, np.zeros(0, dtype=int))
            curves["random"].append(pack_curve(scored, 0, rng, {"panel": "majority", "note": "No typed sites. NN has no distance, so the k=0 line is the training-fold majority."}))
            curves["selected_overall"].append(curves["random"][-1])
            curves["selected_rare_aware"].append(curves["random"][-1])
            continue
        if k >= n_site:
            scored = evaluate_typed(mat, haplotypes, None, np.arange(n_site))
            point = pack_curve(scored, k, rng, {"panel": "all_typed", "note": "Upper bound: every site is typed, so the score is the observed call, not a model."})
            for key in curves:
                curves[key].append(point)
            continue
        # Random panels, pooled across repeats inside each individual.
        pooled = {name: (np.zeros(len(individuals)), np.zeros(len(individuals))) for name in ("overall", "rare", "mid", "common")}
        for rep in range(RANDOM_REPEATS):
            typed = rng.choice(n_site, size=k, replace=False)
            scored = evaluate_typed(mat, haplotypes, None, typed)
            for name in pooled:
                pooled[name][0][:] += scored[name][0]
                pooled[name][1][:] += scored[name][1]
        curves["random"].append(pack_curve(pooled, k, rng, {"panel": "random", "n_repeats": RANDOM_REPEATS}))
        for target, key in (("overall", "selected_overall"), ("rare-aware", "selected_rare_aware")):
            typed_by_person = [choose_typed(ranks, k, target) for ranks in fold_ranks]
            must_sizes = [int(ranks["must"].sum()) for ranks in fold_ranks]
            scored = evaluate_typed(mat, haplotypes, typed_by_person, None)
            curves[key].append(
                pack_curve(
                    scored,
                    k,
                    rng,
                    {
                        "panel": target,
                        "must_type_median": float(np.median(must_sizes)),
                        "must_type_min": int(min(must_sizes)),
                        "must_type_max": int(max(must_sizes)),
                    },
                )
            )
        print(f"budget k={k}", flush=True)
    recommendations = {}
    for target in ("overall", "rare-aware"):
        recommendations[target] = {}
        for k in (100, 200):
            typed = choose_typed(full_ranks, k, target)
            recommendations[target][f"k{k}"] = {
                "k": k,
                "fit_on": "all_232_individuals",
                "note": "This list is the panel a new sample would be offered. The curve above is leave-individual-out, with sites chosen inside each training fold.",
                "n_must_type_in_panel": int(full_ranks["must"][typed].sum()) if typed.size else 0,
                "n_must_type_available": int(full_ranks["must"].sum()),
                "sites": [int(site) for site in typed],
            }
    return {
        "protocol_version": protocol,
        "generated_by": "pipeline/decision_c4.py",
        "model": {"name": "attention_v2", "tau": TAU, "beta": BETA, "k": "all", "m": TOP_M, "trained": False},
        "k_grid": grid,
        "budget": "total_typed_sites = |must_type ∪ anchors|",
        "default_k": [100, 200],
        "default_target": "rare-aware",
        "curves": curves,
        "recommendations": recommendations,
        "not_clinical": True,
    }


def private_rare_counts(mat: np.ndarray, haplotypes: list[str]) -> dict[str, int]:
    individuals = human_m2.unique_individuals(haplotypes)
    counts = {person: 0 for person in individuals}
    index = {name: i for i, name in enumerate(haplotypes)}
    for site in range(mat.shape[1]):
        col = mat[:, site]
        observed = col[col >= 0]
        if observed.size == 0:
            continue
        bc = np.bincount(observed)
        for allele, count in enumerate(bc):
            if count == 0 or count / observed.size >= 0.05:
                continue
            carriers = set()
            for person in individuals:
                rows = (index[f"{person}#1"], index[f"{person}#2"])
                if int(mat[rows[0], site]) == allele or int(mat[rows[1], site]) == allele:
                    carriers.add(person)
            if len(carriers) == 1:
                counts[next(iter(carriers))] += 1
    return counts


def reference_drop(mat: np.ndarray, haplotypes: list[str], targets: list[str]) -> list[dict]:
    """Single-site hold-out. A candidate only changes sites where their haplotype is in the top-m."""
    individuals = human_m2.unique_individuals(haplotypes)
    index = {name: i for i, name in enumerate(haplotypes)}
    target_set = set(targets)
    # correct/n per candidate per bin, summed over targets that are not the candidate.
    store = {
        person: {name: [0, 0, 0, 0] for name in ("overall", "rare", "mid", "common")}
        for person in individuals
    }
    # values are with_correct, with_n, without_correct, without_n
    for target_i, target in enumerate(targets):
        rows = [index[f"{target}#1"], index[f"{target}#2"]]
        train_rows = [i for i in range(len(haplotypes)) if i not in rows]
        train_people = [human_m2.individual_of(haplotypes[i]) for i in train_rows]
        query = mat[rows]
        train = mat[train_rows]
        dist = leave_one_site_distance(query, train)
        maj = human_m2.majority_row(train)
        base = vote_sites(dist, train, maj, TAU, TOP_M)
        freqs = human_m2.allele_frequency(train)
        order = np.argsort(dist, axis=2, kind="mergesort")[:, :, : min(TOP_M, train.shape[0])]
        involved: dict[str, set[int]] = defaultdict(set)
        for site in range(mat.shape[1]):
            for q in range(2):
                for slot in order[q, site]:
                    involved[train_people[int(slot)]].add(site)
        base_bins = score_against(query, base, freqs)
        for person in individuals:
            if person == target:
                continue
            add_drop(store[person], base_bins, base_bins)
        for person, sites in involved.items():
            if person == target or not sites:
                continue
            site_idx = np.array(sorted(sites), dtype=int)
            drop_rows = [i for i, who in enumerate(train_people) if who == person]
            dist_wo = dist[:, site_idx, :].copy()
            dist_wo[:, :, drop_rows] = 1e12
            pred_wo = vote_sites(dist_wo, train[:, site_idx], maj[site_idx], TAU, TOP_M)
            adjust_without(store[person], query, base, pred_wo, site_idx, freqs)
        if (target_i + 1) % 8 == 0:
            print(f"reference targets {target_i + 1}/{len(targets)}", flush=True)
    rows_out = []
    for person in individuals:
        item = {"id": person, "n_target_used": 0}
        for name, vals in store[person].items():
            with_c, with_n, wo_c, wo_n = vals
            with_acc = None if with_n == 0 else with_c / with_n
            wo_acc = None if wo_n == 0 else wo_c / wo_n
            drop = None if with_acc is None or wo_acc is None else with_acc - wo_acc
            item[name] = {"accuracy_with": with_acc, "accuracy_without": wo_acc, "drop": drop, "n": with_n}
        rows_out.append(item)
    return rows_out


def reference_drop_haps(mat: np.ndarray, haplotypes: list[str], targets: list[str]) -> list[dict]:
    """Same 64-target set, but drop one haplotype instead of both of a person."""
    index = {name: i for i, name in enumerate(haplotypes)}
    store = {name: {bin_name: [0, 0, 0, 0] for bin_name in ("overall", "rare", "mid", "common")} for name in haplotypes}
    for target_i, target in enumerate(targets):
        rows = [index[f"{target}#1"], index[f"{target}#2"]]
        skip = set(rows)
        train_rows = [i for i in range(len(haplotypes)) if i not in skip]
        train_names = [haplotypes[i] for i in train_rows]
        query = mat[rows]
        train = mat[train_rows]
        dist = leave_one_site_distance(query, train)
        maj = human_m2.majority_row(train)
        base = vote_sites(dist, train, maj, TAU, TOP_M)
        freqs = human_m2.allele_frequency(train)
        order = np.argsort(dist, axis=2, kind="mergesort")[:, :, : min(TOP_M, train.shape[0])]
        involved: dict[str, set[int]] = defaultdict(set)
        for site in range(mat.shape[1]):
            for q in range(2):
                for slot in order[q, site]:
                    involved[train_names[int(slot)]].add(site)
        base_bins = score_against(query, base, freqs)
        for name in haplotypes:
            if name.startswith(f"{target}#"):
                continue
            add_drop(store[name], base_bins, base_bins)
        for name, sites in involved.items():
            if name.startswith(f"{target}#") or not sites:
                continue
            site_idx = np.array(sorted(sites), dtype=int)
            drop_rows = [i for i, hap in enumerate(train_names) if hap == name]
            dist_wo = dist[:, site_idx, :].copy()
            dist_wo[:, :, drop_rows] = 1e12
            pred_wo = vote_sites(dist_wo, train[:, site_idx], maj[site_idx], TAU, TOP_M)
            adjust_without(store[name], query, base, pred_wo, site_idx, freqs)
        if (target_i + 1) % 8 == 0:
            print(f"hap reference targets {target_i + 1}/{len(targets)}", flush=True)
    rows_out = []
    for name in haplotypes:
        item = {"id": name, "n_target_used": 0}
        for bin_name, vals in store[name].items():
            with_c, with_n, wo_c, wo_n = vals
            with_acc = None if with_n == 0 else with_c / with_n
            wo_acc = None if wo_n == 0 else wo_c / wo_n
            drop = None if with_acc is None or wo_acc is None else with_acc - wo_acc
            item[bin_name] = {"accuracy_with": with_acc, "accuracy_without": wo_acc, "drop": drop, "n": with_n}
        rows_out.append(item)
    return rows_out


def private_rare_hap_counts(mat: np.ndarray, haplotypes: list[str]) -> dict[str, int]:
    counts = {name: 0 for name in haplotypes}
    for site in range(mat.shape[1]):
        col = mat[:, site]
        observed = col[col >= 0]
        if observed.size == 0:
            continue
        bc = np.bincount(observed)
        for allele, n in enumerate(bc):
            if n == 0 or n / observed.size >= 0.05:
                continue
            carriers = [i for i, value in enumerate(col) if int(value) == allele]
            if len(carriers) == 1:
                counts[haplotypes[carriers[0]]] += 1
    return counts


def flagged_pair_ids(window: str) -> tuple[list[tuple[str, str]], dict[str, set[str]], dict]:
    rel = relatedness_for(window)
    cutoff = float(rel["cutoff"])
    doc = human_m2.load_window(window)
    haplotypes = list(doc["haplotypes"])
    mat = human_m2.encode_calls(doc["calls"])
    import human_m2_audit as audit_mod

    hap_d = audit_mod.hap_frac_dist(mat)
    dist, people = audit_mod.individual_pair_dist(hap_d, haplotypes)
    pairs = []
    related: dict[str, set[str]] = defaultdict(set)
    for i, a in enumerate(people):
        for j in range(i + 1, len(people)):
            if float(dist[i, j]) <= cutoff:
                b = people[j]
                pairs.append((a, b))
                related[a].add(b)
                related[b].add(a)
    meta = {
        "n_flagged_pairs": len(pairs),
        "n_split_across_folds_audit": rel["n_split_across_folds"],
        "cutoff": cutoff,
        "source": "results/models/human_m2_audit.json cutoff, pairs recomputed on this window matrix",
        "audit_n_flagged_pairs": rel["n_flagged_pairs"],
    }
    return pairs, related, meta


def mean_drop(rows: list[dict], related_ids: set[str] | None) -> float | None:
    vals = []
    for row in rows:
        drop = (row.get("rare") or {}).get("drop")
        if drop is None:
            continue
        if related_ids is None or row["id"] in related_ids:
            vals.append(float(drop))
    if not vals:
        return None
    return sum(vals) / len(vals)


def fill_protocol_gaps(window: str) -> None:
    protocol = protocol_for(window)
    out_dir, public_dir = out_dirs(window)
    pred_path = out_dir / "pred.npy"
    if not pred_path.is_file():
        raise SystemExit(f"missing {pred_path}; cannot recount 0.90/0.80 without frozen predictions")
    doc = human_m2.load_window(window)
    haplotypes = list(doc["haplotypes"])
    mat = human_m2.encode_calls(doc["calls"])
    pred = np.load(pred_path)
    rng = np.random.default_rng(SEED)
    labels_strict, _reasons, _summary = label_matrix(mat, pred, doc["calls"], haplotypes, rng)
    rng_loose = np.random.default_rng(SEED)
    labels_loose, _r2, _s2 = label_matrix(mat, pred, doc["calls"], haplotypes, rng_loose, acc_min=0.90, ci_min=0.80)
    strict_counts = count_letters(labels_strict)
    loose_counts = count_letters(labels_loose)
    summary_path = out_dir / f"{window}.summary.json"
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    if summary["counts"] != strict_counts:
        raise SystemExit(f"{window}: recount of main labels drifted {summary['counts']} vs {strict_counts}")
    summary["sensitivity_090_080"] = {
        "accuracy": 0.90,
        "ci_lo": 0.80,
        "counts": loose_counts,
        "note": "Same cells and leave-out panels. Only the imputable accuracy/CI gates change. Does not replace the 0.95/0.90 labels.",
    }
    pairs, related, rel_meta = flagged_pair_ids(window)
    if rel_meta["n_flagged_pairs"] != rel_meta["audit_n_flagged_pairs"]:
        print(f"{window}: flagged pair recount {rel_meta['n_flagged_pairs']} vs audit {rel_meta['audit_n_flagged_pairs']}", flush=True)
    related_ids = set(related)
    with_rel = {"I": 0, "R": 0, "A": 0, "?": 0, "n_haplotypes": 0}
    without_rel = {"I": 0, "R": 0, "A": 0, "?": 0, "n_haplotypes": 0}
    for hap, row in zip(haplotypes, labels_strict):
        person = hap.rsplit("#", 1)[0]
        bucket = with_rel if person in related_ids else without_rel
        bucket["n_haplotypes"] += 1
        for letter in row:
            bucket[letter] += 1
    summary["relatedness_stratified"] = {
        **rel_meta,
        "with_relative": with_rel,
        "without_relative": without_rel,
        "note": "Main 0.95/0.90 labels split by whether the target individual has a flagged relative in this window. Not a re-fit.",
    }
    write_json(summary_path, summary)
    write_json(public_dir / f"{window}.summary.json", summary)

    loo_path = out_dir / f"{window}.loo.json"
    loo = json.loads(loo_path.read_text(encoding="utf-8"))
    for row in loo["individuals"]:
        rels = sorted(related.get(row["id"], ()))
        row["n_flagged_relatives"] = len(rels)
        row["flagged_relatives"] = rels[:8]
    with_ids = {row["id"] for row in loo["individuals"] if row["n_flagged_relatives"] > 0}
    without_ids = {row["id"] for row in loo["individuals"] if row["n_flagged_relatives"] == 0}
    loo["relatedness_sensitivity"] = {
        **rel_meta,
        "n_with_relative": len(with_ids),
        "n_without_relative": len(without_ids),
        "mean_rare_drop_with_relative": mean_drop(loo["individuals"], with_ids),
        "mean_rare_drop_without_relative": mean_drop(loo["individuals"], without_ids),
        "attention_v2_relatedness_constrained": (
            json.loads((ROOT / "results" / "models" / "human_m2_attention_v2.json").read_text(encoding="utf-8"))
            .get("relatedness_constrained", {})
            .get("per_window", {})
            .get(window, {})
            .get("summary", {})
            .get("attention_v2")
        ),
        "note": "Relatives already in the panel can carry the same rare alleles, so unique drop can look smaller. Not a sequencing list. Constrained-split accuracy is the published model-card number, not a new decision-grid fit.",
    }
    print(f"{window}: hap-level reference drop", flush=True)
    hap_drops = reference_drop_haps(mat, haplotypes, loo["targets"])
    private_hap = private_rare_hap_counts(mat, haplotypes)
    for row in hap_drops:
        row["private_rare_alleles"] = private_hap[row["id"]]
        row["n_target"] = N_TARGET if row["id"].rsplit("#", 1)[0] not in loo["targets"] else N_TARGET - 1
        person = row["id"].rsplit("#", 1)[0]
        row["n_flagged_relatives"] = len(related.get(person, ()))
    loo["haplotypes"] = hap_drops
    loo["hap_sort"] = "secondary_to_individual"
    loo["protocol_version"] = protocol
    write_json(loo_path, loo)
    write_json(public_dir / f"{window}.loo.json", loo)
    print(
        f"{window}: 0.90/0.80 I {loose_counts['I']} (main {strict_counts['I']}); "
        f"relatives {len(with_ids)}/{len(loo['individuals'])}",
        flush=True,
    )


def score_against(query: np.ndarray, hat: np.ndarray, freqs: list[dict[int, float]]) -> dict[str, tuple[int, int]]:
    hidden = np.ones(query.shape[1], dtype=bool)
    return score_mask(query, hat, hidden, freqs)


def adjust_without(
    slot: dict[str, list[int]],
    query: np.ndarray,
    base: np.ndarray,
    pred_wo: np.ndarray,
    site_idx: np.ndarray,
    freqs: list[dict[int, float]],
) -> None:
    """The without-panel counters already include the baseline. Replace the changed sites."""
    for local, site in enumerate(site_idx):
        site = int(site)
        freq_row = freqs[site]
        for row in range(query.shape[0]):
            true = int(query[row, site])
            if true < 0:
                continue
            delta = int(int(pred_wo[row, local]) == true) - int(int(base[row, site]) == true)
            if delta == 0:
                continue
            name = human_m2.bin_name(freq_row.get(true, 0.0))
            slot["overall"][2] += delta
            slot[name][2] += delta


def add_drop(slot: dict[str, list[int]], with_score: dict[str, tuple[int, int]], without_score: dict[str, tuple[int, int]]) -> None:
    for name in slot:
        slot[name][0] += with_score[name][0]
        slot[name][1] += with_score[name][1]
        slot[name][2] += without_score[name][0]
        slot[name][3] += without_score[name][1]


def summarize_labels(labels_doc: dict) -> dict:
    rows = labels_doc["cells"]["labels"]
    counts = {"I": 0, "R": 0, "A": 0, "?": 0}
    n_site = len(rows[0]) if rows else 0
    site_counts = [{"I": 0, "R": 0, "A": 0, "?": 0} for _ in range(n_site)]
    for row in rows:
        for site, letter in enumerate(row):
            counts[letter] += 1
            site_counts[site][letter] += 1
    return {
        "protocol_version": labels_doc["protocol_version"],
        "generated_by": labels_doc["generated_by"],
        "region": labels_doc.get("region", "c4"),
        "n_haplotypes": len(rows),
        "n_sites": n_site,
        "counts": counts,
        "sites": [
            {
                "site_index": i,
                "pos": labels_doc["sites"][i]["pos"],
                "gene_overlap": labels_doc["sites"][i].get("gene_overlap") or [],
                "counts": site_counts[i],
                "alleles": [
                    {
                        "allele": item["allele"],
                        "accuracy": item["accuracy"],
                        "ci": item["ci"],
                        "n": item["n"],
                    }
                    for item in labels_doc["sites"][i].get("alleles") or []
                ],
            }
            for i in range(n_site)
        ],
        "holdout": labels_doc["holdout"],
        "model": labels_doc["model"],
        "not_clinical": True,
    }


def compact_cells(labels_doc: dict) -> dict:
    cells = labels_doc["cells"]
    return {
        "protocol_version": labels_doc["protocol_version"],
        "generated_by": labels_doc["generated_by"],
        "region": labels_doc.get("region", "c4"),
        "haplotypes": cells["haplotypes"],
        "labels": cells["labels"],
        "reasons": cells["reasons"],
        "quality_legend": labels_doc.get("quality_legend"),
        "reason_legend": labels_doc.get("reason_legend"),
        "not_clinical": True,
    }


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def draw_targets(individuals: list[str], pop: dict[str, str], match_rate: float, seed: int) -> tuple[list[str], str]:
    rng = np.random.default_rng(seed)
    if match_rate >= 0.80:
        return stratified_sample(individuals, pop, N_TARGET, rng), "stratified_by_pop"
    pick = rng.choice(len(individuals), size=N_TARGET, replace=False)
    return [individuals[int(i)] for i in pick], "simple_random_match_rate_below_0.80"


def _curve_at(curves: dict, key: str, k: int) -> dict | None:
    for row in curves.get(key) or []:
        if row.get("k") == k:
            return row
    return None


def _score_brief(row: dict | None) -> dict:
    if not row:
        return {"accuracy": None, "ci": None, "n": 0}
    return {"accuracy": row.get("accuracy"), "ci": row.get("ci"), "n": row.get("n") or 0}


def spearman(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 3 or len(xs) != len(ys):
        return None

    def ranks(values: list[float]) -> list[float]:
        order = sorted(range(len(values)), key=lambda i: values[i])
        out = [0.0] * len(values)
        i = 0
        while i < len(order):
            j = i
            while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
                j += 1
            avg = (i + j) / 2.0 + 1.0
            for k in range(i, j + 1):
                out[order[k]] = avg
            i = j + 1
        return out

    rx, ry = ranks(xs), ranks(ys)
    n = len(xs)
    mx = sum(rx) / n
    my = sum(ry) / n
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    denx = sum((a - mx) ** 2 for a in rx) ** 0.5
    deny = sum((b - my) ** 2 for b in ry) ** 0.5
    if denx == 0 or deny == 0:
        return None
    return num / (denx * deny)


def build_compare() -> dict:
    windows = []
    for window in WINDOWS:
        summary = json.loads((ROOT / "results" / "decision" / window / f"{window}.summary.json").read_text(encoding="utf-8"))
        panel = json.loads((ROOT / "results" / "decision" / window / f"{window}.typing_panel.json").read_text(encoding="utf-8"))
        samples = json.loads((ROOT / "results" / "decision" / window / f"{window}.samples.json").read_text(encoding="utf-8"))
        n_cell = summary["n_haplotypes"] * summary["n_sites"]
        counts = summary["counts"]
        rare = _curve_at(panel["curves"], "selected_rare_aware", 100)
        rand = _curve_at(panel["curves"], "random", 100)
        rec = (panel.get("recommendations") or {}).get("rare-aware", {}).get("k100") or {}
        windows.append(
            {
                "id": window,
                "protocol_version": summary["protocol_version"],
                "n_haplotypes": summary["n_haplotypes"],
                "n_sites": summary["n_sites"],
                "n_cells": n_cell,
                "counts": counts,
                "frac_I": counts["I"] / n_cell,
                "frac_R": counts["R"] / n_cell,
                "frac_A": counts["A"] / n_cell,
                "frac_unevaluable": counts["?"] / n_cell,
                "k100_rare_aware": {
                    "overall": _score_brief(rare.get("overall") if rare else None),
                    "rare": _score_brief(rare.get("rare") if rare else None),
                },
                "k100_random": {
                    "overall": _score_brief(rand.get("overall") if rand else None),
                    "rare": _score_brief(rand.get("rare") if rand else None),
                },
                "n_must_type_available": rec.get("n_must_type_available"),
                "n_must_type_in_panel": rec.get("n_must_type_in_panel"),
                "match_rate": samples.get("match_rate"),
                "match_rate_1000g": samples.get("match_rate_1000g"),
                "n_matched_hprc": samples.get("n_matched_hprc"),
                "cn": None,
            }
        )
    return {
        "generated_by": "pipeline/decision_c4.py",
        "trained": False,
        "model": "attention_v2",
        "not_clinical": True,
        "pooled_rare_not_used": "0.495/0.541 is the five-window pool and is not a per-window decision number.",
        "skipped": [],
        "windows": windows,
    }


def write_compare() -> dict:
    payload = build_compare()
    write_json(ROOT / "results" / "decision" / "compare.json", payload)
    write_json(ROOT / "web" / "public" / "decision" / "compare.json", payload)
    print("wrote compare.json", flush=True)
    return payload


def refresh_roster(window: str) -> dict:
    """Rewrite samples.json from HPRC + 1000G. Do not redraw C or relabel cells."""
    panel_path, pedigree_path, hprc_path = ensure_upstream()
    doc = human_m2.load_window(window)
    samples = build_samples(doc, panel_path, pedigree_path, window, hprc_path)
    out_dir, public_dir = out_dirs(window)
    by_id = {row["id"]: row for row in samples["samples"]}
    loo_path = out_dir / f"{window}.loo.json"
    if loo_path.is_file():
        loo = json.loads(loo_path.read_text(encoding="utf-8"))
        for row in loo.get("individuals") or []:
            hit = by_id.get(row["id"])
            if hit:
                row["pop"] = hit["pop"]
        loo["roster_note"] = (
            "Population labels were filled from HPRC Release 2 after the frozen simple-random "
            "64-target draw. Targets were not redrawn."
        )
        write_json(loo_path, loo)
        write_json(public_dir / f"{window}.loo.json", loo)
    genes_path = out_dir / f"{window}.genes.json"
    if genes_path.is_file():
        genes = json.loads(genes_path.read_text(encoding="utf-8"))
        genes["cn"] = None
        genes["cn_reason"] = CN_REASON
        write_json(genes_path, genes)
        write_json(public_dir / f"{window}.genes.json", genes)
    write_json(out_dir / f"{window}.samples.json", samples)
    write_json(public_dir / f"{window}.samples.json", samples)
    print(
        f"{window}: roster HPRC {samples['n_matched_hprc']}/{samples['n_samples']} "
        f"1000G {samples['n_matched_1000g']}/{samples['n_samples']}",
        flush=True,
    )
    return samples


def run_sensitivity(window: str) -> dict:
    protocol = protocol_for(window)
    out_dir, public_dir = out_dirs(window)
    loo_path = out_dir / f"{window}.loo.json"
    loo = json.loads(loo_path.read_text(encoding="utf-8"))
    samples = json.loads((out_dir / f"{window}.samples.json").read_text(encoding="utf-8"))
    doc = human_m2.load_window(window)
    haplotypes = list(doc["haplotypes"])
    mat = human_m2.encode_calls(doc["calls"])
    pop = {row["id"]: (row["pop"] or "unmatched") for row in samples["samples"]}
    individuals = human_m2.unique_individuals(haplotypes)
    targets, target_rule = draw_targets(individuals, pop, samples["match_rate_1000g"], SEED_SENS)
    print(f"{window}: sensitivity reference drop on {len(targets)} targets seed={SEED_SENS}", flush=True)
    drops = reference_drop(mat, haplotypes, targets)
    for row in drops:
        row["n_target"] = N_TARGET if row["id"] not in targets else N_TARGET - 1
        row["pop"] = pop.get(row["id"])
    primary = {row["id"]: row["rare"]["drop"] for row in loo["individuals"]}
    second = {row["id"]: row["rare"]["drop"] for row in drops}
    ids = [person for person in primary if primary[person] is not None and second.get(person) is not None]
    rho = spearman([float(primary[i]) for i in ids], [float(second[i]) for i in ids])
    overlap = sorted(set(loo["targets"]) & set(targets))
    loo["sensitivity"] = {
        "seed": SEED_SENS,
        "n_target": N_TARGET,
        "target_rule": target_rule,
        "targets": targets,
        "overlap_n": len(overlap),
        "spearman_rare_drop": rho,
        "note": "Second 64-target draw with seed 20261218. Rankings are not a sequencing list.",
        "not_clinical": True,
        "individuals": [
            {
                "id": row["id"],
                "n_target": row["n_target"],
                "rare_drop": row["rare"]["drop"],
                "overall_drop": row["overall"]["drop"],
            }
            for row in drops
        ],
    }
    loo["protocol_version"] = protocol
    write_json(loo_path, loo)
    write_json(public_dir / f"{window}.loo.json", loo)
    print(f"{window}: sensitivity overlap {len(overlap)}/64 spearman {rho}", flush=True)
    return loo["sensitivity"]


def run_pop_stratified(window: str) -> dict:
    """Second C ranking with HPRC population labels. Does not replace the frozen random 64."""
    protocol = protocol_for(window)
    out_dir, public_dir = out_dirs(window)
    loo_path = out_dir / f"{window}.loo.json"
    loo = json.loads(loo_path.read_text(encoding="utf-8"))
    samples = json.loads((out_dir / f"{window}.samples.json").read_text(encoding="utf-8"))
    doc = human_m2.load_window(window)
    haplotypes = list(doc["haplotypes"])
    mat = human_m2.encode_calls(doc["calls"])
    pop = {row["id"]: (row["pop"] or "unmatched") for row in samples["samples"]}
    individuals = human_m2.unique_individuals(haplotypes)
    pop_rate = samples["n_with_population"] / samples["n_samples"]
    targets, target_rule = draw_targets(individuals, pop, pop_rate, SEED)
    print(f"{window}: pop-stratified reference drop on {len(targets)} targets ({target_rule})", flush=True)
    drops = reference_drop(mat, haplotypes, targets)
    for row in drops:
        row["n_target"] = N_TARGET if row["id"] not in targets else N_TARGET - 1
        row["pop"] = pop.get(row["id"])
        row["private_rare_alleles"] = next((item["private_rare_alleles"] for item in loo["individuals"] if item["id"] == row["id"]), 0)
    primary = {row["id"]: row["rare"]["drop"] for row in loo["individuals"]}
    second = {row["id"]: row["rare"]["drop"] for row in drops}
    ids = [person for person in primary if primary[person] is not None and second.get(person) is not None]
    rho = spearman([float(primary[i]) for i in ids], [float(second[i]) for i in ids])
    overlap = sorted(set(loo["targets"]) & set(targets))
    loo["population_stratified"] = {
        "seed": SEED,
        "n_target": N_TARGET,
        "target_rule": target_rule,
        "pop_rate": pop_rate,
        "n_with_population": samples["n_with_population"],
        "targets": targets,
        "overlap_n": len(overlap),
        "spearman_rare_drop": rho,
        "note": "HPRC population labels now cover 229/232 people, so this redraw is stratified by pop. It does not replace the frozen simple-random 64. Not a sequencing list.",
        "not_clinical": True,
        "individuals": drops,
    }
    loo["protocol_version"] = protocol
    write_json(loo_path, loo)
    write_json(public_dir / f"{window}.loo.json", loo)
    print(f"{window}: pop-stratified overlap {len(overlap)}/64 spearman {rho}", flush=True)
    return loo["population_stratified"]


def main(window: str = "c4") -> None:
    if window not in WINDOWS:
        raise SystemExit(f"window must be one of {WINDOWS}")
    protocol = protocol_for(window)
    out_dir, public_dir = out_dirs(window)
    panel_path, pedigree_path, hprc_path = ensure_upstream()
    doc = human_m2.load_window(window)
    haplotypes = list(doc["haplotypes"])
    if len(haplotypes) != 464 or len(doc["calls"]) != 464:
        raise SystemExit(f"expected 464 haplotypes, got {len(haplotypes)}")
    if panel_size_after_leaveout(len(haplotypes)) != 462:
        raise SystemExit("leave-one-individual panel is not 462")
    model_doc = json.loads((ROOT / "results" / "models" / "human_m2_attention_v2.json").read_text(encoding="utf-8"))
    chosen = (model_doc.get("hparams") or {}).get("chosen") or {}
    if chosen.get("tau") != TAU or chosen.get("beta") != BETA or chosen.get("k") != "all" or str(chosen.get("m")) != str(TOP_M):
        raise SystemExit(f"frozen attention_v2 hyperparameters do not match the model file: {chosen}")
    mat = human_m2.encode_calls(doc["calls"])
    n_site = int(mat.shape[1])
    grid = k_grid_for(n_site)
    if window == "c4" and grid != K_GRID:
        raise SystemExit(f"C4 k-grid drifted from freeze: {grid}")
    pred_path = out_dir / "pred.npy"
    if pred_path.is_file():
        pred = np.load(pred_path)
    else:
        print(f"{window}: predicting {n_site} sites", flush=True)
        pred = predict_leave_one_individual(mat, haplotypes)
        out_dir.mkdir(parents=True, exist_ok=True)
        np.save(pred_path, pred)
    rng = np.random.default_rng(SEED)
    labels, reasons, summary = label_matrix(mat, pred, doc["calls"], haplotypes, rng)
    genes_doc = json.loads((ROOT / "results" / window / "genes.json").read_text(encoding="utf-8"))
    samples = build_samples(doc, panel_path, pedigree_path, window, hprc_path)
    labels_doc = {
        "protocol_version": protocol,
        "generated_by": "pipeline/decision_c4.py",
        "region": window,
        "model": {"name": "attention_v2", "tau": TAU, "beta": BETA, "k": "all", "m": str(TOP_M), "trained": False},
        "split": {"unit": "individual", "n_individuals": 232, "n_haplotypes": 464, "panel_after_leaveout": 462},
        "holdout": "single_site",
        "thresholds": {"accuracy": 0.95, "ci_lo": 0.90, "min_allele_count": 5, "min_ref_obs": 10, "max_missing_frac": 0.50},
        "ci": "bootstrap of per-individual accuracy, 1000 draws, 2.5 and 97.5 percentiles",
        "star_note": "wave_alleles emits * for allele indexes above 35. The frozen encoder treats * as missing, so those cells are not_evaluable rather than absent.",
        "not_clinical": True,
        "quality_legend": {"I": "imputable", "R": "rare_unreliable", "A": "absent_in_panel", "?": "not_evaluable"},
        "reason_legend": {".": "target_missing", "*": "allele_star", "m": "high_missing", "n": "low_n", "a": "absent_in_panel", "r": "rare_unreliable", "i": "imputable"},
        "cells": {"haplotypes": haplotypes, "labels": labels, "reasons": reasons},
        "sites": site_records(doc, summary, genes_doc["genes"]),
    }
    print(f"{window}: budget curve {grid}", flush=True)
    budget = run_budget(mat, haplotypes, np.random.default_rng(SEED), grid, protocol)
    pop = {row["id"]: (row["pop"] or "unmatched") for row in samples["samples"]}
    individuals = human_m2.unique_individuals(haplotypes)
    targets, target_rule = draw_targets(individuals, pop, samples["match_rate_1000g"], SEED)
    private = private_rare_counts(mat, haplotypes)
    print(f"{window}: reference drop on {len(targets)} targets ({target_rule})", flush=True)
    drops = reference_drop(mat, haplotypes, targets)
    for row in drops:
        row["private_rare_alleles"] = private[row["id"]]
        row["pop"] = pop.get(row["id"])
        row["n_target"] = N_TARGET if row["id"] not in targets else N_TARGET - 1
    loo = {
        "protocol_version": protocol,
        "generated_by": "pipeline/decision_c4.py",
        "region": window,
        "name": "reference_drop_on_frozen_targets",
        "unit": "individual",
        "n_target": N_TARGET,
        "target_rule": target_rule,
        "targets": targets,
        "seed": SEED,
        "sensitivity_seed": SEED_SENS,
        "note": "drop = accuracy with the individual in the reference panel, minus accuracy without them. The target set does not include the removed individual. This is not a list of who should be sequenced next.",
        "not_clinical": True,
        "individuals": drops,
    }
    genes = {
        "protocol_version": protocol,
        "generated_by": "pipeline/decision_c4.py",
        "region": window,
        "source": genes_doc.get("source"),
        "reference": "GRCh38",
        "chrom": genes_doc.get("chrom"),
        "start": genes_doc.get("start"),
        "end": genes_doc.get("end"),
        "cn": None,
        "cn_reason": CN_REASON,
        "highlight": HIGHLIGHT[window],
        "genes": genes_doc["genes"],
    }
    provenance = {
        "protocol_version": protocol,
        "generated_by": "pipeline/decision_c4.py",
        "region": window,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "trained": False,
        "model": labels_doc["model"],
        "seed": SEED,
        "external_validation": "none. Internal leave-individual-out only. HGSVC3 overlaps these samples and is not an independent check.",
        "pooled_rare_not_used": f"0.495/0.541 is the five-window pool and is not a {window} decision number.",
        "inputs": {
            "alleles": sha256_file(ROOT / "results" / window / "alleles.json"),
            "genes": sha256_file(ROOT / "results" / window / "genes.json"),
            "attention_v2": sha256_file(ROOT / "results" / "models" / "human_m2_attention_v2.json"),
            "panel": samples["sources"]["panel"]["sha256"],
            "pedigree": samples["sources"]["pedigree"]["sha256"],
        },
    }
    outputs = {
        f"{window}.samples.json": samples,
        f"{window}.summary.json": summarize_labels(labels_doc),
        f"{window}.cells.json": compact_cells(labels_doc),
        f"{window}.typing_panel.json": budget,
        f"{window}.loo.json": loo,
        f"{window}.genes.json": genes,
        f"{window}.provenance.json": provenance,
    }
    labels_name = f"{window}.labels.json"
    write_json(out_dir / labels_name, labels_doc)
    if window == "c4":
        outputs[labels_name] = labels_doc
    for name, payload in outputs.items():
        write_json(out_dir / name, payload)
        write_json(public_dir / name, payload)
    print("wrote", ", ".join(outputs), flush=True)
    write_compare()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Write decision packets from frozen attention_v2. No training.")
    parser.add_argument("window", nargs="?", default="c4", choices=(*WINDOWS, "compare", "all"))
    parser.add_argument("--sensitivity", action="store_true", help="Re-draw 64 LOO targets with seed 20261218. No training.")
    parser.add_argument(
        "--protocol-gaps",
        action="store_true",
        help="Recount 0.90/0.80 labels, hap-level C rank, and relatedness split. No training.",
    )
    parser.add_argument(
        "--roster",
        action="store_true",
        help="Rebuild sample matching from HPRC Release 2 + 1000 Genomes. Does not relabel cells or redraw C.",
    )
    parser.add_argument(
        "--pop-stratified",
        action="store_true",
        help="Extra C ranking with HPRC pop labels. Does not replace the frozen simple-random 64.",
    )
    args = parser.parse_args()
    if args.window == "compare":
        write_compare()
    elif args.pop_stratified:
        windows = WINDOWS if args.window == "all" else (args.window,)
        for window in windows:
            run_pop_stratified(window)
        write_compare()
    elif args.roster:
        windows = WINDOWS if args.window == "all" else (args.window,)
        for window in windows:
            refresh_roster(window)
        write_compare()
    elif args.protocol_gaps:
        windows = WINDOWS if args.window == "all" else (args.window,)
        for window in windows:
            fill_protocol_gaps(window)
        write_compare()
    elif args.sensitivity:
        windows = WINDOWS if args.window == "all" else (args.window,)
        for window in windows:
            run_sensitivity(window)
        write_compare()
    elif args.window == "all":
        for window in WINDOWS:
            main(window)
        write_compare()
    else:
        main(args.window)
