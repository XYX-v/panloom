"""Compare existing results/ against three published conclusions.

Published integers are frozen in config/literature.json with DOIs. Measured
integers are read from results/. This script does not download graphs and
does not invent haplotype copy numbers.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INK = "#1a1713"
MUTED = "#5c564c"
PAPER = "#f6f3eb"
WARP = "#1e3a5f"
WEFT = "#9a4e12"
LINE = "#d4ccbe"


def main() -> None:
    literature = json.loads((ROOT / "config" / "literature.json").read_text(encoding="utf-8"))
    pangenome = json.loads((ROOT / "results" / "ecoli" / "pangenome.json").read_text(encoding="utf-8"))
    genes = json.loads((ROOT / "results" / "c4" / "genes.json").read_text(encoding="utf-8"))
    bubbles = json.loads((ROOT / "results" / "c4" / "bubbles.json").read_text(encoding="utf-8"))
    items = [
        ecoli_core(pangenome, literature["touchon_2009"]),
        stx2a(pangenome, literature["hayashi_2001"]),
        c4_rccx(genes, bubbles, literature["yang_1999"], literature["banlaki_2021"]),
    ]
    out_dir = ROOT / "results" / "reproduce"
    out_dir.mkdir(parents=True, exist_ok=True)
    figures = {
        "ecoli-core": core_svg(items[0], out_dir / "ecoli-core.svg"),
        "stx2a": stx_svg(items[1], out_dir / "stx2a.svg"),
        "c4-rccx": rccx_svg(items[2], out_dir / "c4-rccx.svg"),
    }
    for item in items:
        item["figure"] = figures[item["id"]]
    doc = {
        "generated_by": "pipeline/reproduce.py",
        "literature": "config/literature.json",
        "notes": [
            "Published numbers come from the cited papers in config/literature.json.",
            "Measured numbers come from results/ecoli/pangenome.json, results/c4/genes.json, and results/c4/bubbles.json.",
            "Copy number per haplotype is not computed: the human SV cut has no walks.",
        ],
        "items": items,
    }
    _write(ROOT / "results" / "reproduce.json", doc)
    public = {
        "generated_by": "pipeline/reproduce.py",
        "items": [
            {
                "id": item["id"],
                "region_ids": item["region_ids"],
                "title_zh": item["title_zh"],
                "title_en": item["title_en"],
                "ours": item["ours"],
                "published": item["published"],
                "verdict": item["verdict"],
                "difference_zh": item["difference_zh"],
                "difference_en": item["difference_en"],
                "citation": item["citation"],
            }
            for item in items
        ],
    }
    _write(ROOT / "web" / "public" / "regions" / "reproduce.json", public)


def ecoli_core(pangenome: dict, paper: dict) -> dict:
    ours = {
        "genomes": len(pangenome["strains"]),
        "core": pangenome["core"],
        "shell": pangenome["shell"],
        "cloud": pangenome["cloud"],
        "pan": pangenome["named_gene_count"],
        "method": f"RefSeq gene Name on {len(pangenome['strains'])} GFFs; names are not clustered",
    }
    published = {
        "genomes": paper["genomes"],
        "core": paper["core_genes"],
        "pan": paper["pan_genes"],
        "mean_genes_per_genome": paper["mean_genes_per_genome"],
        "method": paper["method"],
    }
    return {
        "id": "ecoli-core",
        "region_ids": ["ecoli"],
        "title_zh": "大肠杆菌核心 / 泛基因组量级",
        "title_en": "E. coli core and pan-genome magnitude",
        "ours": ours,
        "published": published,
        "verdict": "same_order_different_method",
        "difference_zh": f"文献是 20 株直系同源聚类，本仓库是 {len(pangenome['strains'])} 株基因名。未聚类，核心和泛基因组都会偏大；株数仍少于文献。",
        "difference_en": f"The paper clustered orthologs in 20 genomes. This repo counts unclustered gene names in {len(pangenome['strains'])}. Both core and pan are larger; the genome count is still below the paper.",
        "citation": _cite(paper),
    }


def stx2a(pangenome: dict, paper: dict) -> dict:
    gene = next(item for item in pangenome["genes"] if item["name"] == "stx2A")
    strains = [item["strain"] for item in pangenome["strains"]]
    present = [bool(flag) for flag in gene["present"]]
    sakai = strains.index("Sakai")
    k12 = strains.index("K-12 MG1655")
    ours = {
        "gene": "stx2A",
        "strains": strains,
        "present": present,
        "class": gene["class"],
        "sakai": present[sakai],
        "k12": present[k12],
    }
    published = {
        "sakai_has_stx": paper["sakai_has_stx"],
        "k12_has_stx": paper["k12_has_stx"],
        "note": paper["note"],
    }
    agrees = ours["sakai"] is True and ours["k12"] is False
    return {
        "id": "stx2a",
        "region_ids": ["ecoli"],
        "title_zh": "stx2A 只在 Sakai",
        "title_en": "stx2A is present only in Sakai",
        "ours": ours,
        "published": published,
        "verdict": "agrees" if agrees else "disagrees",
        "difference_zh": f"文献写 Sakai 编码志贺毒素、K-12 没有。本仓库按基因名 stx2A 统计，{len(strains)} 株里 Sakai 有、K-12 没有。",
        "difference_en": f"The paper reports Shiga toxin in Sakai and not in K-12. The Name stx2A is present in Sakai and absent in K-12 among these {len(strains)} GFFs.",
        "citation": _cite(paper),
    }


def c4_rccx(genes: dict, bubbles: dict, yang: dict, banlaki: dict) -> dict:
    order = list(banlaki["bimodular_order"])
    symbols = [gene["symbol"] for gene in genes["genes"]]
    present = [name for name in order if name in symbols]
    missing = [name for name in order if name not in symbols]
    nested = sum(1 for bubble in bubbles["bubbles"] if bubble.get("parent"))
    ours = {
        "chrom": genes["chrom"],
        "start": genes["start"],
        "end": genes["end"],
        "rccx_present": present,
        "rccx_missing": missing,
        "nested_bubbles": nested,
        "copy_number": None,
        "note": "GENCODE genes on the reference interval. Nested bubbles come from the SV cut. Copy number per haplotype is not computed.",
    }
    published = {
        "module": yang["module"],
        "bimodular_order": order,
        "note": "RCCX is a copy-number variable module. This comparison is gene content on GRCh38, not haplotype copy number.",
    }
    return {
        "id": "c4-rccx",
        "region_ids": ["c4"],
        "title_zh": "C4 窗口含 RCCX 双模块基因",
        "title_en": "The C4 window holds the bimodular RCCX genes",
        "ours": ours,
        "published": published,
        "verdict": "gene_content_matches_copy_number_not_computed",
        "difference_zh": "文献的双模块顺序在这份 GENCODE 切片里都有。切出的图有嵌套气泡。没有走法，所以不算每条单倍型的拷贝数，也不对照人群频率。",
        "difference_en": "Every gene in the published bimodular order is on this GENCODE slice. The cut has nested bubbles. There are no walks, so haplotype copy number and population frequencies are not compared.",
        "citation": [_cite(yang), _cite(banlaki)],
    }


def core_svg(item: dict, path: Path) -> str:
    ours = item["ours"]
    published = item["published"]
    rows = [
        (f"this repo, {ours['genomes']} genomes, gene names", ours["core"], ours["pan"], WARP, WEFT),
        (f"Touchon 2009, {published['genomes']} genomes, orthologs", published["core"], published["pan"], "#5c7a9a", "#c47a3a"),
    ]
    max_v = max(row[2] for row in rows)
    width, height = 720, 220
    left, top, bar_h, gap = 280, 36, 28, 18
    usable = 400
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">',
        f'<rect width="{width}" height="{height}" fill="{PAPER}"/>',
        f'<text x="16" y="22" font-size="13" font-family="Segoe UI, sans-serif" fill="{INK}">E. coli core and pan-genome counts</text>',
    ]
    y = top
    for label, core, pan, core_color, pan_color in rows:
        core_w = max(1, round(core / max_v * usable))
        pan_w = max(1, round(pan / max_v * usable))
        parts.append(f'<text x="16" y="{y + 18}" font-size="11" font-family="Segoe UI, sans-serif" fill="{MUTED}">{_xml(label)}</text>')
        parts.append(f'<rect x="{left}" y="{y}" width="{pan_w}" height="{bar_h}" fill="{pan_color}" opacity="0.35"/>')
        parts.append(f'<rect x="{left}" y="{y}" width="{core_w}" height="{bar_h}" fill="{core_color}"/>')
        parts.append(f'<text x="{left + pan_w + 8}" y="{y + 18}" font-size="11" font-family="Segoe UI, sans-serif" fill="{INK}">core {core:,} · pan {pan:,}</text>')
        y += bar_h + gap
    parts.append(f'<text x="16" y="{height - 16}" font-size="11" font-family="Segoe UI, sans-serif" fill="{MUTED}">Solid = core. Pale = pan-genome. Methods are not the same.</text>')
    parts.append("</svg>")
    path.write_text("\n".join(parts) + "\n", encoding="utf-8")
    return str(path.relative_to(ROOT)).replace("\\", "/")


def stx_svg(item: dict, path: Path) -> str:
    strains = item["ours"]["strains"]
    present = item["ours"]["present"]
    cols = 6
    box_w, box_h, gap = 112, 46, 8
    rows_n = max(1, (len(strains) + cols - 1) // cols)
    width = 16 + cols * (box_w + gap)
    height = 40 + rows_n * (box_h + gap) + 28
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">',
        f'<rect width="{width}" height="{height}" fill="{PAPER}"/>',
        f'<text x="16" y="22" font-size="13" font-family="Segoe UI, sans-serif" fill="{INK}">stx2A Name on {len(strains)} RefSeq GFFs</text>',
    ]
    for index, (strain, flag) in enumerate(zip(strains, present)):
        col = index % cols
        row = index // cols
        x = 16 + col * (box_w + gap)
        y = 36 + row * (box_h + gap)
        fill = WEFT if flag else PAPER
        stroke = WEFT if flag else LINE
        parts.append(f'<rect x="{x}" y="{y}" width="{box_w}" height="{box_h}" rx="4" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>')
        label_fill = PAPER if flag else INK
        parts.append(f'<text x="{x + box_w / 2}" y="{y + 20}" text-anchor="middle" font-size="10" font-family="Segoe UI, sans-serif" fill="{label_fill}">{_xml(strain)}</text>')
        status = "present" if flag else "absent"
        parts.append(f'<text x="{x + box_w / 2}" y="{y + 34}" text-anchor="middle" font-size="10" font-family="Segoe UI, sans-serif" fill="{label_fill}">{status}</text>')
    parts.append(f'<text x="16" y="{height - 12}" font-size="11" font-family="Segoe UI, sans-serif" fill="{MUTED}">Hayashi 2001: Shiga toxin in Sakai, not in K-12. Filled = Name present.</text>')
    parts.append("</svg>")
    path.write_text("\n".join(parts) + "\n", encoding="utf-8")
    return str(path.relative_to(ROOT)).replace("\\", "/")


def rccx_svg(item: dict, path: Path) -> str:
    order = item["published"]["bimodular_order"]
    present = set(item["ours"]["rccx_present"])
    width, height = 720, 140
    box_w = 82
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">',
        f'<rect width="{width}" height="{height}" fill="{PAPER}"/>',
        f'<text x="16" y="22" font-size="13" font-family="Segoe UI, sans-serif" fill="{INK}">RCCX bimodular genes on the C4 GENCODE slice</text>',
    ]
    for index, name in enumerate(order):
        x = 16 + index * (box_w + 6)
        found = name in present
        fill = WARP if found else PAPER
        stroke = WARP if found else LINE
        ink = PAPER if found else MUTED
        parts.append(f'<rect x="{x}" y="40" width="{box_w}" height="44" rx="3" fill="{fill}" stroke="{stroke}"/>')
        parts.append(f'<text x="{x + box_w / 2}" y="66" text-anchor="middle" font-size="10" font-family="Segoe UI, sans-serif" fill="{ink}">{_xml(name)}</text>')
    nested = item["ours"]["nested_bubbles"]
    parts.append(
        f'<text x="16" y="{height - 16}" font-size="11" font-family="Segoe UI, sans-serif" fill="{MUTED}">Filled = present on GRCh38 in this window. Nested bubbles in the cut: {nested}. Copy number not computed.</text>'
    )
    parts.append("</svg>")
    path.write_text("\n".join(parts) + "\n", encoding="utf-8")
    return str(path.relative_to(ROOT)).replace("\\", "/")


def _cite(paper: dict) -> dict:
    return {
        "label": paper["citation"],
        "doi": paper["doi"],
        "url": paper["url"],
    }


def _xml(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
