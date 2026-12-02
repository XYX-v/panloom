"""Cut GIAB HG002 GRCh38 high-confidence BED onto the five public windows.

The BED is 0-based half-open. Public windows in regions.yaml are 1-based
inclusive. A 1-based site sits in the BED when some interval has
start <= pos-1 < end.

In-BED graph_only|allele_mismatch is a coverage candidate. Out-of-BED sites
are incomparable for coverage. This script does not train a model and does
not write ml_feasibility.json.
"""

from __future__ import annotations

import hashlib
import json
import ssl
import urllib.error
import urllib.request
from bisect import bisect_right
from datetime import datetime, timezone
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(r"E:\生物信息学\overnight_raw")
BED_NAME = "HG002_GRCh38_1_22_v4.2.1_benchmark_noinconsistent.bed"
BED_URL = (
    "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/"
    "AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/"
    + BED_NAME
)
README_URL = (
    "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/"
    "AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/README_v4.2.1.txt"
)
BED_PATH = RAW / "giab" / BED_NAME
README_PATH = RAW / "giab" / "README_v4.2.1.txt"
OUT = ROOT / "results" / "human" / "giab_highconf.json"
PUBLIC = ROOT / "web" / "public" / "giab_highconf.json"
PROBE = ROOT / "results" / "human" / "remote_probe.json"
ROWS = ROOT / "results" / "human" / "m1_rows.json"
MAX_BYTES = 50 * 1024 * 1024
WINDOWS = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]


def chrom_key(name: str) -> str:
    text = str(name).strip()
    if text.startswith("chr") or text.startswith("CHR"):
        return "chr" + text[3:]
    if text.isdigit() or text in {"X", "Y", "M", "MT"}:
        return f"chr{text}"
    return text


def window_half_open(start_1: int, end_1: int) -> tuple[int, int]:
    return int(start_1) - 1, int(end_1)


def overlap_bp(w0: int, w1: int, b0: int, b1: int) -> int:
    return max(0, min(w1, b1) - max(w0, b0))


def merge_intervals(rows: list[tuple[int, int]]) -> list[tuple[int, int]]:
    if not rows:
        return []
    rows = sorted(rows)
    out = [rows[0]]
    for start, end in rows[1:]:
        last_s, last_e = out[-1]
        if start <= last_e:
            out[-1] = (last_s, max(last_e, end))
        else:
            out.append((start, end))
    return out


def parse_bed(path: Path) -> dict[str, list[tuple[int, int]]]:
    by_chrom: dict[str, list[tuple[int, int]]] = {}
    with path.open("r", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if not line or line.startswith("#") or line.startswith("track"):
                continue
            parts = line.split()
            if len(parts) < 3:
                continue
            try:
                start = int(parts[1])
                end = int(parts[2])
            except ValueError:
                continue
            if end <= start:
                continue
            by_chrom.setdefault(chrom_key(parts[0]), []).append((start, end))
    return {chrom: merge_intervals(rows) for chrom, rows in by_chrom.items()}


def contains(intervals: list[tuple[int, int]], pos_1: int) -> bool:
    if not intervals:
        return False
    point = int(pos_1) - 1
    starts = [row[0] for row in intervals]
    index = bisect_right(starts, point) - 1
    return index >= 0 and intervals[index][0] <= point < intervals[index][1]


def cut_window(window: dict, bed: dict[str, list[tuple[int, int]]]) -> dict:
    chrom = chrom_key(window["chrom"])
    start_1 = int(window["start"])
    end_1 = int(window["end"])
    w0, w1 = window_half_open(start_1, end_1)
    window_bp = w1 - w0
    hits = []
    covered = 0
    for start, end in bed.get(chrom) or []:
        span = overlap_bp(w0, w1, start, end)
        if not span:
            continue
        hits.append([max(start, w0), min(end, w1)])
        covered += span
    return {
        "chrom": chrom,
        "start": start_1,
        "end": end_1,
        "window_bp": window_bp,
        "overlap_bp": covered,
        "fraction": (covered / window_bp) if window_bp else 0.0,
        "n_intervals": len(hits),
        "intervals": hits,
    }


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(8 << 20)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def probe(url: str) -> dict:
    context = ssl.create_default_context()
    request = urllib.request.Request(url, method="HEAD")
    try:
        with urllib.request.urlopen(request, timeout=40, context=context) as response:
            headers = {key.lower(): value for key, value in response.headers.items()}
            length = headers.get("content-length")
            return {
                "status": int(response.status),
                "bytes": int(length) if length and length.isdigit() else None,
                "accept_ranges": headers.get("accept-ranges"),
                "error": None,
            }
    except urllib.error.HTTPError as error:
        return {"status": int(error.code), "bytes": None, "accept_ranges": None, "error": f"HTTP {error.code}"}
    except Exception as error:  # noqa: BLE001 — probe must record the failure
        return {"status": None, "bytes": None, "accept_ranges": None, "error": str(error)}


def download(url: str, dest: Path) -> dict:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    context = ssl.create_default_context()
    request = urllib.request.Request(url, method="GET")
    written = 0
    with urllib.request.urlopen(request, timeout=120, context=context) as response:
        status = int(response.status)
        with tmp.open("wb") as handle:
            while True:
                chunk = response.read(1 << 20)
                if not chunk:
                    break
                written += len(chunk)
                if written > MAX_BYTES:
                    handle.close()
                    tmp.unlink(missing_ok=True)
                    raise RuntimeError(f"refused download larger than {MAX_BYTES} bytes")
                handle.write(chunk)
    tmp.replace(dest)
    return {"status": status, "bytes": dest.stat().st_size, "path": str(dest)}


def overlay_m1(windows: dict[str, dict]) -> dict:
    if not ROWS.is_file():
        return {"status": "not_obtained", "reason": "results/human/m1_rows.json is missing"}
    payload = json.loads(ROWS.read_text(encoding="utf-8"))
    rows = payload.get("rows") or []
    n_in = n_out = n_pos_in = n_neg_in = 0
    by_window: dict[str, dict] = {}
    interval_map = {
        region_id: [(int(start), int(end)) for start, end in (cut.get("intervals") or [])]
        for region_id, cut in windows.items()
    }
    for row in rows:
        region_id = str(row["region_id"])
        intervals = interval_map.get(region_id)
        if intervals is None:
            continue
        inside = contains(intervals, int(row["pos"]))
        bucket = by_window.setdefault(
            region_id,
            {"n": 0, "n_in": 0, "n_out": 0, "n_pos_in": 0, "n_neg_in": 0},
        )
        bucket["n"] += 1
        if inside:
            n_in += 1
            bucket["n_in"] += 1
            if int(row["y"]) == 1:
                n_pos_in += 1
                bucket["n_pos_in"] += 1
            else:
                n_neg_in += 1
                bucket["n_neg_in"] += 1
        else:
            n_out += 1
            bucket["n_out"] += 1
    return {
        "status": "labeled",
        "n": len(rows),
        "n_in": n_in,
        "n_out": n_out,
        "n_pos_in": n_pos_in,
        "n_neg_in": n_neg_in,
        "by_window": by_window,
        "coverage_m1_train": False,
        "note": (
            "in_highconf positives are graph_only|allele_mismatch; negatives are match. "
            "Out-of-BED rows are incomparable for coverage. The site-level type_snp model is unchanged."
        ),
    }


def merge_probe_file(entries: list[dict]) -> None:
    if PROBE.is_file():
        doc = json.loads(PROBE.read_text(encoding="utf-8"))
    else:
        doc = {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "generated_by": "pipeline/remote_probe.py",
            "method": "HTTP HEAD; GIAB high-conf entries may also record a GET download.",
            "files": [],
        }
    files = list(doc.get("files") or [])
    by_id = {item.get("id"): i for i, item in enumerate(files)}
    for item in entries:
        if item["id"] in by_id:
            files[by_id[item["id"]]] = {**files[by_id[item["id"]]], **item}
        else:
            files.append(item)
    doc["files"] = files
    doc["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    PROBE.parent.mkdir(parents=True, exist_ok=True)
    PROBE.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def compact_public(doc: dict) -> dict:
    windows = {}
    for region_id, row in (doc.get("windows") or {}).items():
        windows[region_id] = {
            "chrom": row["chrom"],
            "start": row["start"],
            "end": row["end"],
            "window_bp": row["window_bp"],
            "overlap_bp": row["overlap_bp"],
            "fraction": row["fraction"],
            "n_intervals": row["n_intervals"],
        }
    m1 = doc.get("m1") or {}
    return {
        "generated_by": doc.get("generated_by"),
        "status": doc.get("status"),
        "note": doc.get("note"),
        "source": {
            "id": (doc.get("source") or {}).get("id"),
            "url": (doc.get("source") or {}).get("url"),
            "bytes": (doc.get("source") or {}).get("bytes"),
            "present": (doc.get("source") or {}).get("present"),
        },
        "windows": windows,
        "m1": {
            "status" : m1.get("status"),
            "n": m1.get("n"),
            "n_in" : m1.get("n_in"),
            "n_out": m1.get("n_out"),
            "n_pos_in": m1.get("n_pos_in"),
            "n_neg_in": m1.get("n_neg_in"),
            "coverage_m1_train": m1.get("coverage_m1_train"),
            "by_window": m1.get("by_window"),
        },
    }


def not_obtained(reason: str, probe_bed: dict | None = None) -> dict:
    doc = {
        "generated_by": "pipeline/giab_highconf.py",
        "status": "not_obtained",
        "reason": reason,
        "source": {
            "id": "giab-hg002-highconf-bed",
            "url": BED_URL,
            "path": str(BED_PATH),
            "present": BED_PATH.is_file(),
            **(probe_bed or {}),
        },
        "windows": {},
        "m1": {"status": "not_obtained"},
        "note": "High-confidence BED was not cut. Coverage remains undefined.",
    }
    return doc


def main() -> None:
    probe_bed = probe(BED_URL)
    probe_readme = probe(README_URL)
    merge_probe_file(
        [
            {
                "id": "giab-hg002-highconf-bed",
                "url": BED_URL,
                "role": "GIAB HG002 GRCh38 v4.2.1 high-confidence BED; defines where a linear method may be judged",
                **probe_bed,
                "present": probe_bed.get("status") == 200,
            },
            {
                "id": "giab-hg002-highconf-readme",
                "url": README_URL,
                "role": "GIAB v4.2.1 README",
                **probe_readme,
                "present": probe_readme.get("status") == 200,
            },
        ]
    )
    size = probe_bed.get("bytes")
    if size is not None and size > MAX_BYTES:
        doc = not_obtained(f"HEAD size {size} exceeds {MAX_BYTES}", probe_bed)
        _write(doc)
        print(json.dumps({"status": doc["status"], "reason": doc["reason"]}, indent=2))
        return
    have = BED_PATH.is_file() and BED_PATH.stat().st_size > 1_000_000
    if not have:
        try:
            downloaded = download(BED_URL, BED_PATH)
            print(json.dumps({"event": "download", **downloaded}), flush=True)
        except Exception as error:  # noqa: BLE001 — missing file must stay not_obtained
            doc = not_obtained(str(error), probe_bed)
            _write(doc)
            print(json.dumps({"status": doc["status"], "reason": doc["reason"]}, indent=2))
            return
    if not README_PATH.is_file():
        try:
            download(README_URL, README_PATH)
        except Exception as error:  # noqa: BLE001 — README is optional
            print(json.dumps({"event": "readme", "error": str(error)}), flush=True)
    bed = parse_bed(BED_PATH)
    windows = {item["id"]: cut_window(item, bed) for item in WINDOWS}
    m1 = overlay_m1(windows)
    doc = {
        "generated_by": "pipeline/giab_highconf.py",
        "status": "compared",
        "source": {
            "id": "giab-hg002-highconf-bed",
            "url": BED_URL,
            "path": str(BED_PATH),
            "present": True,
            "bytes": BED_PATH.stat().st_size,
            "sha256": sha256(BED_PATH),
            "probe_status": probe_bed.get("status"),
            "probe_bytes": probe_bed.get("bytes"),
        },
        "note": (
            "GIAB HG002 GRCh38 v4.2.1 high-confidence BED, 0-based half-open. "
            "Public windows are 1-based inclusive. In-BED graph_only|allele_mismatch "
            "is a coverage candidate; outside the BED is incomparable for coverage. "
            "This is not occupancy and not a walk."
        ),
        "windows": windows,
        "m1": m1,
    }
    _write(doc)
    print(
        json.dumps(
            {
                "status": doc["status"],
                "bytes": doc["source"]["bytes"],
                "windows": {key: {"overlap_bp": row["overlap_bp"], "fraction": row["fraction"]} for key, row in windows.items()},
                "m1": {key: m1.get(key) for key in ("status", "n", "n_in", "n_out", "n_pos_in", "n_neg_in")},
            },
            indent=2,
        )
    )


def _write(doc: dict) -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(compact_public(doc), indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
