"""Fetch hg38 sequence and UCSC tracks for HG002 expand tiles only.

Never downloads a whole genome. Caches tile JSON under overnight_raw/giab/annot/.
"""

from __future__ import annotations

import json
import ssl
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

try:
    import certifi
except ImportError:
    certifi = None
import yaml

import human_m1_hg002 as base

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT / "config" / "hg002_expand.yaml"
ANNOT_DIR = Path(r"E:\生物信息学\overnight_raw") / "giab" / "annot"
PROBE_OUT = ROOT / "results" / "human" / "hg002_annot_probe.json"
PUBLIC_WINDOWS = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
UCSC_BASE = "https://api.genome.ucsc.edu"
UA = "PanLoom/0.1 (research; hg38 tile fetch)"
SEQ_PAD = 200
SLEEP_S = 0.35
TRACKS = ("simpleRepeat", "rmsk", "genomicSuperDups")
RMSK_CLASS = {
    "": 0,
    "Unknown": 0,
    "SINE": 1,
    "LINE": 2,
    "LTR": 3,
    "DNA": 4,
    "Simple_repeat": 5,
    "Low_complexity": 6,
    "Satellite": 7,
    "RNA": 8,
    "rRNA": 8,
    "tRNA": 8,
    "scRNA": 8,
    "snRNA": 8,
    "srpRNA": 8,
    "RC": 9,
    "Other": 10,
    "Retroposon": 11,
    "DNA?": 4,
    "LTR?": 3,
}
RMSK_FAMILY = {
    "": 0,
    "Unknown": 0,
    "Alu": 1,
    "L1": 2,
    "L2": 3,
    "CR1": 4,
    "RTE": 5,
    "ERV1": 6,
    "ERVL": 7,
    "ERVL-MaLR": 8,
    "Gypsy": 9,
    "hAT-Charlie": 10,
    "hAT-Blackjack": 11,
    "hAT-Tip100": 12,
    "TcMar-Tigger": 13,
    "TcMar-Mariner": 14,
    "TcMar-Tc2": 15,
    "PiggyBac": 16,
    "Simple_repeat": 17,
    "Low_complexity": 18,
    "Satellite": 19,
    "centr": 20,
    "tRNA": 21,
    "rRNA": 22,
    "snRNA": 23,
    "scRNA": 24,
    "srpRNA": 25,
    "Other": 26,
    "MIR": 27,
    "ERVK": 28,
}
D_DEFAULTS = {
    "ref_homopolymer_run": 0,
    "ref_dinuc_run": 0,
    "gc_50": 0.0,
    "gc_200": 0.0,
    "cpg_count_200": 0,
    "ref_low_complexity": 0.0,
    "in_simple_repeat": 0,
    "simple_period": 0,
    "simple_copies": 0.0,
    "in_rmsk": 0,
    "rmsk_class": 0,
    "rmsk_family": 0,
    "in_low_complexity": 0,
    "in_segdup": 0,
    "segdup_identity": 0.0,
}


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ssl_backend() -> str:
    return "certifi" if certifi is not None else "stdlib"


def ssl_context():
    if certifi is not None:
        return ssl.create_default_context(cafile=certifi.where())
    return ssl.create_default_context()


def ucsc0(start_1: int, end_1: int) -> tuple[int, int]:
    return int(start_1) - 1, int(end_1)


def sequence_url(chrom: str, start0: int, end0: int) -> str:
    return f"{UCSC_BASE}/getData/sequence?genome=hg38;chrom={chrom};start={int(start0)};end={int(end0)}"


def track_url(track: str, chrom: str, start0: int, end0: int) -> str:
    return (
        f"{UCSC_BASE}/getData/track?genome=hg38;track={track};chrom={chrom};"
        f"start={int(start0)};end={int(end0)};maxItemsOutput=100000"
    )


def cache_path(kind: str, region_id: str) -> Path:
    return ANNOT_DIR / f"{kind}.{region_id}.json"


def http_get(url: str, timeout: int = 180) -> dict:
    started = time.perf_counter()
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ssl_context()) as resp:
            raw = resp.read()
            status = int(getattr(resp, "status", None) or resp.getcode())
    except urllib.error.HTTPError as err:
        body = err.read() if err.fp else b""
        return {
            "ok": False,
            "url": url,
            "status": int(err.code),
            "bytes": len(body),
            "elapsed_s": round(time.perf_counter() - started, 3),
            "error": f"HTTP {err.code} {err.reason}",
            "payload": None,
        }
    except Exception as err:  # noqa: BLE001 — probe must record the failure
        return {
            "ok": False,
            "url": url,
            "status": None,
            "bytes": 0,
            "elapsed_s": round(time.perf_counter() - started, 3),
            "error": f"{type(err).__name__}: {err}",
            "payload": None,
        }
    elapsed = round(time.perf_counter() - started, 3)
    try:
        payload = json.loads(raw.decode("utf-8"))
    except json.JSONDecodeError as err:
        return {
            "ok": False,
            "url": url,
            "status": status,
            "bytes": len(raw),
            "elapsed_s": elapsed,
            "error": f"JSONDecodeError: {err}",
            "payload": None,
        }
    if isinstance(payload, dict) and payload.get("error"):
        return {
            "ok": False,
            "url": url,
            "status": status,
            "bytes": len(raw),
            "elapsed_s": elapsed,
            "error": str(payload.get("error")),
            "payload": payload,
        }
    return {
        "ok": True,
        "url": url,
        "status": status,
        "bytes": len(raw),
        "elapsed_s": elapsed,
        "error": None,
        "payload": payload,
    }


def summarize_hit(kind: str, hit: dict) -> dict:
    payload = hit.get("payload") if isinstance(hit.get("payload"), dict) else {}
    dna = payload.get("dna") if isinstance(payload, dict) else None
    items = None
    if isinstance(payload, dict):
        for track in TRACKS:
            rows = payload.get(track)
            if isinstance(rows, list):
                items = len(rows)
    return {
        "kind": kind,
        "ok": bool(hit.get("ok")),
        "url": hit.get("url"),
        "status": hit.get("status"),
        "bytes": hit.get("bytes"),
        "elapsed_s": hit.get("elapsed_s"),
        "error": hit.get("error"),
        "dna_len": len(dna) if isinstance(dna, str) else None,
        "n_items": items,
        "items_returned": payload.get("itemsReturned") if isinstance(payload, dict) else None,
    }


def load_or_fetch(kind: str, region_id: str, url: str) -> dict:
    path = cache_path(kind, region_id)
    if path.is_file() and path.stat().st_size > 0:
        doc = json.loads(path.read_text(encoding="utf-8"))
        print(json.dumps({"event": "annot_cache", "kind": kind, "id": region_id, "bytes": path.stat().st_size}), flush=True)
        return doc
    hit = http_get(url)
    time.sleep(SLEEP_S)
    if not hit.get("ok"):
        return hit
    payload = hit["payload"]
    doc = {
        "ok": True,
        "url": hit["url"],
        "status": hit["status"],
        "bytes": hit["bytes"],
        "elapsed_s": hit["elapsed_s"],
        "error": None,
        "payload": payload,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc), encoding="utf-8")
    print(json.dumps({"event": "annot_fetch", "kind": kind, "id": region_id, "bytes": hit["bytes"]}), flush=True)
    return doc


def listed_regions() -> list[dict]:
    cfg = yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))
    seen = set()
    out = []
    for item in list(cfg.get("expand_regions") or []) + list(cfg.get("pilot_regions") or []):
        rid = str(item["id"])
        if rid in seen:
            continue
        seen.add(rid)
        out.append({"id": rid, "chrom": item["chrom"], "start": int(item["start"]), "end": int(item["end"])})
    for window in PUBLIC_WINDOWS:
        rid = str(window["id"])
        if rid in seen:
            continue
        seen.add(rid)
        out.append({"id": rid, "chrom": window["chrom"], "start": int(window["start"]), "end": int(window["end"])})
    return out


def probe_one_tile(region: dict | None = None) -> dict:
    region = region or listed_regions()[0]
    chrom = str(region["chrom"])
    start0, end0 = ucsc0(region["start"], region["end"])
    pad_start0 = max(0, start0 - SEQ_PAD)
    pad_end0 = end0 + SEQ_PAD
    jobs = [
        ("sequence", sequence_url(chrom, start0, end0)),
        ("sequence_pad", sequence_url(chrom, pad_start0, pad_end0)),
        ("simpleRepeat", track_url("simpleRepeat", chrom, start0, end0)),
        ("rmsk", track_url("rmsk", chrom, start0, end0)),
        ("genomicSuperDups", track_url("genomicSuperDups", chrom, start0, end0)),
    ]
    hits = {}
    for kind, url in jobs:
        print(json.dumps({"event": "annot_probe", "kind": kind, "id": region["id"], "url": url}), flush=True)
        hit = http_get(url)
        time.sleep(SLEEP_S)
        hits[kind] = summarize_hit(kind, hit)
    ok = all(item.get("ok") for item in hits.values())
    return {
        "id": region["id"],
        "chrom": chrom,
        "start": int(region["start"]),
        "end": int(region["end"]),
        "start0": start0,
        "end0": end0,
        "ok": ok,
        "hits": hits,
    }


def fetch_region(region: dict) -> dict:
    chrom = str(region["chrom"])
    rid = str(region["id"])
    start0, end0 = ucsc0(region["start"], region["end"])
    pad_start0 = max(0, start0 - SEQ_PAD)
    pad_end0 = end0 + SEQ_PAD
    files = {}
    files["sequence"] = load_or_fetch("sequence", rid, sequence_url(chrom, pad_start0, pad_end0))
    for track in TRACKS:
        files[track] = load_or_fetch(track, rid, track_url(track, chrom, pad_start0, pad_end0))
    ok = all(item.get("ok") for item in files.values())
    return {
        "id": rid,
        "chrom": chrom,
        "start": int(region["start"]),
        "end": int(region["end"]),
        "start0": pad_start0,
        "end0": pad_end0,
        "ok": ok,
        "files": {kind: summarize_hit(kind, hit) for kind, hit in files.items()},
        "_raw": files,
    }


def track_intervals(payload: dict, track: str) -> list[tuple[int, int, dict]]:
    rows = payload.get(track) if isinstance(payload, dict) else None
    if not isinstance(rows, list):
        return []
    out = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        start = row.get("chromStart", row.get("genoStart"))
        end = row.get("chromEnd", row.get("genoEnd"))
        if start is None or end is None:
            continue
        out.append((int(start), int(end), row))
    out.sort(key=lambda item: (item[0], item[1]))
    return out


def overlapping(intervals: list[tuple[int, int, dict]], pos0: int) -> list[dict]:
    hits = []
    for start, end, row in intervals:
        if end <= pos0:
            continue
        if start > pos0:
            break
        hits.append(row)
    return hits


def window_seq(dna: str, start0: int, pos_1: int, radius: int) -> str:
    if not dna:
        return ""
    center = int(pos_1) - 1 - int(start0)
    lo = max(0, center - radius)
    hi = min(len(dna), center + radius + 1)
    if hi <= lo:
        return ""
    return dna[lo:hi]


def homopolymer_at(dna: str, start0: int, pos_1: int) -> int:
    if not dna:
        return 0
    idx = int(pos_1) - 1 - int(start0)
    if idx < 0 or idx >= len(dna):
        return 0
    ch = dna[idx].upper()
    if ch not in "ACGT":
        return 0
    left = idx
    while left > 0 and dna[left - 1].upper() == ch:
        left -= 1
    right = idx
    while right + 1 < len(dna) and dna[right + 1].upper() == ch:
        right += 1
    return right - left + 1


def gc_frac(seq: str) -> float:
    text = (seq or "").upper()
    bases = [ch for ch in text if ch in "ACGT"]
    if not bases:
        return 0.0
    return sum(ch in "GC" for ch in bases) / len(bases)


def cpg_count(seq: str) -> int:
    text = (seq or "").upper()
    return sum(text[i : i + 2] == "CG" for i in range(len(text) - 1))


def low_complexity(seq: str) -> float:
    text = "".join(ch for ch in (seq or "").upper() if ch in "ACGT")
    if not text:
        return 0.0
    counts: dict[str, int] = {}
    for ch in text:
        counts[ch] = counts.get(ch, 0) + 1
    return max(counts.values()) / len(text)


def d_features_at(dna: str, start0: int, pos_1: int, tables: dict[str, list[tuple[int, int, dict]]]) -> dict:
    pos0 = int(pos_1) - 1
    seq50 = window_seq(dna, start0, pos_1, 50)
    seq200 = window_seq(dna, start0, pos_1, 200)
    simple = overlapping(tables.get("simpleRepeat") or [], pos0)
    rmsk = overlapping(tables.get("rmsk") or [], pos0)
    segdup = overlapping(tables.get("genomicSuperDups") or [], pos0)
    rmsk_code = 0
    rmsk_family = 0
    in_low_complexity = 0
    if rmsk:
        best = rmsk[0]
        span = -1
        for row in rmsk:
            start = int(row.get("chromStart", row.get("genoStart") or 0))
            end = int(row.get("chromEnd", row.get("genoEnd") or 0))
            width = max(0, end - start)
            if width > span:
                span = width
                best = row
            if str(row.get("repClass") or "") == "Low_complexity":
                in_low_complexity = 1
        rmsk_code = int(RMSK_CLASS.get(str(best.get("repClass") or ""), 10))
        rmsk_family = int(RMSK_FAMILY.get(str(best.get("repFamily") or ""), 0))
    simple_period = 0
    simple_copies = 0.0
    if simple:
        best_simple = simple[0]
        span = -1
        for row in simple:
            start = int(row.get("chromStart") or 0)
            end = int(row.get("chromEnd") or 0)
            width = max(0, end - start)
            if width > span:
                span = width
                best_simple = row
        try:
            simple_period = int(best_simple.get("period") or 0)
        except (TypeError, ValueError):
            simple_period = 0
        try:
            simple_copies = float(best_simple.get("copyNum") or 0)
        except (TypeError, ValueError):
            simple_copies = 0.0
        if simple_period <= 1:
            in_low_complexity = 1
    segdup_identity = 0.0
    if segdup:
        identities = []
        for row in segdup:
            try:
                identities.append(float(row.get("fracMatch") or 0))
            except (TypeError, ValueError):
                continue
        if identities:
            segdup_identity = max(identities)
    return {
        "ref_homopolymer_run": homopolymer_at(dna, start0, pos_1),
        "ref_dinuc_run": base.dinuc_run(seq50),
        "gc_50": gc_frac(seq50),
        "gc_200": gc_frac(seq200),
        "cpg_count_200": cpg_count(seq200),
        "ref_low_complexity": low_complexity(seq50),
        "in_simple_repeat": int(bool(simple)),
        "simple_period": simple_period,
        "simple_copies": simple_copies,
        "in_rmsk": int(bool(rmsk)),
        "rmsk_class": rmsk_code,
        "rmsk_family": rmsk_family,
        "in_low_complexity": in_low_complexity,
        "in_segdup": int(bool(segdup)),
        "segdup_identity": segdup_identity,
    }


def unpack_region(fetched: dict) -> dict | None:
    raw = fetched.get("_raw") or {}
    seq_hit = raw.get("sequence") or {}
    if not seq_hit.get("ok"):
        return None
    payload = seq_hit.get("payload") or {}
    dna = payload.get("dna") or ""
    start0 = int(payload.get("start") if payload.get("start") is not None else fetched["start0"])
    tables = {}
    for track in TRACKS:
        hit = raw.get(track) or {}
        tables[track] = track_intervals(hit.get("payload") or {}, track)
    return {"dna": dna, "start0": start0, "tables": tables}


def attach_d_features(rows: list[dict], fetched_by_id: dict[str, dict]) -> tuple[list[dict], dict]:
    unpacked: dict[str, dict] = {}
    for rid, fetched in fetched_by_id.items():
        packed = unpack_region(fetched)
        if packed:
            unpacked[rid] = packed
    missing = 0
    out = []
    for row in rows:
        rid = str(row["region_id"])
        extra = dict(row)
        pack = unpacked.get(rid)
        if not pack:
            missing += 1
            extra.update(D_DEFAULTS)
        else:
            extra.update(d_features_at(pack["dna"], pack["start0"], int(row["pos"]), pack["tables"]))
        out.append(extra)
    return out, {"n_missing_sequence": missing, "n_regions_with_sequence": len(unpacked)}


def write_probe(doc: dict) -> None:
    PROBE_OUT.parent.mkdir(parents=True, exist_ok=True)
    PROBE_OUT.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def fetch_all(probe_tile: dict | None = None) -> tuple[dict[str, dict], dict]:
    regions = listed_regions()
    probe = probe_tile or probe_one_tile(regions[0])
    files_meta = []
    if not probe.get("ok"):
        doc = {
            "generated_by": "pipeline/human_m1_hg002_expand.py",
            "generated_at": utc_now(),
            "status": "not_obtained",
            "source": "UCSC REST",
            "base": UCSC_BASE,
            "ssl": ssl_backend(),
            "cache_dir": str(ANNOT_DIR),
            "probe_tile": probe,
            "n_tiles": 0,
            "n_regions": len(regions),
            "files": [],
            "note": "UCSC probe failed; annotation tiles were not fetched.",
        }
        write_probe(doc)
        return {}, doc
    fetched: dict[str, dict] = {}
    ok_all = True
    for region in regions:
        item = fetch_region(region)
        fetched[str(region["id"])] = item
        if not item.get("ok"):
            ok_all = False
        for kind, summary in (item.get("files") or {}).items():
            files_meta.append({"id": region["id"], **summary})
    doc = {
        "generated_by": "pipeline/human_m1_hg002_expand.py",
        "generated_at": utc_now(),
        "status": "fetched" if ok_all else "partial",
        "source": "UCSC REST",
        "base": UCSC_BASE,
        "ssl": ssl_backend(),
        "cache_dir": str(ANNOT_DIR),
        "seq_pad_bp": SEQ_PAD,
        "tracks": list(TRACKS),
        "probe_tile": {key: probe[key] for key in probe if key != "_raw"},
        "n_tiles": len(regions),
        "n_expand_plus_public": len(regions),
        "n_ok": sum(1 for item in fetched.values() if item.get("ok")),
        "files": files_meta,
        "tile_ids": [item["id"] for item in regions],
        "note": (
            "Tiles listed in config/hg002_expand.yaml plus the five public windows. "
            "Whole-genome FASTA/tracks were not fetched. UCSC coordinates are 0-based half-open."
        ),
    }
    write_probe(doc)
    return fetched, doc
