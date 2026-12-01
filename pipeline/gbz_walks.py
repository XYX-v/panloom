"""Extract haplotype walks for the five public windows from the HPRC GBZ.

Walks are never invented. vg chunk -T writes haplotype names to
.annotate.txt and names distinct local GBWT walks thread_i; those names
are not sample IDs. Occupancy is counted on GBZ node ids from thread
P-lines, not on the SV rGFA. Long sequences stay off the repo.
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
PUBLIC = ROOT / "web" / "public"
GBZ_URL = "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.gbz"
IMAGE = "quay.io/vgteam/vg:v1.64.0"
GBZ_IN_CONTAINER = "/data/hprc-v2.1-mc-grch38.gbz"
THREAD_NOTE = (
    "thread_i is a distinct local GBWT walk from vg chunk -T, not a sample name. "
    "CHM13 [start-end] names are subgraph fragments, not haplotypes. "
    "Occupancy is on GBZ node ids and is not occupancy of the SV rGFA."
)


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


def classify_path(name: str) -> str:
    if name.startswith("thread_"):
        return "thread"
    if name.startswith("GRCh38"):
        return "reference"
    if "[" in name:
        return "fragment"
    return "other"


def annotate_rows(text: str) -> list[dict]:
    rows: list[dict] = []
    seen: set[str] = set()
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        parts = stripped.split("\t")
        name = parts[0].strip()
        if not name or name in seen:
            continue
        seen.add(name)
        frequency = None
        if len(parts) > 1:
            try:
                frequency = int(parts[1])
            except ValueError:
                frequency = None
        rows.append({"name": name, "frequency": frequency, "kind": classify_path(name)})
    return rows


def paths_from_annotate(text: str) -> list[str]:
    return [row["name"] for row in annotate_rows(text)]


def summarize_paths(names: list[str], frequencies: dict[str, int] | None = None) -> dict:
    kinds = {"thread": 0, "reference": 0, "fragment": 0, "other": 0}
    haplotype_sum = 0
    hap_known = True
    for name in names:
        kind = classify_path(name)
        kinds[kind] += 1
        if kind != "thread":
            continue
        if frequencies and name in frequencies:
            haplotype_sum += frequencies[name]
        else:
            hap_known = False
    return {
        "thread_count": kinds["thread"],
        "fragment_count": kinds["fragment"],
        "reference_count": kinds["reference"],
        "other_count": kinds["other"],
        "haplotype_sum": haplotype_sum if hap_known and kinds["thread"] else None,
        "note": THREAD_NOTE,
    }


def occupancy_from_gfa(text: str, frequencies: dict[str, int] | None = None) -> tuple[dict[str, int], int]:
    return occupancy_from_gfa_lines(text.splitlines(), frequencies)


def occupancy_from_gfa_lines(lines, frequencies: dict[str, int] | None = None) -> tuple[dict[str, int], int]:
    """Count GBWT-thread visits on GBZ node ids. S-lines give the subgraph node set."""
    nodes: set[str] = set()
    counts: dict[str, int] = {}
    freq = frequencies or {}
    for line in lines:
        if line.startswith("S\t"):
            parts = line.split("\t")
            if len(parts) >= 2 and parts[1]:
                nodes.add(parts[1])
            continue
        if not line.startswith("P\t"):
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        name = parts[1]
        if classify_path(name) != "thread":
            continue
        weight = freq.get(name, 1)
        walk = parts[2]
        if walk == "*":
            continue
        for token in walk.replace(",", " ").split():
            node = token[:-1] if token.endswith("+") or token.endswith("-") else token
            if not node or node == "*":
                continue
            nodes.add(node)
            counts[node] = counts.get(node, 0) + weight
    for node in nodes:
        counts.setdefault(node, 0)
    return counts, len(nodes)


def occupancy_classes(counts: dict[str, int], n_hap: int) -> dict:
    core = shell = cloud = unassigned = 0
    for value in counts.values():
        if value <= 0:
            unassigned += 1
        elif n_hap > 0 and value >= n_hap:
            core += 1
        elif value == 1:
            cloud += 1
        else:
            shell += 1
    status = "compared" if counts and n_hap > 0 else "not_obtained"
    return {
        "status": status,
        "n_nodes": len(counts),
        "n_haplotypes": n_hap,
        "core": core,
        "shell": shell,
        "cloud": cloud,
        "unassigned": unassigned,
        "graph": "gbz-window",
        "note": "Occupancy is how many GBWT paths share a thread that visits the GBZ node. This is not occupancy of the SV rGFA and not coverage versus an independent linear set.",
    }


def compact_window(stored: dict) -> dict:
    names = list(stored.get("paths") or [])
    frequencies = stored.get("frequencies") or {}
    summary = summarize_paths(names, frequencies if frequencies else None)
    occupancy = stored.get("occupancy") or {"status": "not_obtained", "n_nodes": 0, "n_haplotypes": None, "core": 0, "shell": 0, "cloud": 0, "unassigned": 0, "graph": "gbz-window"}
    return {
        "region_id": stored.get("region_id"),
        "chrom": stored.get("chrom"),
        "start": stored.get("start"),
        "end": stored.get("end"),
        "sv_path_count": 0,
        "path_count": stored.get("path_count", len(names)),
        "thread_count": summary["thread_count"],
        "fragment_count": summary["fragment_count"],
        "reference_count": summary["reference_count"],
        "haplotype_sum": summary["haplotype_sum"] if summary["haplotype_sum"] is not None else stored.get("haplotype_sum"),
        "occupancy": occupancy,
        "note": THREAD_NOTE,
    }


def publish_from_disk(report: dict | None = None) -> dict:
    WALKS.mkdir(parents=True, exist_ok=True)
    public_regions = PUBLIC / "regions"
    public_regions.mkdir(parents=True, exist_ok=True)
    windows = {}
    for dest in sorted(WALKS.glob("*.paths.json")):
        stored = json.loads(dest.read_text(encoding="utf-8"))
        compact = compact_window(stored)
        windows[compact["region_id"]] = compact
        (public_regions / f"{compact['region_id']}.gbz.json").write_text(json.dumps(compact, indent=2) + "\n", encoding="utf-8")
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/gbz_walks.py",
        "status": "compared" if any(row.get("thread_count") for row in windows.values()) else "not_obtained",
        "sv_path_count": 0,
        "windows": windows,
        "note": THREAD_NOTE,
    }
    if report:
        payload["gbz_bytes"] = report.get("gbz_bytes")
        payload["vg"] = report.get("vg")
        payload["probe"] = report.get("probe")
    (PUBLIC / "gbz_walks.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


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
        "note": THREAD_NOTE,
    }
    if not GBZ.is_file():
        existing = json.loads(out.read_text(encoding="utf-8")) if out.is_file() else {}
        if existing.get("status") == "compared":
            published = publish_from_disk(existing)
            print(json.dumps({"status": published["status"], "reason": "GBZ is not local; published existing slices without overwriting them.", "windows": {key: row.get("thread_count") for key, row in published["windows"].items()}}, indent=2))
            return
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
        payload["status"] = "compared" if any(row.get("thread_count") or row.get("path_count") for row in payload["windows"].values()) else "not_obtained"
        if payload["status"] == "not_obtained":
            payload["reason"] = "vg chunk wrote no haplotype names. path_count 0 is not an invented empty walk set."
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        published = publish_from_disk(payload)
        print(
            json.dumps(
                {
                    "status": payload["status"],
                    "reference_path_count": len(listed),
                    "windows": {
                        key: {
                            "path_count": row.get("path_count"),
                            "thread_count": published["windows"].get(key, {}).get("thread_count"),
                            "occupancy": published["windows"].get(key, {}).get("occupancy", {}).get("status"),
                        }
                        for key, row in payload["windows"].items()
                    },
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
    stored = json.loads(dest.read_text(encoding="utf-8")) if dest.is_file() and dest.stat().st_size > 0 else {}
    cached = list(stored.get("paths") or [])
    occupancy_ready = (stored.get("occupancy") or {}).get("status") == "compared"
    if cached and occupancy_ready:
        summary = summarize_paths(cached, stored.get("frequencies") or None)
        return {
            "region_id": region["id"],
            "chrom": chrom,
            "start": start,
            "end": end,
            "path_count": len(cached),
            "preview": cached[:8],
            "slice": str(dest.relative_to(ROOT)).replace("\\", "/"),
            "reference_path": stored.get("reference_path", path_name),
            "thread_count": summary["thread_count"],
            "haplotype_sum": summary["haplotype_sum"],
            "occupancy": stored.get("occupancy"),
            "note": THREAD_NOTE,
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
    rows: list[dict] = []
    for annot in annotate_files:
        rows.extend(annotate_rows(annot.read_text(encoding="utf-8", errors="replace")))
    seen: set[str] = set()
    unique_rows: list[dict] = []
    for row in rows:
        if row["name"] in seen:
            continue
        seen.add(row["name"])
        unique_rows.append(row)
    paths = [row["name"] for row in unique_rows]
    frequencies = {row["name"]: row["frequency"] for row in unique_rows if row["frequency"] is not None}
    summary = summarize_paths(paths, frequencies)
    occupancy = {"status": "not_obtained", "n_nodes": 0, "n_haplotypes": summary["haplotype_sum"], "core": 0, "shell": 0, "cloud": 0, "unassigned": 0, "graph": "gbz-window"}
    convert_code = None
    vg_files = sorted(work.glob("*.vg"))
    gfa_path = work / "win.gfa"
    if vg_files:
        convert = docker_run(
            [
                "sh",
                "-c",
                f"vg convert -f /data/chunks/{region['id']}/{vg_files[0].name} > /data/chunks/{region['id']}/win.gfa",
            ],
            container=container,
        )
        convert_code = convert["code"]
        if convert_code == 137 and not convert["stderr"]:
            convert["stderr"] = "exit 137 SIGKILL (typically the runner OOM-killed vg convert)"
        if convert_code == 0 and gfa_path.is_file() and gfa_path.stat().st_size > 0:
            with gfa_path.open(encoding="utf-8", errors="replace") as handle:
                counts, _n_nodes = occupancy_from_gfa_lines(handle, frequencies)
            n_hap = summary["haplotype_sum"] or sum(1 for name in paths if classify_path(name) == "thread")
            occupancy = occupancy_classes(counts, n_hap)
        elif convert["stderr"]:
            occupancy["note"] = convert["stderr"][-1000:]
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
                "frequencies": frequencies,
                "thread_count": summary["thread_count"],
                "fragment_count": summary["fragment_count"],
                "haplotype_sum": summary["haplotype_sum"],
                "occupancy": occupancy,
                "note": THREAD_NOTE,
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
        "thread_count": summary["thread_count"],
        "haplotype_sum": summary["haplotype_sum"],
        "occupancy": occupancy,
        "chunk_code": result["code"],
        "convert_code": convert_code,
        "chunk_stderr": result["stderr"][-2000:] if result["stderr"] else "",
        "meminfo": meminfo(),
        "annotate_files": [path.name for path in annotate_files],
        "note": THREAD_NOTE,
    }


if __name__ == "__main__":
    main()
