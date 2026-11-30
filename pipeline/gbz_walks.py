"""Extract haplotype walks for the five public windows from the HPRC GBZ.

Walks are never invented. If vg or the GBZ is missing, this writes
status=not_obtained and leaves path_count at 0. Long sequences stay on disk.
"""

from __future__ import annotations

import json
import os
import subprocess
from datetime import datetime, timezone
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(os.environ.get("PANLOOM_HPRC", r"E:\生物信息学\overnight_raw\hprc"))
GBZ = RAW / "hprc-v2.1-mc-grch38.gbz"
WALKS = ROOT / "results" / "human" / "walks"
GBZ_URL = "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.gbz"
IMAGE = "quay.io/vgteam/vg:v1.64.0"


def walks_report() -> Path:
    return ROOT / "results" / "human" / "gbz_walks.json"


def main() -> None:
    windows = yaml.safe_load((ROOT / "config" / "regions.yaml").read_text(encoding="utf-8"))["regions"]
    out = walks_report()
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/gbz_walks.py",
        "gbz": str(GBZ),
        "gbz_url": GBZ_URL,
        "gbz_bytes": GBZ.stat().st_size if GBZ.is_file() else None,
        "image": IMAGE,
        "windows": {},
        "note": "Walks come from vg paths on the GBZ. They are not invented from the SV rGFA.",
    }
    if not GBZ.is_file():
        payload["status"] = "not_obtained"
        payload["reason"] = "GBZ is not on disk. Download is allowed in GitHub Actions or locally into overnight_raw/hprc."
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"status": payload["status"], "reason": payload["reason"]}, indent=2))
        return
    version = docker_text(["vg", "version"])
    payload["vg"] = version.splitlines()[0] if version else None
    if not payload["vg"]:
        payload["status"] = "not_obtained"
        payload["reason"] = "vg did not run in Docker."
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"status": payload["status"], "reason": payload["reason"]}, indent=2))
        return
    for region in windows:
        payload["windows"][region["id"]] = extract_window(region)
    payload["status"] = "compared" if any(row.get("path_count") for row in payload["windows"].values()) else "not_obtained"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": payload["status"], "windows": {key: row.get("path_count") for key, row in payload["windows"].items()}}, indent=2))


def extract_window(region: dict) -> dict:
    dest = WALKS / f"{region['id']}.paths.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    chrom = str(region["chrom"])
    start = int(region["start"])
    end = int(region["end"])
    probe = docker_text(["vg", "paths", "-x", "/data/hprc-v2.1-mc-grch38.gbz", "-S", "GRCh38", "-L"])
    if dest.is_file() and dest.stat().st_size > 0:
        stored = json.loads(dest.read_text(encoding="utf-8"))
        paths = list(stored.get("paths") or [])
    else:
        text = docker_text(
            [
                "vg",
                "chunk",
                "-x",
                "/data/hprc-v2.1-mc-grch38.gbz",
                "-p",
                f"GRCh38#0#{chrom}:{start}-{end}",
                "-T",
            ]
        )
        paths = [line.split("\t", 1)[0] for line in text.splitlines() if line and not line.startswith("#")]
        dest.write_text(
            json.dumps(
                {
                    "region_id": region["id"],
                    "chrom": chrom,
                    "start": start,
                    "end": end,
                    "path_count": len(paths),
                    "paths": paths,
                    "note": "Path names from vg chunk -T. Sequences and the GBZ stay off this file.",
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
    return {
        "region_id": region["id"],
        "chrom": chrom,
        "start": start,
        "end": end,
        "path_count": len(paths),
        "preview": paths[:8],
        "slice": str(dest.relative_to(ROOT)).replace("\\", "/"),
        "probe_grch38": bool(probe.strip()) if probe else False,
        "note": "path_count is the number of vg chunk path lines. Zero means not obtained, not an invented empty walk set.",
    }


def docker_text(args: list[str]) -> str:
    command = ["docker", "run", "--rm", "-v", f"{RAW}:/data", IMAGE, *args]
    try:
        completed = subprocess.run(command, capture_output=True, text=True, check=False)
    except OSError:
        return ""
    if completed.returncode != 0:
        return ""
    return completed.stdout


if __name__ == "__main__":
    main()
