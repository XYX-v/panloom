"""Probe extra complete E. coli assemblies. Do not replace the shipped 18-strain set.

Lists RefSeq complete genomes for taxon 562 via NCBI Datasets v2, verifies
organism/level on dataset_report, downloads genomic FASTA only into
overnight_raw/ecoli_ext, aligns each new strain to K-12 with Docker
minimap2, and reports PAF interval-coverage bins. A 40-strain minigraph
rebuild is attempted with a 40-minute cap; if it does not finish, the
graph path is skipped and promote commands are recorded.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from cs_alleles import coverage_from_paf
from ecoli_coverage import BIN_BP, complement, uncovered_bp
from ecoli_download import fasta_name, parse_assemblies
from ecoli_graph import FASTA, IMAGE as MINIGRAPH_IMAGE, WORK as MAIN_WORK
from ecoli_linear import IMAGE as MINIMAP_IMAGE, K12, REFERENCE
from ecoli_reconcile import TARGET, fasta_chrom, load_fasta

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(os.environ.get("PANLOOM_ECOLI_EXT", r"E:\生物信息学\overnight_raw\ecoli_ext"))
ECOLI_RAW = Path(os.environ.get("PANLOOM_ECOLI", r"E:\生物信息学\overnight_raw\ecoli"))
WORK = RAW / "work"
OUT_DIR = ROOT / "results" / "ecoli_ext"
ACCESSIONS = OUT_DIR / "extra_accessions.json"
PROBE = OUT_DIR / "probe.json"
GRAPH40_OUT = OUT_DIR / "graph40_summary.json"
SHIPPED_ECOLI = ROOT / "results" / "ecoli"
MAX_SUMMARY_BYTES = 20 * 1024 * 1024
UA = "PanLoom/0.1 (research teaching; local course project)"
TAXON_URL = "https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/562/dataset_report"
REPORT_URL = "https://api.ncbi.nlm.nih.gov/datasets/v2/genome/accession/{accession}/dataset_report"
DOWNLOAD_URL = (
    "https://api.ncbi.nlm.nih.gov/datasets/v2/genome/accession/{accession}/download"
    "?include_annotation_type=GENOME_FASTA"
)
MAX_NEW = 22
MAX_FASTA_BYTES = 15 * 1024 * 1024
GRAPH_TIMEOUT_SEC = int(os.environ.get("PANLOOM_GRAPH_TIMEOUT_SEC", str(40 * 60)))
PAGE_SIZE = 200


def existing_accessions() -> set[str]:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    return {item["accession"] for item in assemblies}


def yaml_assemblies() -> list[dict]:
    return parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))


def http_json(url: str, timeout: int = 120) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def head_bytes(url: str, timeout: int = 60) -> int | None:
    request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            length = response.headers.get("Content-Length")
            if length and length.isdigit():
                return int(length)
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError):
        pass
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Range": "bytes=0-0"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            crange = response.headers.get("Content-Range") or ""
            if "/" in crange:
                total = crange.rsplit("/", 1)[-1]
                if total.isdigit():
                    return int(total)
            length = response.headers.get("Content-Length")
            if length and length.isdigit():
                return int(length)
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError):
        return None
    return None


def is_ecoli_complete(report: dict) -> tuple[bool, str, str]:
    organism = str(
        ((report.get("organism") or {}).get("organism_name"))
        or ((report.get("organism") or {}).get("sci_name"))
        or ""
    )
    level = str(
        report.get("assembly_level")
        or ((report.get("assembly_info") or {}).get("assembly_level"))
        or ""
    )
    if "shigella" in organism.lower():
        return False, organism, level
    if not organism.lower().startswith("escherichia coli"):
        return False, organism, level
    if level.replace("_", " ").lower() != "complete genome":
        return False, organism, level
    return True, organism, level


def report_accession(report: dict) -> str:
    return str(
        report.get("accession")
        or ((report.get("assembly_info") or {}).get("assembly_accession"))
        or ((report.get("accession_info") or {}).get("accession"))
        or ""
    )


def report_strain(report: dict) -> str:
    info = report.get("assembly_info") or {}
    biosample = info.get("biosample") or {}
    strain = (
        (report.get("organism") or {}).get("infraspecific_names", {}).get("strain")
        if isinstance((report.get("organism") or {}).get("infraspecific_names"), dict)
        else None
    )
    return str(
        strain
        or info.get("biosample_strain")
        or biosample.get("strain")
        or info.get("assembly_name")
        or report_accession(report)
    )


def list_complete_page(token: str = "") -> tuple[list[dict], str, int]:
    query = (
        f"{TAXON_URL}?filters.assembly_source=refseq"
        f"&filters.assembly_level=complete_genome"
        f"&page_size={PAGE_SIZE}"
    )
    if token:
        query += f"&page_token={urllib.parse.quote(token, safe='')}"
    doc = http_json(query)
    batch = doc.get("reports") or []
    nxt = str(doc.get("next_page_token") or "")
    total = int(doc.get("total_count") or 0)
    return batch, nxt, total


def verify_report(accession: str) -> dict:
    doc = http_json(REPORT_URL.format(accession=accession))
    reports = doc.get("reports") or []
    if not reports:
        return {"accession": accession, "ok": False, "reason": "empty dataset_report", "report": doc}
    report = reports[0]
    ok, organism, level = is_ecoli_complete(report)
    return {
        "accession": accession,
        "ok": ok,
        "organism": organism,
        "level": level,
        "strain": report_strain(report),
        "reason": None if ok else f"{organism} / {level}",
        "report": report,
    }


def pick_candidates(skip: set[str]) -> tuple[list[dict], list[dict], int]:
    kept: list[dict] = []
    rejected: list[dict] = []
    token = ""
    listed = 0
    total = 0
    while len(kept) < MAX_NEW:
        batch, token, total = list_complete_page(token)
        if not batch:
            break
        listed += len(batch)
        print(json.dumps({"event": "taxon_page", "listed": listed, "total_count": total, "kept": len(kept)}), flush=True)
        for report in batch:
            if len(kept) >= MAX_NEW:
                break
            accession = report_accession(report)
            if not accession or accession in skip:
                continue
            ok, organism, level = is_ecoli_complete(report)
            if not ok:
                rejected.append({"accession": accession, "reason": f"{organism} / {level}"})
                continue
            checked = verify_report(accession)
            if not checked["ok"]:
                rejected.append({"accession": accession, "reason": checked.get("reason") or "dataset_report failed"})
                continue
            kept.append(
                {
                    "strain": checked["strain"],
                    "accession": accession,
                    "organism": checked["organism"],
                    "level": checked["level"],
                }
            )
            print(json.dumps({"event": "kept", "accession": accession, "n": len(kept)}), flush=True)
        if not token:
            break
    return kept, rejected, listed if listed else total


def download_fasta(accession: str, dest_root: Path | None = None) -> dict:
    dest = (dest_root or RAW) / accession
    dest.mkdir(parents=True, exist_ok=True)
    url = DOWNLOAD_URL.format(accession=accession)
    size = head_bytes(url)
    if size is not None and size > MAX_FASTA_BYTES:
        return {"accession": accession, "ok": False, "reason": f"HEAD size {size} > {MAX_FASTA_BYTES}", "head_bytes": size}
    zip_path = dest / "ncbi_dataset.zip"
    if not zip_path.exists():
        request = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(request, timeout=180) as response:
            zip_path.write_bytes(response.read())
    fasta = dest / "genomic.fna"
    if not fasta.exists():
        with zipfile.ZipFile(zip_path) as archive:
            names = [name for name in archive.namelist() if name.lower().endswith((".fna", ".fa", ".fasta"))]
            if not names:
                return {"accession": accession, "ok": False, "reason": "zip had no FASTA", "head_bytes": size}
            fasta.write_bytes(archive.read(names[0]))
    nbytes = fasta.stat().st_size
    if nbytes > MAX_FASTA_BYTES:
        fasta.unlink(missing_ok=True)
        return {"accession": accession, "ok": False, "reason": f"fasta {nbytes} > {MAX_FASTA_BYTES}", "head_bytes": size}
    return {
        "accession": accession,
        "ok": True,
        "fasta": str(fasta),
        "bytes": nbytes,
        "head_bytes": size,
        "url": url,
    }


def slug_fasta(item: dict) -> str:
    acc = str(item["accession"]).replace(".", "")
    slug = "".join(ch.lower() if ch.isalnum() else "" for ch in item.get("strain") or acc)
    return f"{slug or acc}_{acc}.fna"


def stage_fasta(item: dict, fasta: Path) -> Path:
    WORK.mkdir(parents=True, exist_ok=True)
    dest = WORK / slug_fasta(item)
    if not dest.exists() or dest.stat().st_size != fasta.stat().st_size:
        dest.write_bytes(fasta.read_bytes())
    return dest


def run_docker(image: str, args: list[str], mounts: list[tuple[Path, str]], stdout_path: Path | None = None, timeout: int | None = None) -> subprocess.CompletedProcess:
    command = ["docker", "run", "--rm"]
    for host, guest in mounts:
        command.extend(["-v", f"{host}:{guest}"])
    command.append(image)
    command.extend(args)
    if stdout_path is None:
        return subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=timeout)
    with stdout_path.open("w", encoding="utf-8", newline="\n") as handle:
        return subprocess.run(command, stdout=handle, stderr=subprocess.PIPE, text=True, timeout=timeout)


def align_one(item: dict, fasta_name_on_disk: str) -> dict:
    paf = WORK / f"{fasta_name_on_disk}.k12.paf"
    k12 = MAIN_WORK / REFERENCE
    if not k12.is_file():
        raise SystemExit(f"K-12 FASTA missing: {k12}")
    if not paf.exists():
        result = run_docker(
            MINIMAP_IMAGE,
            ["minimap2", "-cx", "asm5", "--cs", "-t", "4", "/ref/k12.fna", f"/data/{fasta_name_on_disk}"],
            mounts=[(MAIN_WORK, "/ref"), (WORK, "/data")],
            stdout_path=paf,
        )
        if result.returncode != 0:
            paf.unlink(missing_ok=True)
            return {"accession": item["accession"], "ok": False, "reason": result.stderr[-500:] if result.stderr else "minimap2 failed"}
    chrom = fasta_chrom(WORK / fasta_name_on_disk)
    coverage = coverage_from_paf(paf, TARGET, queries={chrom} if chrom else None)
    reference = load_fasta(MAIN_WORK / REFERENCE)[TARGET]
    length = len(reference)
    gaps = complement(coverage, length)
    n_bins = (length + BIN_BP - 1) // BIN_BP
    n_pos = 0
    n_neg = 0
    covered_bp = sum(end - start for start, end in coverage)
    for index in range(n_bins):
        start = index * BIN_BP
        end = min(length, start + BIN_BP)
        miss = uncovered_bp(gaps, start, end)
        frac = miss / (end - start) if end > start else 0.0
        if frac >= 0.5:
            n_pos += 1
        else:
            n_neg += 1
    return {
        "accession": item["accession"],
        "strain": item["strain"],
        "ok": True,
        "fasta": fasta_name_on_disk,
        "paf": str(paf),
        "chrom": chrom,
        "n_bins": n_bins,
        "n_pos": n_pos,
        "n_neg": n_neg,
        "covered_bp": covered_bp,
        "ref_bp": length,
        "covered_frac": covered_bp / length if length else None,
    }


def try_graph(staged: list[dict]) -> dict:
    main = yaml_assemblies()
    names = []
    for item in main:
        src = MAIN_WORK / (FASTA.get(item["accession"]) or fasta_name(item))
        dest = WORK / src.name
        if src.is_file() and (not dest.exists() or dest.stat().st_size != src.stat().st_size):
            shutil.copy2(src, dest)
        names.append(src.name)
    extra_names = [row["fasta"] for row in staged]
    files = [f"/data/{name}" for name in names + extra_names]
    gfa = WORK / "ecoli40.gfa"
    command = ["minigraph", "-cxggs", "-t", "4", *files]
    promote = [
        f"docker run --rm -v {WORK}:/data {MINIGRAPH_IMAGE} minigraph -cxggs -t 4 " + " ".join(f"/data/{name}" for name in names + extra_names) + " > ecoli40.gfa",
        "then minigraph -xasm --call /data/ecoli40.gfa /data/<strain>.fna for each assembly",
        "then reuse pipeline/ecoli_ml.py label_m1_events on the 40-strain call BEDs; do not overwrite results/ecoli/",
    ]
    if gfa.exists() and gfa.stat().st_size > 0:
        return {"status": "already_present", "gfa": str(gfa), "bytes": gfa.stat().st_size, "n_fasta": len(files), "promote_commands": promote}
    print(json.dumps({"event": "minigraph", "n_fasta": len(files), "timeout_sec": GRAPH_TIMEOUT_SEC}), flush=True)
    started = time.time()
    try:
        result = run_docker(
            MINIGRAPH_IMAGE,
            command,
            mounts=[(WORK, "/data")],
            stdout_path=gfa,
            timeout=GRAPH_TIMEOUT_SEC,
        )
    except subprocess.TimeoutExpired:
        gfa.unlink(missing_ok=True)
        return {
            "status": "skipped_timeout",
            "timeout_sec": GRAPH_TIMEOUT_SEC,
            "elapsed_sec": time.time() - started,
            "n_fasta": len(files),
            "reason": f"minigraph -cxggs on {len(files)} FASTAs exceeded {GRAPH_TIMEOUT_SEC} seconds",
            "promote_commands": promote,
        }
    elapsed = time.time() - started
    if result.returncode != 0:
        gfa.unlink(missing_ok=True)
        return {
            "status": "failed",
            "elapsed_sec": elapsed,
            "n_fasta": len(files),
            "reason": (result.stderr or "")[-800:],
            "promote_commands": promote,
        }
    return {
        "status": "finished",
        "gfa": str(gfa),
        "bytes": gfa.stat().st_size,
        "elapsed_sec": elapsed,
        "n_fasta": len(files),
        "promote_commands": promote,
    }


def graph_events(graph: dict, extra: list[dict]) -> dict:
    if graph.get("status") not in {"finished", "already_present"}:
        return {"status": "skipped", "reason": graph.get("reason") or graph.get("status")}
    from call_bed import events_from_call_bed
    from cs_alleles import alleles_from_paf
    from ecoli_ml import TRAIN_LABELS
    from ecoli_reconcile import keep_on_reference, load_backbone, unique_alleles
    from event_reconcile import label_m1_events
    from reconcile import Allele

    gfa = Path(graph["gfa"])
    nodes, backbone = load_backbone(gfa)
    reference = load_fasta(MAIN_WORK / REFERENCE)[TARGET]
    counts = {"match": 0, "uncovered": 0, "writing_diff": 0, "allele_mismatch": 0, "other": 0}
    n_neg = 0
    n_pos = 0
    per_strain = []
    all_items = yaml_assemblies() + extra
    for item in all_items:
        if item["accession"] == K12:
            continue
        if item.get("fasta"):
            name = item["fasta"]
        else:
            name = FASTA.get(item["accession"]) or fasta_name(item)
        fasta_path = WORK / name
        if not fasta_path.is_file():
            continue
        bed = WORK / f"{name}.call40.bed"
        if not bed.exists():
            result = run_docker(
                MINIGRAPH_IMAGE,
                ["minigraph", "-xasm", "--call", "/data/ecoli40.gfa", f"/data/{name}"],
                mounts=[(WORK, "/data")],
                stdout_path=bed,
                timeout=600,
            )
            if result.returncode != 0:
                bed.unlink(missing_ok=True)
                per_strain.append({"accession": item["accession"], "ok": False, "reason": "call failed"})
                continue
        paf = WORK / f"{name}.k12.paf"
        if not paf.is_file():
            paf = MAIN_WORK / f"{name}.k12.paf"
        if not paf.is_file():
            per_strain.append({"accession": item["accession"], "ok": False, "reason": "paf missing"})
            continue
        chrom = fasta_chrom(fasta_path)
        events = events_from_call_bed(bed, reference, nodes, backbone)
        linear = unique_alleles(
            keep_on_reference(
                reference,
                alleles_from_paf(paf, TARGET, queries={chrom} if chrom else None),
            )
        )
        coverage = coverage_from_paf(paf, TARGET, queries={chrom} if chrom else None)
        by_key = {(event["pos"], event["ref"], event["alt"]): event for event in events}
        events = list(by_key.values())
        graph_alleles = unique_alleles([Allele(event["pos"], event["ref"], event["alt"]) for event in events])
        spans = {(event["pos"], event["ref"], event["alt"]): (event["start0"], event["end0"]) for event in events}
        labels = label_m1_events(graph_alleles, linear, coverage, spans)
        row = {"accession": item["accession"], "strain": item.get("strain"), "ok": True, "n": 0, "match": 0, "uncovered": 0}
        for event in events:
            category = labels.get((event["pos"], event["ref"], event["alt"]))
            if category is None:
                continue
            row["n"] += 1
            if category in counts:
                counts[category] += 1
                row[category] = row.get(category, 0) + 1
            else:
                counts["other"] += 1
            if category == "match":
                n_neg += 1
            elif category == "uncovered":
                n_pos += 1
        per_strain.append(row)
        print(json.dumps({"event": "call", **row}), flush=True)
    return {
        "status": "finished",
        "counts": counts,
        "n_pos": n_pos,
        "n_neg": n_neg,
        "n_neg_ge_300": n_neg >= 300,
        "per_strain": per_strain,
        "note": "40-strain probe only. Shipped 18-strain results/ecoli/ were not overwritten.",
        "train_labels": list(TRAIN_LABELS),
    }


DOC_MARK = "## 额外完整装配试探"


def write_ecoli_doc(payload: dict) -> None:
    path = ROOT / "docs" / "ecoli.md"
    existing = path.read_text(encoding="utf-8") if path.is_file() else "# 大肠杆菌\n"
    bins = payload.get("coverage_bins") or {}
    graph = payload.get("graph_rebuild") or {}
    events = payload.get("events") or {}
    cmds = graph.get("promote_commands") or []
    lines = [
        DOC_MARK,
        "",
        "这是探查，不是已上线的 18 株结果。`config/ecoli.yaml` 和 `results/ecoli/` 没有改。原始 FASTA 在 `overnight_raw/ecoli_ext/`，不进 git。",
        f"NCBI Datasets v2 列出 RefSeq 完整基因组后核实 organism/level，新加 {payload.get('n_added')} 株（不含已有 18）。",
        f"对 K-12 的 minimap2 `-cx asm5 --cs` 主比对 1 kb 箱：n={bins.get('n')}，未覆盖（正类）{bins.get('n_pos')}，覆盖（负类）{bins.get('n_neg')}，株数 {bins.get('n_strains')}。",
        f"40 株 minigraph 重编：{graph.get('status')}。{graph.get('reason') or ''}".strip(),
    ]
    if events.get("status") == "finished":
        lines.append(
            f"事件级 match {events.get('n_neg')} / uncovered {events.get('n_pos')}。"
            f"n_neg≥300={'是' if events.get('n_neg_ge_300') else '否'}。这些数只记在 results/ecoli_ext/probe.json。"
        )
    else:
        lines.append("图未重编，没有事件级 match/uncovered。上线 40 株前需要先编图。")
    if cmds:
        lines.append("上线命令（不要覆盖 18 株结果，另开 work 目录）：")
        for cmd in cmds:
            lines.append(f"- `{cmd}`")
    lines.append("登录号见 `results/ecoli_ext/extra_accessions.json`。计数见 `results/ecoli_ext/probe.json`。")
    lines.append("")
    if DOC_MARK in existing:
        before, rest = existing.split(DOC_MARK, 1)
        nxt = rest.find("\n## ")
        after = rest[nxt:] if nxt >= 0 else ""
        existing = before.rstrip() + "\n\n" + "\n".join(lines).rstrip() + ("\n" + after if after else "\n")
    else:
        existing = existing.rstrip() + "\n\n" + "\n".join(lines)
    path.write_text(existing, encoding="utf-8")


def realign_from_kept() -> None:
    extra = json.loads(ACCESSIONS.read_text(encoding="utf-8"))
    kept = extra.get("kept") or []
    if not kept:
        raise SystemExit("extra_accessions.json has no kept rows")
    previous = json.loads(PROBE.read_text(encoding="utf-8")) if PROBE.is_file() else {}
    staged = []
    alignments = []
    for item in kept:
        fasta = RAW / item["accession"] / "genomic.fna"
        if not fasta.is_file():
            alignments.append({"accession": item["accession"], "ok": False, "reason": "fasta missing"})
            continue
        path = stage_fasta(item, fasta)
        staged.append({**item, "fasta": path.name, "bytes": fasta.stat().st_size})
        row = align_one(staged[-1], path.name)
        alignments.append(row)
        print(json.dumps({"event": "paf", "accession": row.get("accession"), "ok": row.get("ok"), "n_pos": row.get("n_pos"), "n_neg": row.get("n_neg")}), flush=True)
    ok_aln = [row for row in alignments if row.get("ok")]
    coverage_bins = {
        "bin_bp": BIN_BP,
        "n_strains": len(ok_aln),
        "n_bins_per_strain": ok_aln[0]["n_bins"] if ok_aln else None,
        "n_pos": int(sum(row["n_pos"] for row in ok_aln)),
        "n_neg": int(sum(row["n_neg"] for row in ok_aln)),
        "n": int(sum(row["n_bins"] for row in ok_aln)),
        "definition": "Positive = 1 kb K-12 bin with >= half uncovered by that strain's primary minimap2 alignment (MAPQ>=30, tp:A:P).",
    }
    graph = previous.get("graph_rebuild") or {"status": "skipped_timeout", "timeout_sec": GRAPH_TIMEOUT_SEC}
    names = []
    for item in yaml_assemblies():
        src = MAIN_WORK / (FASTA.get(item["accession"]) or fasta_name(item))
        names.append(src.name)
    extra_names = [row["fasta"] for row in staged]
    graph["promote_commands"] = [
        f"docker run --rm -v {WORK}:/data {MINIGRAPH_IMAGE} minigraph -cxggs -t 4 " + " ".join(f"/data/{name}" for name in names + extra_names) + " > ecoli40.gfa",
        "then minigraph -xasm --call /data/ecoli40.gfa /data/<strain>.fna for each assembly",
        "then reuse pipeline/ecoli_ml.py label_m1_events on the 40-strain call BEDs; do not overwrite results/ecoli/",
    ]
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/ecoli_ext.py",
        "n_added": len(staged),
        "n_listed_complete": previous.get("n_listed_complete") or extra.get("listed_n"),
        "n_existing": len(existing_accessions()),
        "kept": staged,
        "downloads": previous.get("downloads") or [],
        "alignments": alignments,
        "coverage_bins": coverage_bins,
        "graph_rebuild": graph,
        "events": previous.get("events") or {"status": "skipped", "reason": "graph not finished"},
        "note": "Probe only. config/ecoli.yaml and results/ecoli/ were not modified. FASTA slugs include accession so strain names cannot collide.",
    }
    PROBE.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    write_ecoli_doc(payload)
    print(json.dumps({"n_added": payload["n_added"], "coverage_bins": coverage_bins, "graph": graph.get("status")}, indent=2), flush=True)


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    skip = existing_accessions()
    print(json.dumps({"event": "list", "skip": sorted(skip)}), flush=True)
    kept, rejected, listed_n = pick_candidates(skip)
    extra_doc = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "NCBI Datasets v2 dataset_report",
        "url": REPORT_URL,
        "taxon_url": TAXON_URL + "?filters.assembly_source=refseq&filters.assembly_level=complete_genome",
        "note": (
            "Verified organism and assembly level before download. "
            "Rejected non-E. coli / Shigella / non-complete hits. "
            "FASTA only under overnight_raw/ecoli_ext. "
            "Does not replace the shipped 18-strain set."
        ),
        "kept": kept,
        "rejected_n": len(rejected),
        "rejected": rejected[:40],
        "listed_n": listed_n,
        "skipped_existing": sorted(skip),
    }
    ACCESSIONS.write_text(json.dumps(extra_doc, indent=2) + "\n", encoding="utf-8")
    downloads = []
    staged = []
    for item in kept:
        record = download_fasta(item["accession"])
        downloads.append(record)
        print(json.dumps({"event": "download", **{k: v for k, v in record.items() if k != "fasta"}}), flush=True)
        if not record.get("ok"):
            continue
        path = stage_fasta(item, Path(record["fasta"]))
        staged.append({**item, "fasta": path.name, "bytes": record["bytes"]})
    alignments = []
    for item in staged:
        row = align_one(item, item["fasta"])
        alignments.append(row)
        print(json.dumps({"event": "paf", "accession": row.get("accession"), "ok": row.get("ok"), "n_pos": row.get("n_pos"), "n_neg": row.get("n_neg")}), flush=True)
    ok_aln = [row for row in alignments if row.get("ok")]
    coverage_bins = {
        "bin_bp": BIN_BP,
        "n_strains": len(ok_aln),
        "n_bins_per_strain": ok_aln[0]["n_bins"] if ok_aln else None,
        "n_pos": int(sum(row["n_pos"] for row in ok_aln)),
        "n_neg": int(sum(row["n_neg"] for row in ok_aln)),
        "n": int(sum(row["n_bins"] for row in ok_aln)),
        "definition": "Positive = 1 kb K-12 bin with >= half uncovered by that strain's primary minimap2 alignment (MAPQ>=30, tp:A:P).",
    }
    graph = try_graph(staged) if staged else {"status": "skipped", "reason": "no new FASTA"}
    events = {"status": "skipped", "reason": "graph not finished"}
    if graph.get("status") in {"finished", "already_present"}:
        events = graph_events(graph, staged)
    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/ecoli_ext.py",
        "n_added": len(staged),
        "n_listed_complete": listed_n,
        "n_existing": len(skip),
        "kept": staged,
        "downloads": downloads,
        "alignments": alignments,
        "coverage_bins": coverage_bins,
        "graph_rebuild": {k: v for k, v in graph.items() if k != "promote_commands"} | {"promote_commands": graph.get("promote_commands")},
        "events": events,
        "note": "Probe only. config/ecoli.yaml and results/ecoli/ were not modified.",
    }
    PROBE.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    write_ecoli_doc(payload)
    print(
        json.dumps(
            {
                "n_added": payload["n_added"],
                "coverage_bins": coverage_bins,
                "graph": graph.get("status"),
                "events": {k: events.get(k) for k in ("status", "n_pos", "n_neg", "n_neg_ge_300", "reason")},
            },
            indent=2,
        ),
        flush=True,
    )


def main_work() -> Path:
    return Path(os.environ.get("PANLOOM_ECOLI", str(ECOLI_RAW))) / "work"


def stage_existing_eighteen() -> list[dict]:
    staged = []
    work18 = main_work()
    for item in yaml_assemblies():
        name = FASTA.get(item["accession"]) or fasta_name(item)
        dest = WORK / name
        src = work18 / name
        genomic = ECOLI_RAW / item["accession"] / "genomic.fna"
        if dest.is_file() and dest.stat().st_size > 0:
            staged.append({**item, "fasta": name, "ok": True, "bytes": dest.stat().st_size, "source": "work"})
            continue
        if src.is_file():
            WORK.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(src.read_bytes())
            staged.append({**item, "fasta": name, "ok": True, "bytes": dest.stat().st_size, "source": "ecoli_work"})
            continue
        if genomic.is_file():
            WORK.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(genomic.read_bytes())
            staged.append({**item, "fasta": name, "ok": True, "bytes": dest.stat().st_size, "source": "genomic"})
            continue
        record = download_fasta(item["accession"], ECOLI_RAW)
        if not record.get("ok"):
            staged.append({**item, "ok": False, "reason": record.get("reason"), "fasta": name})
            continue
        WORK.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(Path(record["fasta"]).read_bytes())
        staged.append({**item, "fasta": name, "ok": True, "bytes": dest.stat().st_size, "source": "datasets"})
    work18 = main_work()
    work18.mkdir(parents=True, exist_ok=True)
    for row in staged:
        if not row.get("ok"):
            continue
        src = WORK / row["fasta"]
        dest18 = work18 / row["fasta"]
        if src.is_file() and (not dest18.exists() or dest18.stat().st_size != src.stat().st_size):
            dest18.write_bytes(src.read_bytes())
    return staged


def write_graph40_summary(graph: dict, events: dict, extra: list[dict], eighteen: list[dict]) -> dict:
    counts = events.get("counts") or {}
    summary = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/ecoli_ext.py --graph40",
        "n_existing": len(eighteen),
        "n_extra": len(extra),
        "n_fasta_ok": sum(1 for row in eighteen + extra if row.get("ok") and row.get("fasta")),
        "graph": {k: v for k, v in graph.items() if k != "promote_commands"},
        "events": {
            "status": events.get("status"),
            "match": counts.get("match"),
            "uncovered": counts.get("uncovered"),
            "n_neg": events.get("n_neg"),
            "n_pos": events.get("n_pos"),
            "n_neg_ge_300": events.get("n_neg_ge_300"),
            "reason": events.get("reason"),
        },
        "note": "40-strain probe only. results/ecoli/ was not overwritten.",
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    GRAPH40_OUT.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    size = GRAPH40_OUT.stat().st_size
    if size > MAX_SUMMARY_BYTES:
        raise SystemExit(f"{GRAPH40_OUT} is {size} bytes, over the 20 MB guard")
    if SHIPPED_ECOLI.joinpath("reconcile.json").is_file():
        summary["shipped_reconcile_untouched"] = True
    return summary


def graph40_main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    extra_doc = json.loads(ACCESSIONS.read_text(encoding="utf-8")) if ACCESSIONS.is_file() else {"kept": []}
    kept = extra_doc.get("kept") or []
    if len(kept) != 22:
        print(json.dumps({"event": "extra_count", "n": len(kept), "expected": 22}), flush=True)
    eighteen = stage_existing_eighteen()
    extra_staged = []
    for item in kept:
        fasta = RAW / item["accession"] / "genomic.fna"
        if not fasta.is_file():
            record = download_fasta(item["accession"], RAW)
            if not record.get("ok"):
                extra_staged.append({**item, "ok": False, "reason": record.get("reason")})
                continue
            fasta = Path(record["fasta"])
        path = stage_fasta(item, fasta)
        extra_staged.append({**item, "fasta": path.name, "ok": True, "bytes": fasta.stat().st_size})
    ok_extra = [row for row in extra_staged if row.get("ok")]
    k12 = WORK / REFERENCE
    if k12.is_file():
        dest_k12 = main_work() / REFERENCE
        dest_k12.parent.mkdir(parents=True, exist_ok=True)
        if not dest_k12.exists() or dest_k12.stat().st_size != k12.stat().st_size:
            dest_k12.write_bytes(k12.read_bytes())
    for row in extra_staged + eighteen:
        if not row.get("ok") or row.get("accession") == K12:
            continue
        name = row.get("fasta")
        if not name:
            continue
        paf = WORK / f"{name}.k12.paf"
        if paf.is_file():
            continue
        aln = align_one(row, name)
        print(json.dumps({"event": "paf40", "accession": row.get("accession"), "ok": aln.get("ok")}), flush=True)
    graph = try_graph(ok_extra) if ok_extra and all(row.get("ok") for row in eighteen) else {
        "status": "skipped",
        "reason": "missing FASTA for 18-strain set or extra set",
    }
    events = {"status": "skipped", "reason": graph.get("reason") or graph.get("status")}
    if graph.get("status") in {"finished", "already_present"}:
        events = graph_events(graph, ok_extra)
    summary = write_graph40_summary(graph, events, extra_staged, eighteen)
    print(json.dumps({"graph40": summary["events"], "graph": graph.get("status"), "n_extra": summary["n_extra"]}, indent=2), flush=True)


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "--realign":
        realign_from_kept()
    elif len(sys.argv) > 1 and sys.argv[1] == "--graph40":
        graph40_main()
    else:
        main()

