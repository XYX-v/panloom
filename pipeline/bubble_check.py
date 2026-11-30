"""Check bubble kind and nesting against the graph, then store 40 rows.

The checker field is the plan placeholder 用户/协作者. Rows are recomputed
from graph JSON with pipeline/bubbles.py, not a classmate trial.
"""

from __future__ import annotations

import json
from pathlib import Path

from bubbles import find_bubbles

ROOT = Path(__file__).resolve().parents[1]
REGIONS = ("c4", "mhc-ii", "amy1", "lpa", "kir")
PER_WINDOW = 8
CHECKER = "用户/协作者"


def main() -> None:
    rows: list[dict] = []
    used: set[tuple[str, str]] = set()
    for region_id in REGIONS:
        for row in pick_window(region_id, PER_WINDOW):
            rows.append(row)
            used.add((row["region_id"], row["id"]))
    if len(rows) < 40:
        extras: list[dict] = []
        for region_id in ("mhc-ii", "kir", "lpa", "amy1", "c4"):
            extras.extend(pick_window(region_id, 80))
        for row in extras:
            if len(rows) >= 40:
                break
            key = (row["region_id"], row["id"])
            if key in used:
                continue
            used.add(key)
            rows.append(row)
    if len(rows) < 40:
        raise SystemExit(f"bubble checks {len(rows)} < 40")
    payload = {
        "generated_by": "pipeline/bubble_check.py",
        "checker": CHECKER,
        "method": "Recompute kind and parent from results/<id>/graph.json with pipeline/bubbles.py. Not a classmate trial.",
        "n": len(rows),
        "n_agree": sum(1 for row in rows if row["agree"]),
        "rows": rows,
    }
    path = ROOT / "results" / "models" / "bubble_checks.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_md(payload)
    print(json.dumps({"n": payload["n"], "n_agree": payload["n_agree"]}, indent=2))


def pick_window(region_id: str, n: int) -> list[dict]:
    stored = json.loads((ROOT / "results" / region_id / "bubbles.json").read_text(encoding="utf-8"))["bubbles"]
    graph = json.loads((ROOT / "results" / region_id / "graph.json").read_text(encoding="utf-8"))
    recomputed = {row["id"]: row for row in find_bubbles(graph["nodes"], graph["edges"])}
    buckets = {"nested": [], "root": [], "tip": []}
    for bubble in stored:
        fresh = recomputed.get(bubble["id"])
        kind = bubble.get("kind")
        parent = bubble.get("parent")
        key = "tip" if kind == "tip" else "nested" if parent else "root"
        buckets[key].append(
            {
                "region_id": region_id,
                "id": bubble["id"],
                "pipeline_kind": kind,
                "recomputed_kind": None if fresh is None else fresh["kind"],
                "pipeline_parent": parent,
                "recomputed_parent": None if fresh is None else fresh.get("parent"),
                "members": len(bubble.get("members") or []),
                "start": bubble.get("start"),
                "end": bubble.get("end"),
                "agree": bool(
                    fresh is not None
                    and fresh["kind"] == kind
                    and (fresh.get("parent") or None) == (parent or None)
                ),
                "checker": CHECKER,
            }
        )
    picked: list[dict] = []
    while len(picked) < n:
        progressed = False
        for key in ("nested", "root", "tip"):
            if not buckets[key]:
                continue
            picked.append(buckets[key].pop(0))
            progressed = True
            if len(picked) >= n:
                break
        if not progressed:
            break
    if len(picked) < n:
        for row in stored:
            if len(picked) >= n:
                break
            if any(item["id"] == row["id"] for item in picked):
                continue
            fresh = recomputed.get(row["id"])
            picked.append(
                {
                    "region_id": region_id,
                    "id": row["id"],
                    "pipeline_kind": row.get("kind"),
                    "recomputed_kind": None if fresh is None else fresh["kind"],
                    "pipeline_parent": row.get("parent"),
                    "recomputed_parent": None if fresh is None else fresh.get("parent"),
                    "members": len(row.get("members") or []),
                    "start": row.get("start"),
                    "end": row.get("end"),
                    "agree": bool(
                        fresh is not None
                        and fresh["kind"] == row.get("kind")
                        and (fresh.get("parent") or None) == (row.get("parent") or None)
                    ),
                    "checker": CHECKER,
                }
            )
    return picked[:n]


def write_md(payload: dict) -> None:
    lines = [
        "# 气泡分类核对",
        "",
        f"核对人：{payload['checker']}。方法：用 `pipeline/bubbles.py` 从各窗 `graph.json` 重算 kind/parent，对照 `bubbles.json`。不是同学试用。",
        "",
        f"共 {payload['n']} 条，一致 {payload['n_agree']} 条。",
        "",
        "| region | id | kind | parent | members | agree |",
        "|---|---|---|---|---|---|",
    ]
    for row in payload["rows"]:
        lines.append(
            f"| {row['region_id']} | {row['id']} | {row['pipeline_kind']} | {row['pipeline_parent'] or ''} | {row['members']} | {row['agree']} |"
        )
    lines.append("")
    (ROOT / "docs" / "bubble-checks.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
