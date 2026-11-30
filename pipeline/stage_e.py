"""Stage E: E. coli diagnostic polish. Does not retrain GCN or M2."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

from bubble_check import main as write_bubble_checks
from ecoli_ml import run_stage_e_ml
from ecoli_reconcile import main as write_reconcile
from repeats import event_repeat, load_k12_repeats

ROOT = Path(__file__).resolve().parents[1]
FAIL_N = 30


def main() -> None:
    ml = run_stage_e_ml()
    write_reconcile()
    attr = write_reconcile_attribution()
    write_bubble_checks()
    print(
        json.dumps(
            {
                "m1_n": ml["n"],
                "repeat": {name: row.get("auroc") for name, row in ml["repeat"].items()},
                "split": ml["split"]["disjoint"],
                "seed_ok": ml["seed"]["within_tol"],
                "precompute_ok": ml["precompute"]["within_tol"],
                "reconcile_attributions": attr["n"],
            },
            indent=2,
        )
    )


def write_reconcile_attribution() -> dict:
    doc = json.loads((ROOT / "results" / "ecoli" / "reconcile.json").read_text(encoding="utf-8"))
    repeats = load_k12_repeats()
    failures = [row for row in doc["records"] if row["category"] != "match"]
    buckets: dict[str, list[dict]] = defaultdict(list)
    for row in failures:
        buckets[row["category"]].append(row)
    picked: list[dict] = []
    seen: set[tuple] = set()
    order = ("graph_only", "linear_only", "allele_mismatch", "incomparable")
    while len(picked) < FAIL_N and any(buckets[key] for key in order):
        for key in order:
            if len(picked) >= FAIL_N or not buckets[key]:
                continue
            row = buckets[key].pop(0)
            ident = (row.get("strain"), row["category"], row["pos"], row.get("ref"), row.get("alt"))
            if ident in seen:
                continue
            seen.add(ident)
            picked.append(annotate_reconcile(row, repeats))
    payload = {
        "generated_by": "pipeline/stage_e.py",
        "n": len(picked),
        "n_failures": len(failures),
        "by_category": {key: int(sum(1 for row in failures if row["category"] == key)) for key in order},
        "examples": picked,
    }
    path = ROOT / "results" / "models" / "reconcile_failures.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_attr_md(payload)
    return payload


def annotate_reconcile(row: dict, repeats: list[dict]) -> dict:
    start0 = int(row["pos"]) - 1
    end0 = start0 + int(row.get("ref_len") or 0)
    hit = event_repeat(start0, end0, repeats)
    kind = "ins" if (row.get("ref_len") or 0) == 0 else "del" if (row.get("alt_len") or 0) == 0 else "other"
    if row["category"] == "graph_only":
        reason = "minigraph --call allele not in minimap2 cs alleles"
    elif row["category"] == "linear_only":
        reason = "minimap2 indel/MNV not in minigraph --call"
    elif row["category"] == "allele_mismatch":
        reason = "overlapping graph and linear alleles, different sequence"
    else:
        reason = "incomparable under the reconcile atomizer"
    if hit:
        reason = f"{reason}; overlaps K-12 {hit['type']} {hit['name']}"
    return {
        **row,
        "kind": kind,
        "in_repeat": hit is not None,
        "repeat_name": None if hit is None else hit["name"],
        "reason": reason,
    }


def write_attr_md(payload: dict) -> None:
    lines = [
        "# 大肠杆菌对账失败归因",
        "",
        f"脚本统计失败 {payload['n_failures']} 条，下列 {payload['n']} 条按类别轮转抽取。原因只引用对账类别、长度和 K-12 GFF 重复重叠，不编生物学故事。",
        "",
        f"graph_only {payload['by_category'].get('graph_only', 0)}，linear_only {payload['by_category'].get('linear_only', 0)}，"
        f"allele_mismatch {payload['by_category'].get('allele_mismatch', 0)}，incomparable {payload['by_category'].get('incomparable', 0)}。",
        "",
        "| strain | pos | category | kind | in_repeat | reason |",
        "|---|---|---|---|---|---|",
    ]
    for row in payload["examples"]:
        lines.append(
            f"| {row.get('strain')} | {row['pos']} | {row['category']} | {row['kind']} | {row['in_repeat']} | {row['reason']} |"
        )
    lines.append("")
    (ROOT / "docs" / "failures-attribution.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
