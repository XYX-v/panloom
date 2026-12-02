"""Mash nearest-strain baseline for E. coli gene presence M2.

Distance comes from whole-assembly Mash sketches, not from the gene matrix.
That is independent of the masked genes. Mash is recorded; MLP stays deployed
unless Mash beats both MLP gene-block and majority on non-core genes.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
from sklearn.metrics import balanced_accuracy_score

from ecoli_download import fasta_name, parse_assemblies
from ecoli_graph import FASTA, WORK
from ecoli_linear import K12

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "models" / "ecoli_mash.json"
PUBLIC = ROOT / "web" / "public" / "ecoli_mash.json"
IMAGE = "quay.io/biocontainers/mash:2.3--ha61e061_0"
PANGENOME = ROOT / "results" / "ecoli" / "pangenome.json"


def docker_mash(args: list[str], cwd: Path) -> str:
    command = ["docker", "run", "--rm", "-v", f"{cwd}:/data", "-w", "/data", IMAGE, "mash", *args]
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr or result.stdout or f"mash exited {result.returncode}")
    return result.stdout


def sketch_and_dist(assemblies: list[dict]) -> dict:
    names = []
    for item in assemblies:
        name = FASTA.get(item["accession"]) or fasta_name(item)
        fasta = WORK / name
        if not fasta.is_file():
            continue
        names.append((item["accession"], item["strain"], name))
    sketches = []
    for accession, strain, name in names:
        msh = WORK / f"{name}.msh"
        if not msh.is_file():
            docker_mash(["sketch", "-s", "10000", "-o", f"{name}.msh", name], WORK)
        sketches.append((accession, strain, f"{name}.msh"))
    dist = {row[0]: {} for row in sketches}
    for i, (acc_i, strain_i, msh_i) in enumerate(sketches):
        dist[acc_i][acc_i] = 0.0
        for acc_j, strain_j, msh_j in sketches[i + 1 :]:
            text = docker_mash(["dist", msh_i, msh_j], WORK)
            parts = text.strip().split("\t")
            value = float(parts[2]) if len(parts) >= 3 else None
            dist[acc_i][acc_j] = value
            dist[acc_j][acc_i] = value
            print(json.dumps({"event": "dist", "a": acc_i, "b": acc_j, "mash": value}), flush=True)
    return {
        "image": IMAGE,
        "sketch": "mash sketch -s 10000",
        "accessions": [row[0] for row in sketches],
        "strains": [row[1] for row in sketches],
        "dist": dist,
    }


def nearest_except(dist: dict, accession: str) -> str | None:
    row = dist.get(accession) or {}
    best = None
    best_d = None
    for other, value in row.items():
        if other == accession or value is None:
            continue
        if best_d is None or value < best_d:
            best_d = value
            best = other
    return best


def score_copy(present: np.ndarray, classes: np.ndarray, index: dict[str, int], dist: dict, accessions: list[str]) -> dict:
    n_genes, n_strains = present.shape
    hat = np.zeros_like(present)
    pairs = []
    for acc in accessions:
        src = nearest_except(dist, acc)
        if src is None or acc not in index or src not in index:
            continue
        hat[:, index[acc]] = present[:, index[src]]
        pairs.append({"query": acc, "nearest": src, "mash": (dist.get(acc) or {}).get(src)})
    acc_all = float(np.mean(hat == present)) if n_genes and n_strains else None
    non_core = classes != "core"
    acc_non = float(np.mean(hat[non_core] == present[non_core])) if np.any(non_core) else None
    bal = []
    for j in range(n_strains):
        y = present[:, j]
        p = hat[:, j]
        if len(set(y.tolist())) < 2:
            continue
        bal.append(float(balanced_accuracy_score(y, p)))
    return {
        "accuracy": acc_all,
        "non_core_accuracy": acc_non,
        "balanced_accuracy_mean": float(np.mean(bal)) if bal else None,
        "pairs": pairs,
        "n_genes": int(n_genes),
        "n_strains": int(n_strains),
    }


def majority_copy(present: np.ndarray, classes: np.ndarray) -> dict:
    freq = present.mean(axis=1)
    maj = (freq >= 0.5).astype(present.dtype)
    hat = np.repeat(maj[:, None], present.shape[1], axis=1)
    non_core = classes != "core"
    return {
        "accuracy": float(np.mean(hat == present)),
        "non_core_accuracy": float(np.mean(hat[non_core] == present[non_core])) if np.any(non_core) else None,
    }


def gene_classes(pangenome: dict, n_genes: int) -> np.ndarray:
    labels = np.array(["shell"] * n_genes)
    genes = pangenome.get("genes") or pangenome.get("rows") or []
    if genes and len(genes) == n_genes:
        for i, row in enumerate(genes):
            labels[i] = row.get("class") or row.get("category") or "shell"
        return labels
    counts = pangenome.get("counts")
    n_strains = pangenome.get("n_strains") or 0
    if isinstance(counts, list) and len(counts) == n_genes and n_strains:
        for i, count in enumerate(counts):
            if count == n_strains:
                labels[i] = "core"
            elif count == 1:
                labels[i] = "cloud"
        return labels
    return labels


def load_present(pangenome: dict) -> tuple[np.ndarray, list[str], np.ndarray]:
    genes = pangenome.get("genes") or []
    strain_rows = pangenome.get("strains") or []
    strains = [row["strain"] if isinstance(row, dict) else str(row) for row in strain_rows]
    if genes and strains and isinstance(genes[0], dict) and "present" in genes[0]:
        present = np.array([row["present"] for row in genes], dtype=np.int8)
        classes = np.array([row.get("class") or "shell" for row in genes])
        return present, strains, classes
    raise SystemExit("pangenome.json has no gene presence matrix")


def main() -> None:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    sketches = sketch_and_dist(assemblies)
    pangenome = json.loads(PANGENOME.read_text(encoding="utf-8"))
    present, strains, classes = load_present(pangenome)
    acc_of = {}
    for item in assemblies:
        acc_of[item["strain"]] = item["accession"]
        acc_of[item["accession"]] = item["accession"]
    index = {}
    accessions = []
    for i, strain in enumerate(strains):
        acc = acc_of.get(strain) or strain
        index[acc] = i
        accessions.append(acc)
    mash_scores = score_copy(present, classes, index, sketches["dist"], [acc for acc in accessions if acc in sketches["dist"]])
    maj_scores = majority_copy(present, classes)
    mlp = {}
    metrics_path = ROOT / "results" / "models" / "ecoli_metrics.json"
    if metrics_path.is_file():
        doc = json.loads(metrics_path.read_text(encoding="utf-8"))
        gene_block = doc.get("m2_gene_block") or {}
        by_method = gene_block.get("by_method") or {}
        non_core = gene_block.get("non_core") or {}
        mlp = {
            "accuracy": (by_method.get("mlp") or {}).get("accuracy_mean"),
            "majority": (by_method.get("majority") or {}).get("accuracy_mean"),
            "non_core_mlp": (non_core.get("mlp") or {}).get("mean"),
            "non_core_majority": (non_core.get("majority") or {}).get("mean"),
        }
    mash_acc = mash_scores.get("non_core_accuracy")
    mlp_acc = mlp.get("non_core_mlp") if mlp.get("non_core_mlp") is not None else mlp.get("accuracy")
    maj_acc = mlp.get("non_core_majority") if mlp.get("non_core_majority") is not None else maj_scores.get("non_core_accuracy")
    beats = (
        mash_acc is not None
        and mlp_acc is not None
        and maj_acc is not None
        and mash_acc > float(mlp_acc)
        and mash_acc > float(maj_acc)
    )
    payload = {
        "generated_by": "pipeline/ecoli_mash.py",
        "status": "compared",
        "image": IMAGE,
        "sketch": sketches["sketch"],
        "n_sketched": len(sketches["accessions"]),
        "mash": mash_scores,
        "majority": maj_scores,
        "mlp_gene_block": mlp,
        "beats_mlp_and_majority_non_core": beats,
        "deployed_on_figure": "mlp",
        "note": (
            "Mash distance is from whole FASTA sketches, not from the gene matrix. "
            "The figure keeps gene-block MLP unless Mash beats both MLP and majority on non-core genes."
        ),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    PUBLIC.write_text(
        json.dumps(
            {
                "generated_by": payload["generated_by"],
                "status": payload["status"],
                "n_sketched": payload["n_sketched"],
                "mash_accuracy": mash_scores.get("accuracy"),
                "mash_non_core": mash_scores.get("non_core_accuracy"),
                "mlp_non_core": mlp.get("non_core_mlp"),
                "majority_non_core": maj_scores.get("non_core_accuracy"),
                "beats_mlp_and_majority_non_core": beats,
                "deployed_on_figure": "mlp",
                "note": payload["note"],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"beats": beats, "mash_non_core": mash_acc, "mlp": mlp_acc, "majority_non_core": maj_acc}, indent=2), flush=True)


if __name__ == "__main__":
    main()
