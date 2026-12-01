"""Extract haplotype walks for the five public windows from the HPRC GBZ.

Walks are never invented. vg chunk -T writes haplotype names to
.annotate.txt; stdout of a single -p chunk is a binary graph and is not
a path list. If vg or the GBZ is missing, this writes status=not_obtained
and leaves path_count at 0. Long sequences stay off the repo.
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
GBZ_IN_CONTAINER = "/data/hprc-v2.1-mc-grch38.gbz"


def walks_report() -> Path:
    return ROOT / "results" / "human" / "gbz_walks.json"


def meminfo() -> dict:
    path = Path("/proc/meminfo")
    if not path.is_file():
        return {}
    wanted = {"MemTotal", "MemAvailable", "SwapTotal", "SwapFree"}
    found: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        key, _, rest = line.partition(":")
        if key in wanted:
            found[key] = rest.strip()
    return found


def bed_interval(start_1based: int, end_1based: int) -> tuple[int, int]:
    """Public windows are 1-based inclusive. vg BED is 0-based end-exclusive."""
    return start_1based - 1, end_1based


def paths_from_annotate(text: str) -> list[str]:
    names: list[str] = []
    seen: set[str] = set()
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        name = stripped.split("\t", 1)[0].strip()
        if not name or name in seen:
            continue
        seen.add(name)
        names.append(name)
    return names


def pick_reference_path(chrom: str, listed: list[str]) -> str:
    chrom = chrom if str(chrom).startswith("chr") else f"chr{chrom}"
    exact = f"GRCh38#0#{chrom}"
    if exact in listed:
        return exact
    matches = [
        name
        for name in listed
        if name == chrom or name.endswith(f"#{chrom}") or name.endswith(f".{chrom}")
    ]
    grch = [name for name in matches if name.startswith("GRCh38")]
    if grch:
        return grch[0]
    if matches:
        return matches[0]
    return exact


def docker_run(args: list[str], *, container: str | None = None) -> dict:
    if container:
        command = ["docker", "exec", container, *args]
    else:
        command = ["docker", "run", "--rm", "-v", f"{RAW}:/data", IMAGE, *args]
    try:
        completed = subprocess.run(command, capture_output=True, text=True, check=False)
    except OSError as exc:
        return {"code": None, "stdout": "", "stderr": str(exc)}
    return {
        "code": completed.returncode,
        "stdout": completed.stdout or "",
        "stderr": (completed.stderr or "")[-4000:],
    }


def start_vg_container() -> str | None:
    name = f"panloom-vg-{os.getpid()}"
    try:
        subprocess.run(["docker", "rm", "-f", name], capture_output=True, check=False)
        started = subprocess.run(
            [
                "docker",
                "run",
                "-d",
                "--name",
                name,
                "--entrypoint",
                "sleep",
                "-v",
                f"{RAW}:/data",
                IMAGE,
                "21600",
            ],
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError:
        return None
    if started.returncode != 0:
        return None
    return name


def stop_vg_container(name: str | None) -> None:
    if not name:
        return
    try:
        subprocess.run(["docker", "rm", "-f", name], capture_output=True, check=False)
    except OSError:
        return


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
        "note": "Walks come from vg chunk -T annotate.txt on the GBZ. They are not invented from the SV rGFA.",
    }
    if not GBZ.is_file():
        payload["status"] = "not_obtained"
        payload["reason"] = "GBZ is not on disk. Download is allowed in GitHub Actions or locally into overnight_raw/hprc."
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"status": payload["status"], "reason": payload["reason"]}, indent=2))
        return
    container = start_vg_container()
    try:
        version = docker_run(["vg", "version"], container=container)
        payload["vg"] = (version["stdout"] or "").splitlines()[0] if version["stdout"] else None
        payload["vg_code"] = version["code"]
        if version["stderr"]:
            payload["vg_stderr"] = version["stderr"][-1000:]
        if not payload["vg"]:
            payload["status"] = "not_obtained"
            payload["reason"] = "vg did not run in Docker."
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
            print(json.dumps({"status": payload["status"], "reason": payload["reason"]}, indent=2))
            return
        listed = list_reference_paths(container)
        payload["probe"] = {
            "reference_paths": listed[:40],
            "reference_path_count": len(listed),
        }
        for region in windows:
            payload["windows"][region["id"]] = extract_window(region, listed, container)
        payload["status"] = "compared" if any(row.get("path_count") for row in payload["windows"].values()) else "not_obtained"
        if payload["status"] == "not_obtained":
            payload["reason"] = "vg chunk wrote no haplotype names. path_count 0 is not an invented empty walk set."
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(
            json.dumps(
                {
                    "status": payload["status"],
                    "reference_path_count": len(listed),
                    "reference_paths": listed[:12],
                    "windows": {key: row.get("path_count") for key, row in payload["windows"].items()},
                },
                indent=2,
            )
        )
    finally:
        stop_vg_container(container)


def list_reference_paths(container: str | None) -> list[str]:
    result = docker_run(["vg", "paths", "-x", GBZ_IN_CONTAINER, "-S", "GRCh38", "-L"], container=container)
    names = [line.strip() for line in result["stdout"].splitlines() if line.strip() and not line.startswith("#")]
    if names:
        return names
    meta = docker_run(["vg", "paths", "--metadata", "-x", GBZ_IN_CONTAINER, "-S", "GRCh38"], container=container)
    for line in meta["stdout"].splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        name = line.split("\t", 1)[0].strip()
        if name:
            names.append(name)
    return names


def extract_window(region: dict, listed: list[str], container: str | None) -> dict:
    dest = WALKS / f"{region['id']}.paths.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    chrom = str(region["chrom"])
    start = int(region["start"])
    end = int(region["end"])
    start0, end0 = bed_interval(start, end)
    path_name = pick_reference_path(chrom, listed)
    if dest.is_file() and dest.stat().st_size > 0:
        stored = json.loads(dest.read_text(encoding="utf-8"))
        cached = list(stored.get("paths") or [])
        if cached:
            return {
                "region_id": region["id"],
                "chrom": chrom,
                "start": start,
                "end": end,
                "path_count": len(cached),
                "preview": cached[:8],
                "slice": str(dest.relative_to(ROOT)).replace("\\", "/"),
                "reference_path": stored.get("reference_path", path_name),
                "note": "path_count is haplotype names from vg chunk -T annotate.txt. Zero means not obtained, not an invented empty walk set.",
            }
    work = RAW / "chunks" / region["id"]
    if work.exists():
        for old in work.iterdir():
            if old.is_file():
                old.unlink()
    work.mkdir(parents=True, exist_ok=True)
    bed = work / "region.bed"
    bed.write_text(f"{path_name}\t{start0}\t{end0}\n", encoding="utf-8")
    result = docker_run(
        [
            "vg",
            "chunk",
            "-x",
            GBZ_IN_CONTAINER,
            "-e",
            f"/data/chunks/{region['id']}/region.bed",
            "-T",
            "-c",
            "0",
            "-t",
            "1",
            "-b",
            f"/data/chunks/{region['id']}/win",
        ],
        container=container,
    )
    if result["code"] == 137 and not result["stderr"]:
        result["stderr"] = "exit 137 SIGKILL (typically the runner OOM-killed vg chunk -T)"
    annotate_files = sorted(work.glob("*.annotate.txt"))
    paths: list[str] = []
    for annot in annotate_files:
        paths.extend(paths_from_annotate(annot.read_text(encoding="utf-8", errors="replace")))
    # Unique, stable order.
    seen: set[str] = set()
    unique: list[str] = []
    for name in paths:
        if name not in seen:
            seen.add(name)
            unique.append(name)
    paths = unique
    dest.write_text(
        json.dumps(
            {
                "region_id": region["id"],
                "chrom": chrom,
                "start": start,
                "end": end,
                "reference_path": path_name,
                "bed": {"start0": start0, "end0": end0},
                "path_count": len(paths),
                "paths": paths,
                "note": "Path names from vg chunk -T .annotate.txt. Sequences and the GBZ stay off this file.",
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    for leftover in list(work.iterdir()):
        if leftover.is_file():
            leftover.unlink()
    return {
        "region_id": region["id"],
        "chrom": chrom,
        "start": start,
        "end": end,
        "path_count": len(paths),
        "preview": paths[:8],
        "slice": str(dest.relative_to(ROOT)).replace("\\", "/"),
        "reference_path": path_name,
        "bed": {"start0": start0, "end0": end0},
        "chunk_code": result["code"],
        "chunk_stderr": result["stderr"][-2000:] if result["stderr"] else "",
        "meminfo": meminfo(),
        "annotate_files": [path.name for path in annotate_files],
        "note": "path_count is haplotype names from vg chunk -T annotate.txt. Zero means not obtained, not an invented empty walk set.",
    }


if __name__ == "__main__":
    main()
