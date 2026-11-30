"""Core / pan-genome growth from the existing gene-name presence matrix.

This is gene Name presence, not ortholog clustering. k=18 must match
pangenome.json core and named_gene_count.
"""

from __future__ import annotations

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPEATS = 40
SEED = 0


def main() -> None:
    pangenome = json.loads((ROOT / "results" / "ecoli" / "pangenome.json").read_text(encoding="utf-8"))
    strains = pangenome["strains"]
    genes = pangenome["genes"]
    n_strains = len(strains)
    masks = []
    for gene in genes:
        bits = 0
        for index, flag in enumerate(gene["present"]):
            if flag:
                bits |= 1 << index
        masks.append(bits)
    rng = random.Random(SEED)
    series = []
    for k in range(1, n_strains + 1):
        cores: list[int] = []
        pans: list[int] = []
        for _ in range(REPEATS):
            chosen = rng.sample(range(n_strains), k)
            select = 0
            for index in chosen:
                select |= 1 << index
            core = 0
            pan = 0
            for bits in masks:
                hit = bits & select
                if hit:
                    pan += 1
                    if hit == select:
                        core += 1
            cores.append(core)
            pans.append(pan)
        series.append(
            {
                "k": k,
                "core_mean": sum(cores) / len(cores),
                "core_min": min(cores),
                "core_max": max(cores),
                "pan_mean": sum(pans) / len(pans),
                "pan_min": min(pans),
                "pan_max": max(pans),
            }
        )
    last = series[-1]
    if round(last["core_mean"]) != pangenome["core"] or round(last["pan_mean"]) != pangenome["named_gene_count"]:
        raise SystemExit(f"k={n_strains} core/pan {last['core_mean']}/{last['pan_mean']} != {pangenome['core']}/{pangenome['named_gene_count']}")
    doc = {
        "generated_by": "pipeline/ecoli_growth.py",
        "n_strains": n_strains,
        "n_genes": len(genes),
        "repeats": REPEATS,
        "seed": SEED,
        "note": "Gene Name presence on these GFFs. Not ortholog clustering. k equals the number of genomes in the random prefix.",
        "full": {"core": pangenome["core"], "pan": pangenome["named_gene_count"]},
        "series": series,
    }
    (ROOT / "results" / "ecoli" / "growth.json").write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    public_dir = ROOT / "web" / "public"
    public_dir.mkdir(parents=True, exist_ok=True)
    (public_dir / "ecoli_growth.json").write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    figures = public_dir / "reproduce"
    figures.mkdir(parents=True, exist_ok=True)
    for name in ("ecoli-core.svg", "stx2a.svg", "c4-rccx.svg"):
        src = ROOT / "results" / "reproduce" / name
        if src.is_file():
            (figures / name).write_bytes(src.read_bytes())
    failures_path = ROOT / "results" / "models" / "m1_failures.json"
    if failures_path.is_file():
        failures = json.loads(failures_path.read_text(encoding="utf-8"))
        slim = {
            "generated_by": failures.get("generated_by"),
            "n_errors": failures.get("n_errors"),
            "examples": (failures.get("examples") or [])[:30],
            "note": "Explore-only E. coli M1 errors. Not coverage prediction.",
        }
        (public_dir / "m1_failures.json").write_text(json.dumps(slim, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"n_strains": n_strains, "k18_core": last["core_mean"], "k18_pan": last["pan_mean"]}, indent=2))


if __name__ == "__main__":
    main()
