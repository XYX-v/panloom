"""T0: HG002 in the local wave VCF, plus HEAD of GIAB small-variant truth.

Does not download the GIAB VCF body. Local download is allowed only after HEAD
and only if the file is under ~50 MB. Larger files must be sliced by tabix.
"""

from __future__ import annotations

import json
import ssl
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import giab_highconf
from wave_vcf_probe import IMAGE, VCF_NAME, docker_bcftools

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "human" / "hg002_truth_probe.json"
HEADER = ROOT / "results" / "human" / "wave_vcf_header.json"
MAX_BYTES = 50 * 1024 * 1024
TRUTH_NAME = "HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz"
NIST_ROOT = (
    "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/"
    "AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/"
)
TRUTH_URL = NIST_ROOT + TRUTH_NAME
TBI_URL = TRUTH_URL + ".tbi"
ALIASES = ("HG002", "NA24385")


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def find_hg002(samples: list[str]) -> dict:
    hits = []
    for index, name in enumerate(samples):
        upper = name.upper()
        if any(alias.upper() == upper for alias in ALIASES):
            hits.append(
                {
                    "sample": name,
                    "sample_index": index,
                    "vcf_column": index + 9,
                    "haplotypes": [f"{name}#1", f"{name}#2"],
                    "haplotype_call_indices": [index * 2, index * 2 + 1],
                }
            )
    return {"n": len(hits), "hits": hits, "present": bool(hits)}


def list_wave_samples() -> dict:
    try:
        text = docker_bcftools(["query", "-l", f"/vcf/{VCF_NAME}"], timeout=120)
        samples = [line.strip() for line in text.splitlines() if line.strip()]
        return {
            "status": "ok",
            "image": IMAGE,
            "n": len(samples),
            "samples": samples,
            "error": None,
        }
    except SystemExit as error:
        return {"status": "error", "image": IMAGE, "n": 0, "samples": [], "error": str(error)}
    except Exception as error:  # noqa: BLE001 — probe must record the failure
        return {"status": "error", "image": IMAGE, "n": 0, "samples": [], "error": str(error)}


def head(url: str) -> dict:
    request = urllib.request.Request(url, method="HEAD")
    context = ssl.create_default_context()
    try:
        with urllib.request.urlopen(request, timeout=40, context=context) as response:
            headers = {key.lower(): value for key, value in response.headers.items()}
            length = headers.get("content-length")
            return {
                "url": url,
                "status": int(response.status),
                "bytes": int(length) if length and length.isdigit() else None,
                "accept_ranges": headers.get("accept-ranges"),
                "error": None,
            }
    except urllib.error.HTTPError as error:
        return {
            "url": url,
            "status": int(error.code),
            "bytes": None,
            "accept_ranges": None,
            "error": f"HTTP {error.code}",
        }
    except Exception as error:  # noqa: BLE001 — probe must record the failure
        return {
            "url": url,
            "status": None,
            "bytes": None,
            "accept_ranges": None,
            "error": str(error),
        }


def slice_plan(vcf_head: dict, tbi_head: dict) -> dict:
    size = vcf_head.get("bytes")
    ranges = str(vcf_head.get("accept_ranges") or "").lower()
    tbi_ok = tbi_head.get("status") == 200
    range_ok = "bytes" in ranges
    if vcf_head.get("status") != 200:
        return {
            "method": "stop",
            "reason": "GIAB truth VCF HEAD failed",
            "may_download_local": False,
            "may_tabix_range": False,
        }
    if size is not None and size < MAX_BYTES:
        return {
            "method": "local_download",
            "reason": f"HEAD size {size} is under {MAX_BYTES}",
            "may_download_local": True,
            "may_tabix_range": bool(tbi_ok and range_ok),
        }
    if tbi_ok and range_ok:
        return {
            "method": "tabix_range",
            "reason": (
                f"HEAD size {size} exceeds {MAX_BYTES}; "
                "use Docker bcftools/tabix range requests on the five windows only"
            ),
            "may_download_local": False,
            "may_tabix_range": True,
        }
    return {
        "method": "stop",
        "reason": (
            f"VCF HEAD size {size} is over {MAX_BYTES} and tabix range is not usable "
            f"(tbi_status={tbi_head.get('status')}, accept_ranges={vcf_head.get('accept_ranges')})"
        ),
        "may_download_local": False,
        "may_tabix_range": False,
    }


def merge_remote_probe(entries: list[dict]) -> None:
    giab_highconf.merge_probe_file(entries)


def main() -> None:
    header = json.loads(HEADER.read_text(encoding="utf-8")) if HEADER.is_file() else {}
    header_samples = list(header.get("samples") or [])
    from_header = find_hg002(header_samples)
    listed = list_wave_samples()
    from_docker = find_hg002(listed.get("samples") or [])
    present = bool(from_header["present"] or from_docker["present"])
    hits = from_docker["hits"] or from_header["hits"]
    vcf_head = head(TRUTH_URL)
    tbi_head = head(TBI_URL)
    plan = slice_plan(vcf_head, tbi_head)
    stop = (not present) or plan["method"] == "stop"
    reason = None
    if not present:
        reason = "HG002/NA24385 is absent from the local wave VCF sample list"
        stop = True
    elif plan["method"] == "stop":
        reason = plan["reason"]
        stop = True
    doc = {
        "generated_at": utc_now(),
        "generated_by": "pipeline/hg002_truth_probe.py",
        "wave": {
            "source": header.get("source"),
            "header_sample_count": header.get("sample_count"),
            "header_format_ids": header.get("format_ids"),
            "docker_list": {
                "status": listed.get("status"),
                "n": listed.get("n"),
                "error": listed.get("error"),
                "image": listed.get("image"),
            },
            "hg002": {
                "present": present,
                "from_header": from_header,
                "from_docker": {
                    "status": listed.get("status"),
                    "n": from_docker["n"],
                    "hits": from_docker["hits"],
                    "present": from_docker["present"],
                    "error": listed.get("error"),
                },
                "hits": hits,
            },
            "note": (
                "Wave VCF is from the same Minigraph-Cactus graph. "
                "It is not an independent linear callset."
            ),
        },
        "truth": {
            "id": "giab-hg002-smallvar-vcf",
            "name": TRUTH_NAME,
            "url": TRUTH_URL,
            "tbi_url": TBI_URL,
            "vcf_head": vcf_head,
            "tbi_head": tbi_head,
            "nist_root": NIST_ROOT,
            "bed": {
                "path": str(giab_highconf.BED_PATH),
                "present": giab_highconf.BED_PATH.is_file(),
                "bytes": giab_highconf.BED_PATH.stat().st_size if giab_highconf.BED_PATH.is_file() else None,
            },
        },
        "slice_plan": plan,
        "max_local_bytes": MAX_BYTES,
        "stop": stop,
        "reason": reason,
        "note": (
            "GIAB small-variant truth is independent of the Minigraph-Cactus graph. "
            "HG002 may be a member of the HPRC release used to build the graph, "
            "so later labels are graph self-recall on a training-member sample, "
            "not generalization to unseen people."
        ),
    }
    merge_remote_probe(
        [
            {
                "id": "giab-hg002-smallvar-vcf",
                "url": TRUTH_URL,
                "role": "GIAB HG002 GRCh38 v4.2.1 small-variant benchmark VCF",
                **{key: vcf_head.get(key) for key in ("status", "bytes", "accept_ranges", "error")},
                "present": vcf_head.get("status") == 200,
            },
            {
                "id": "giab-hg002-smallvar-tbi",
                "url": TBI_URL,
                "role": "tabix for the GIAB HG002 GRCh38 v4.2.1 small-variant VCF",
                **{key: tbi_head.get(key) for key in ("status", "bytes", "accept_ranges", "error")},
                "present": tbi_head.get("status") == 200,
            },
        ]
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    print(
        json.dumps(
            {
                "wrote": str(OUT),
                "hg002_present": present,
                "hits": hits,
                "vcf_bytes": vcf_head.get("bytes"),
                "tbi_bytes": tbi_head.get("bytes"),
                "accept_ranges": vcf_head.get("accept_ranges"),
                "slice_plan": plan["method"],
                "stop": stop,
                "reason": reason,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
