"""Write the static read-only API under web/public/api/ from results/ and public JSON."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "web" / "public"
API = PUBLIC / "api"
RESULTS = ROOT / "results"
PIPELINE = ROOT / "pipeline"
if str(PIPELINE) not in sys.path:
    sys.path.insert(0, str(PIPELINE))

PREFERRED_HAPS = [
    "HG002#1",
    "HG002#2",
    "CHM13#1",
    "CHM13#2",
    "HG005#1",
    "HG005#2",
    "HG00097#1",
    "HG00733#1",
    "HG01109#1",
    "HG01258#1",
    "HG02080#1",
    "HG02602#1",
]


def _load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _dump(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def export_demo(out: Path | None = None) -> Path:
    dest = out or API
    dest.mkdir(parents=True, exist_ok=True)

    from export_regions_api import write_failures, write_regions

    write_regions(dest / "regions.json")
    write_failures(dest / "failures.json")
    m1 = _m1()
    m2 = _m2()
    completion = _completion()

    _dump(dest / "models" / "m1.json", m1)
    _dump(dest / "models" / "m2.json", m2)
    _dump(dest / "demo" / "completion.json", completion)
    spec = _openapi()
    (dest / "openapi.yaml").write_text(spec, encoding="utf-8")
    if dest.resolve() == API.resolve():
        (ROOT / "docs" / "openapi.yaml").write_text(spec, encoding="utf-8")
    return dest


def eval_m2() -> dict:
    public = PUBLIC / "human_m2_attention_v2.json"
    results = RESULTS / "models" / "human_m2_attention_v2.json"
    v2 = _load(public if public.is_file() else results)
    pooled = v2.get("pooled") or {}
    site = (v2.get("site_block") or {}) if isinstance(v2.get("site_block"), dict) else {}
    return {
        "source": str(public.relative_to(ROOT) if public.is_file() else results.relative_to(ROOT)),
        "deployed_on_figure": v2.get("deployed_on_figure"),
        "attention_v2": v2.get("attention_v2") or pooled.get("attention_v2") or (site.get("attention_v2") or {}).get("accuracy_mean"),
        "attention": v2.get("attention") or pooled.get("attention") or (site.get("attention") or {}).get("accuracy_mean"),
        "nn": v2.get("nn") or pooled.get("nn") or (site.get("nn") or {}).get("accuracy_mean"),
        "majority": v2.get("majority") or pooled.get("majority") or (site.get("majority") or {}).get("accuracy_mean"),
        "bins": v2.get("bins") or (site.get("attention_v2") or {}).get("bins"),
        "paired_vs_nn": v2.get("paired_vs_nn"),
        "note": v2.get("note"),
    }


def _m1() -> dict:
    v2 = _load(PUBLIC / "human_m1_hg002_v2.json")
    matched = _load(PUBLIC / "human_m1_matched.json")
    features = _load(RESULTS / "models" / "human_m1_features.json")
    minus = features["ablation"]["sets"]["minus_freq"]["full"]["pooled"]
    full = features["full"]["pooled"]
    return {
        "generated_from": [
            "web/public/human_m1_hg002_v2.json",
            "web/public/human_m1_matched.json",
            "results/models/human_m1_features.json",
        ],
        "hg002_v2": {
            "n": v2["n"],
            "n_pos": v2["n_pos"],
            "n_neg": v2["n_neg"],
            "deployed": v2["deployed"],
            "deployed_indel": v2["deployed_indel"],
            "deployed_snv": v2["deployed_snv"],
            "ad": v2["ad"],
            "indel_gbdt": v2["indel_gbdt"],
            "snv_gbdt": v2["snv_gbdt"],
            "best_baseline": v2["best_baseline"],
            "best_baseline_auroc": v2["best_baseline_auroc"],
            "delta": v2["delta"],
            "lo": v2["lo"],
            "hi": v2["hi"],
            "note": v2["note"],
        },
        "cohort_frequency": {
            "with_freq_gbdt": full["gbdt"]["auroc"],
            "with_freq_type_snp": full["type_snp"]["auroc"],
            "minus_freq_gbdt": minus["gbdt"]["auroc"],
            "minus_freq_type_snp": minus["type_snp"]["auroc"],
            "matched_cut": matched["cut"],
            "matched_gbdt": matched["gbdt"],
            "matched_type_snp": matched["type_snp"],
            "note": features["ablation"]["rule"],
        },
        "limitations": [
            "HG002 GIAB is self-recall on a possible graph-training member, not population coverage.",
            "Removing {wave_af, n_alleles, missing_rate} drops graph-side GBDT below type_snp.",
            "SNV-only paired interval includes 0; SNV model is not deployed.",
        ],
    }


def _m2() -> dict:
    v2 = _load(PUBLIC / "human_m2_attention_v2.json")
    audit = _load(PUBLIC / "human_m2_audit.json")
    return {
        "generated_from": [
            "web/public/human_m2_attention_v2.json",
            "web/public/human_m2_audit.json",
        ],
        "deployed_on_figure": v2["deployed_on_figure"],
        "tau": v2["tau"],
        "beta": v2["beta"],
        "k": v2["k"],
        "m": v2["m"],
        "pooled": {
            "attention_v2": v2["attention_v2"],
            "attention": v2["attention"],
            "nn": v2["nn"],
            "majority": v2["majority"],
        },
        "bins": v2["bins"],
        "masks": v2["masks"],
        "paired_vs_attention": v2["paired_vs_attention"],
        "paired_vs_nn": v2["paired_vs_nn"],
        "audit": {
            "n_flagged_pairs": audit["n_flagged_pairs"],
            "constrained_attention": audit["constrained_attention"],
            "constrained_nn": audit["constrained_nn"],
            "rare_attention": audit["rare_attention"],
            "rare_nn": audit["rare_nn"],
        },
        "note": v2["note"],
    }


def _completion() -> dict:
    preview = _load(PUBLIC / "regions" / "c4.m2.json")
    v2 = _load(PUBLIC / "human_m2_attention_v2.json")
    haps: list[str] = preview["haplotypes"]
    index = {name: i for i, name in enumerate(haps)}
    chosen = [name for name in PREFERRED_HAPS if name in index]
    if len(chosen) < 8:
        for name in haps:
            if name not in chosen:
                chosen.append(name)
            if len(chosen) >= 12:
                break
    rows = []
    for name in chosen:
        i = index[name]
        observed = preview["bubble_observed"][i]
        predicted = preview["bubble_predicted"][i]
        masked = preview["masked_bubble"][i]
        n_masked = masked.count("1")
        n_match = sum(
            1
            for o, p, m in zip(observed, predicted, masked, strict=True)
            if m == "1" and o == p
        )
        rows.append(
            {
                "id": name,
                "observed": observed,
                "predicted": predicted,
                "masked": masked,
                "masked_n": n_masked,
                "masked_match": n_match,
            }
        )
    return {
        "generated_from": [
            "web/public/regions/c4.m2.json",
            "web/public/human_m2_attention_v2.json",
        ],
        "region_id": preview["region_id"],
        "preview_method": preview["method"],
        "note": preview["note"],
        "bubble_ids": preview["bubble_ids"],
        "individuals": rows,
        "pooled": {
            "attention_v2": v2["attention_v2"],
            "attention": v2["attention"],
            "nn": v2["nn"],
            "majority": v2["majority"],
        },
        "bins": v2["bins"],
        "masks": v2["masks"],
    }


def _openapi() -> str:
    return """openapi: 3.0.3
info:
  title: PanLoom read-only API
  version: 1.10.0
  description: >
    One contract for GitHub Pages, Vite, and `panloom serve`. Static JSON
    copied from results/ and web/public. No upload, no training, no live
    graph construction. Numbers are not typed by hand. Each region has sv
    and gbz blocks. Top-level node_count is GBZ when a walks slice exists,
    else SV/GAF. Walks are inline, deferred, dropped_over_size, or none.
    Paths without .json under /api/regions/{id} are legacy aliases of results/.
servers:
  - url: https://xyx-v.github.io/panloom
    description: GitHub Pages
  - url: http://127.0.0.1:5191
    description: Vite dev
  - url: http://127.0.0.1:5192
    description: Vite preview
  - url: http://127.0.0.1:8088
    description: panloom serve
paths:
  /api/health:
    get:
      summary: Process is up (panloom serve only)
      responses:
        "200":
          description: ok
  /api/regions.json:
    get:
      summary: Public window SV and GBZ counts
      responses:
        "200":
          description: Region list with sv and gbz objects
          content:
            application/json:
              schema:
                type: object
                properties:
                  regions:
                    type: array
                    items:
                      type: object
                      properties:
                        id:
                          type: string
                        node_count:
                          type: integer
                          description: GBZ node_count when walks exist, else SV/GAF
                        sv:
                          type: object
                          properties:
                            node_count: { type: integer }
                            edge_count: { type: integer }
                            path_count: { type: integer }
                        gbz:
                          type: object
                          properties:
                            node_count: { type: integer }
                            path_count: { type: integer }
                            named_sample_paths: { type: integer }
                            walks:
                              type: string
                              enum: [inline, deferred, occupancy_only, dropped_over_size, none]
  /api/failures.json:
    get:
      summary: Non-match reconcile records and E. coli failure examples
      responses:
        "200":
          description: Copied from reconcile JSON and results/models examples
  /api/models/m1.json:
    get:
      summary: HG002 M1 scores, indel/SNV split, frequency ablation
      responses:
        "200":
          description: M1 numbers
  /api/models/m2.json:
    get:
      summary: Human M2 attention_v2 pooled, bins, masks, audit
      responses:
        "200":
          description: M2 numbers
  /api/demo/completion.json:
    get:
      summary: C4 held-out bubble preview for a few haplotypes plus pooled scores
      responses:
        "200":
          description: Demo completion table
  /api/openapi.yaml:
    get:
      summary: This document
      responses:
        "200":
          description: OpenAPI YAML
  /api/regions:
    get:
      summary: Legacy directory list from results/ (id and kind)
      responses:
        "200":
          description: id and kind
  /api/regions/{id}:
    get:
      summary: Legacy region manifest from results/
      parameters:
        - in: path
          name: id
          required: true
          schema:
            type: string
      responses:
        "200":
          description: JSON from results
        "404":
          description: missing file
  /api/regions/{id}/reconcile:
    get:
      summary: Legacy reconcile.json from results/
      parameters:
        - in: path
          name: id
          required: true
          schema:
            type: string
      responses:
        "200":
          description: reconcile.json
  /api/feasibility:
    get:
      summary: Training gates from results/ml_feasibility.json
      responses:
        "200":
          description: ml_feasibility.json
  /api/reproduce:
    get:
      summary: Three literature comparisons
      responses:
        "200":
          description: reproduce.json
"""
