"""Write a region bundle: HTML report, bubble BED, subgraph GFA, CSV, VCF-like reconcile, reproduce.sh.

Numbers come from results/. Long sequences are not copied. Walks are omitted when path_count is 0.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP_VERSION = "v1.12.1"
NOT_CLINICAL = "Research and teaching only. Not for clinical use."
DECISION_WINDOWS = ("c4", "mhc-ii", "amy1", "lpa", "kir", "cfh")


def full_sequence(node: dict) -> str:
    """The node sequence when the stored string covers the whole node, else '*'."""
    length = node.get("length")
    for key in ("sequence", "preview"):
        value = node.get(key)
        if value and set(value.upper()) <= set("ACGTN") and (length is None or len(value) == int(length)):
            return value
    return "*"


def write_gfa(graph: dict, dest: Path) -> None:
    lines = ["H\tVN:Z:1.0", f"H\tRS:Z:{graph.get('reference', '.')}", f"H\tRG:Z:{graph.get('region_id', '.')}"]
    lines.append(f"# PanLoom subgraph from results/. '*' means the sequence is not stored. {NOT_CLINICAL}")
    for node in graph.get("nodes") or []:
        seq = full_sequence(node)
        length = node.get("length") or (len(seq) if seq != "*" else None)
        extra = "" if length is None else f"\tLN:i:{int(length)}"
        if node.get("so") is not None:
            extra += f"\tSO:i:{int(node['so'])}"
        lines.append(f"S\t{node['id']}\t{seq}{extra}")
    for edge in graph.get("edges") or []:
        lines.append(
            f"L\t{edge['from']}\t{edge.get('from_orient') or '+'}\t{edge['to']}\t{edge.get('to_orient') or '+'}\t{edge.get('cigar') or '0M'}"
        )
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_bed(bubbles: list[dict], chrom: str, dest: Path) -> None:
    rows = ["#chrom\tstart\tend\tname\tkind\tmembers"]
    for bubble in bubbles:
        start = int(bubble.get("start") or 0)
        end = int(bubble.get("end") or start)
        rows.append(f"{chrom}\t{start}\t{end}\t{bubble.get('id')}\t{bubble.get('kind')}\t{len(bubble.get('members') or [])}")
    dest.write_text("\n".join(rows) + "\n", encoding="utf-8")


def write_csv(bubbles: list[dict], dest: Path) -> None:
    rows = ["id,kind,start,end,members,parent,genes"]
    for bubble in bubbles:
        genes = ";".join(bubble.get("genes") or [])
        rows.append(
            ",".join(
                [
                    str(bubble.get("id")),
                    str(bubble.get("kind")),
                    str(bubble.get("start")),
                    str(bubble.get("end")),
                    str(len(bubble.get("members") or [])),
                    str(bubble.get("parent") or ""),
                    genes.replace(",", ";"),
                ]
            )
        )
    dest.write_text("\n".join(rows) + "\n", encoding="utf-8")


def write_html(region: str, graph: dict, reconcile: dict, dest: Path, gbz: dict | None = None) -> None:
    totals = reconcile.get("totals") or {}
    path_count = graph.get("path_count")
    if path_count is None:
        path_count = len(graph.get("paths") or [])
    occupancy = (gbz or {}).get("occupancy") or {}
    rows = "".join(
        f"<tr><td>{key}</td><td>{int(totals.get(key) or 0)}</td></tr>"
        for key in ("match", "graph_only", "linear_only", "allele_mismatch", "incomparable")
    )
    occ_rows = "".join(
        f"<tr><td>{key}</td><td>{int(occupancy.get(key) or 0)}</td></tr>"
        for key in ("core", "shell", "cloud", "unassigned")
    )
    dest.write_text(
        "<!doctype html><meta charset='utf-8'><title>PanLoom "
        + region
        + "</title><style>body{font:16px/1.45 Segoe UI,sans-serif;max-width:40rem;margin:1.5rem auto;color:#1a1713;background:#f6f3eb}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d4ccbe;padding:4px 8px;text-align:left}th{font-weight:600}</style><h1>PanLoom "
        + region
        + "</h1><p>Research and teaching only. Not for clinical decisions.</p><p>nodes "
        + str(graph.get("node_count") or len(graph.get("nodes") or []))
        + ", edges "
        + str(graph.get("edge_count") or len(graph.get("edges") or []))
        + ", path_count "
        + str(path_count)
        + ", n_records "
        + str(int(reconcile.get("n_records") or sum(int(totals.get(key) or 0) for key in ("match", "graph_only", "linear_only", "allele_mismatch", "incomparable"))))
        + ", records_listed "
        + str(int(reconcile.get("records_listed") or len(reconcile.get("records") or [])))
        + ", gbz_threads "
        + str(int((gbz or {}).get("thread_count") or 0))
        + ", gbz_occupancy "
        + str(occupancy.get("status") or "not_obtained")
        + "</p><table><thead><tr><th>category</th><th>n</th></tr></thead><tbody>"
        + rows
        + "</tbody></table><h2>GBZ occupancy</h2><table><thead><tr><th>class</th><th>n</th></tr></thead><tbody>"
        + occ_rows
        + "</tbody></table><p>Numbers copied from results/. Totals are complete; listed records may be clipped. Walks are omitted when path_count is 0. GBZ occupancy is on GBZ node ids and is not occupancy of the SV rGFA. Coverage is undefined. reconcile.vcf is listed site records from the same file, not haplotype walks.</p>\n",
        encoding="utf-8",
    )


def write_vcf(chrom: str, records: list[dict], dest: Path, total: int | None = None) -> None:
    lines = [
        "##fileformat=VCFv4.2",
        "##source=PanLoom reconcile records. Not a haplotype walk. ALT/REF longer than 16 may be clipped.",
        f"##panloom_records_listed: {sum(r.get('pos') is not None for r in records)} of {total if total is not None else len(records)}",
        f"##panloom_use: {NOT_CLINICAL}",
        '##INFO=<ID=CAT,Number=1,Type=String,Description="reconcile category">',
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO",
    ]
    for record in records:
        pos = record.get("pos")
        if pos is None:
            continue
        ref = str(record.get("ref") or "N")
        alt = str(record.get("alt") or ".")
        category = str(record.get("category") or ".")
        lines.append(f"{chrom}\t{int(pos)}\t.\t{ref}\t{alt}\t.\t.\tCAT={category}")
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_reproduce(region: str, dest: Path) -> None:
    decision = region in DECISION_WINDOWS
    lines = [
        "#!/usr/bin/env sh",
        f"# app: PanLoom {APP_VERSION}",
        f"# region: {region}",
        "# run from the repository root: sh reproduce.sh   (PYTHON and PANLOOM_OUT are optional)",
        "# needs a clone of the repository and Python with the project installed (pip install -e .)",
    ]
    if decision:
        protocol = "c4-decision-1.0" if region == "c4" else "m2-decision-1.0"
        lines += [
            "# method: attention_v2, single-site leave-one-individual-out; no training",
            f"# protocol_version: {protocol}",
            "# decision script: pipeline/decision_c4.py, run through pipeline/decision_verify.py",
            f"# inputs: results/{region}/alleles.json, results/{region}/genes.json, results/models/human_m2_attention_v2.json",
        ]
    else:
        lines += ["# decision numbers: none published for this region", f"# inputs: results/{region}/"]
    lines += [
        f"# use: {NOT_CLINICAL}",
        "set -eu",
        'PY="${PYTHON:-python}"',
        f'OUT="${{PANLOOM_OUT:-panloom-repro-{region}}}"',
        'if [ ! -f panloom/cli.py ]; then echo "Run this from the PanLoom repository root." >&2; exit 2; fi',
        "PYTHONDONTWRITEBYTECODE=1",
        "export PYTHONDONTWRITEBYTECODE",
        f'"$PY" -m panloom export --region {region} --out "$OUT"/bundle',
    ]
    if decision:
        lines.append(f'"$PY" pipeline/decision_verify.py {region} --out "$OUT" --app-version {APP_VERSION}')
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def full_records(region: str, reconcile: dict) -> list[dict]:
    """results/ keeps a clipped list for human windows; the published file holds every row."""
    listed = reconcile.get("records") or []
    public = ROOT / "web" / "public" / "regions" / f"{region}.reconcile.json"
    if not public.is_file():
        return listed
    doc = json.loads(public.read_text(encoding="utf-8"))
    rows = doc.get("records") or []
    if len(rows) > len(listed) and doc.get("totals") == reconcile.get("totals") and rows[: len(listed)] == listed:
        return rows
    return listed


def export_region(region: str, out: Path) -> int:
    src = ROOT / "results" / region
    if not src.is_dir():
        print(f"results/{region} is missing.")
        return 2
    graph = json.loads((src / "graph.json").read_text(encoding="utf-8")) if (src / "graph.json").is_file() else {}
    bubbles_doc = json.loads((src / "bubbles.json").read_text(encoding="utf-8")) if (src / "bubbles.json").is_file() else {}
    reconcile = json.loads((src / "reconcile.json").read_text(encoding="utf-8")) if (src / "reconcile.json").is_file() else {}
    chrom = graph.get("reference") or region
    records = full_records(region, reconcile)
    if records:
        reconcile = {**reconcile, "records": records, "records_listed": len(records)}
    out.mkdir(parents=True, exist_ok=True)
    if graph:
        write_gfa(graph, out / "subgraph.gfa")
    bubbles = bubbles_doc.get("bubbles") or []
    if bubbles:
        write_bed(bubbles, str(chrom), out / "bubbles.bed")
        write_csv(bubbles, out / "bubbles.csv")
    walks = ROOT / "results" / "human" / "walks" / f"{region}.paths.json"
    gbz = json.loads(walks.read_text(encoding="utf-8")) if walks.is_file() else {}
    write_html(region, graph, reconcile, out / "report.html", gbz)
    if records:
        total = sum(int(value) for value in (reconcile.get("totals") or {}).values()) or len(records)
        write_vcf(str(chrom), records, out / "reconcile.vcf", total)
    write_reproduce(region, out / "reproduce.sh")
    copied = 0
    for path in sorted(src.glob("*.json")):
        (out / path.name).write_bytes(path.read_bytes())
        copied += 1
    path_count = graph.get("path_count")
    if path_count is None:
        path_count = len(graph.get("paths") or [])
    print(json.dumps({"region": region, "out": str(out), "json": copied, "path_count": path_count}, indent=2))
    return 0
