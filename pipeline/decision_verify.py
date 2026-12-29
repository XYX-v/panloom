"""Recompute the decision-desk labels of one window and compare them with the published packet.

No training and no download. Writes only to --out; results/ and web/public/ are read.
Reuses decision_c4.py: leave-one-individual-out attention_v2 predictions, then label_matrix
with the protocol seed. Exit code 1 when a cell, reason or count differs.

    python pipeline/decision_verify.py c4 --out out/c4
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

import decision_c4 as decision
import human_m2

ROOT = Path(__file__).resolve().parents[1]


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def input_hashes(window: str, published: dict) -> list[dict]:
    files = {
        "alleles": f"results/{window}/alleles.json",
        "genes": f"results/{window}/genes.json",
        "attention_v2": "results/models/human_m2_attention_v2.json",
    }
    rows = []
    for key, rel in files.items():
        actual = decision.sha256_file(ROOT / rel)
        rows.append({"id": key, "path": rel, "sha256": actual, "published": published.get(key), "same": actual == published.get(key)})
    return rows


def verify(window: str, app_version: str) -> dict:
    public = ROOT / "web" / "public" / "decision" / window
    provenance = load(public / f"{window}.provenance.json")
    cells = load(public / f"{window}.cells.json")
    summary = load(public / f"{window}.summary.json")
    doc = human_m2.load_window(window)
    haplotypes = list(doc["haplotypes"])
    mat = human_m2.encode_calls(doc["calls"])
    print(f"{window}: predicting {mat.shape[1]} sites for {len(haplotypes)} haplotypes (no training)", flush=True)
    pred = decision.predict_leave_one_individual(mat, haplotypes)
    rng = np.random.default_rng(decision.SEED)
    labels, reasons, _summary = decision.label_matrix(mat, pred, doc["calls"], haplotypes, rng)
    counts = decision.count_letters(labels)
    return {
        "region": window,
        "app_version": app_version,
        "protocol_version": decision.protocol_for(window),
        "published_protocol_version": provenance.get("protocol_version"),
        "decision_script": "pipeline/decision_c4.py",
        "seed": decision.SEED,
        "trained": False,
        "not_clinical": True,
        "inputs": input_hashes(window, provenance.get("inputs") or {}),
        "counts": {key: int(counts.get(key, 0)) for key in ("I", "R", "A", "?")},
        "published_counts": summary["counts"],
        "labels_identical": labels == cells["labels"],
        "reasons_identical": reasons == cells["reasons"],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Recompute decision-desk counts and compare with the published packet.")
    parser.add_argument("window", choices=decision.WINDOWS)
    parser.add_argument("--out", required=True, help="directory for decision_<window>.json")
    parser.add_argument("--app-version", default="unknown")
    args = parser.parse_args(argv)
    report = verify(args.window, args.app_version)
    same = (
        report["labels_identical"]
        and report["reasons_identical"]
        and report["counts"] == report["published_counts"]
        and report["protocol_version"] == report["published_protocol_version"]
    )
    report["reproduced"] = same
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"decision_{args.window}.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: report[key] for key in ("region", "protocol_version", "counts", "published_counts", "reproduced")}, indent=2))
    for row in report["inputs"]:
        if not row["same"]:
            print(f"note: {row['path']} sha256 differs from the published provenance", file=sys.stderr)
    return 0 if same else 1


if __name__ == "__main__":
    raise SystemExit(main())
