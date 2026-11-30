"""Train M1 and M2 on E. coli. Human windows stay closed.

M1 labels are uncovered vs match --call events. writing_diff is not a
training label. Split is 100 kb K-12 blocks. M2 is gene presence/absence
with random and contiguous masks.
"""

from __future__ import annotations

import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.calibration import calibration_curve
from sklearn.metrics import average_precision_score, balanced_accuracy_score, brier_score_loss, roc_auc_score
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from call_bed import events_from_call_bed
from cs_alleles import alleles_from_paf, coverage_from_paf
from ecoli_download import fasta_name, parse_assemblies
from ecoli_graph import FASTA, WORK
from ecoli_linear import K12, REFERENCE
from ecoli_reconcile import CHROM, TARGET, fasta_chrom, keep_on_reference, load_backbone, load_fasta, unique_alleles
from event_reconcile import label_m1_events
from reconcile import Allele
from repeats import event_repeat, load_k12_repeats

ROOT = Path(__file__).resolve().parents[1]
SEED = 0
THRESHOLD = 0.5
MASKS = (0.05, 0.20, 0.50)
BOOTSTRAP = 200
BLOCK_BP = 100000
N_FOLDS = 5
M2_REPEATS = 30
TRAIN_LABELS = ("match", "uncovered")
SIZE_DROP = (0, 1, 2, 3, 13, 14)
OCC_DROP = (6, 7, 8, 9)
TYPE_ONLY = (10, 11, 12)
TYPE_COUNT = (4, 5, 10, 11, 12)
DENSITY_ONLY = (15,)
IAI39 = "IAI39"
FAILURE_N = 30
FEATURE_NAMES = (
    "ref_len",
    "alt_len",
    "indel",
    "span",
    "n_alt",
    "n_ref",
    "occ_mean",
    "occ_min",
    "occ_max",
    "hop1_mean",
    "is_ins",
    "is_del",
    "is_sub",
    "log_span",
    "log_size",
    "density",
)
NO_SPAN = tuple(i for i in range(len(FEATURE_NAMES)) if i not in (3, 13))


def main() -> None:
    rng = np.random.default_rng(SEED)
    print("building M1 events", flush=True)
    samples = build_m1_samples()
    print(f"M1 events {len(samples)}", flush=True)
    m1 = train_m1(samples, rng)
    print("M1 done", flush=True)
    m2 = train_m2(rng)
    print("M2 done", flush=True)
    write_outputs(samples, m1, m2)
    print(
        json.dumps(
            {
                "m1_events": len(samples),
                "m1_labels": dict(Counter(sample["category"] for sample in samples)),
                "m1": {name: fold["metrics"] for name, fold in m1["models"].items()},
                "m2_20pct": m2["by_mask"].get("random:0.2") or m2["by_mask"].get("random:0.20"),
                "m1_ablation": m1.get("ablation_auroc"),
                "m1_audit": m1.get("audit"),
                "m1_covered": m1.get("covered"),
                "m1_no_iai39": m1.get("no_iai39"),
                "m2_gene_block": m2.get("gene_block"),
                "m2_paired_20": (m2.get("paired") or {}).get("random:0.2"),
            },
            indent=2,
            default=str,
        )
    )


def build_m1_samples() -> list[dict]:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    reference = load_fasta(WORK / REFERENCE)[TARGET]
    nodes, backbone = load_backbone(WORK / "ecoli.gfa")
    graph_doc = json.loads((ROOT / "results" / "ecoli" / "graph.json").read_text(encoding="utf-8"))
    occupancy = {node["id"]: node.get("occupancy") or 0 for node in graph_doc["nodes"]}
    repeats = load_k12_repeats()
    neighbors: dict[str, set[str]] = defaultdict(set)
    for edge in graph_doc["edges"]:
        neighbors[edge["from"]].add(edge["to"])
        neighbors[edge["to"]].add(edge["from"])
    samples: list[dict] = []
    for item in assemblies:
        accession = item["accession"]
        if accession == K12:
            continue
        name = FASTA.get(accession) or fasta_name(item)
        chrom = CHROM.get(accession) or fasta_chrom(WORK / name)
        events = events_from_call_bed(WORK / f"{name}.call.bed", reference, nodes, backbone)
        paf = WORK / f"{name}.k12.paf"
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
        strain_pos = [event["pos"] for event in events]
        for event in events:
            category = labels.get((event["pos"], event["ref"], event["alt"]))
            if category is None:
                continue
            occ = [occupancy.get(node_id, 0) for node_id in event["alt_ids"]] or [0]
            hop = [occupancy.get(nbr, 0) for node_id in event["alt_ids"] for nbr in neighbors.get(node_id, ())] or occ
            span = max(event["end0"] - event["start0"], 0)
            ref_len = len(event["ref"])
            alt_len = len(event["alt"])
            density = sum(1 for pos in strain_pos if pos != event["pos"] and abs(pos - event["pos"]) <= 5000)
            hit = event_repeat(event["start0"], event["end0"], repeats)
            samples.append(
                {
                    "strain": item["strain"],
                    "accession": accession,
                    "pos": event["pos"],
                    "ref": event["ref"],
                    "alt": event["alt"],
                    "alt_ids": event["alt_ids"],
                    "category": category,
                    "block": event["pos"] // BLOCK_BP,
                    "kind": "ins" if ref_len == 0 else "del" if alt_len == 0 else "sub" if ref_len == alt_len else "complex",
                    "in_repeat": hit is not None,
                    "repeat_name": None if hit is None else hit["name"],
                    "repeat_type": None if hit is None else hit["type"],
                    "y": 0 if category == "match" else 1 if category == "uncovered" else None,
                    "y_covered": 0 if category in ("match", "writing_diff") else 1 if category == "uncovered" else None,
                    "x": np.array(
                        [
                            ref_len,
                            alt_len,
                            abs(ref_len - alt_len),
                            span,
                            len(event["alt_ids"]),
                            len(event["ref_ids"]),
                            float(np.mean(occ)),
                            float(np.min(occ)),
                            float(np.max(occ)),
                            float(np.mean(hop)),
                            1.0 if ref_len == 0 and alt_len > 0 else 0.0,
                            1.0 if alt_len == 0 and ref_len > 0 else 0.0,
                            1.0 if ref_len == alt_len and ref_len > 0 else 0.0,
                            math.log1p(span),
                            math.log1p(ref_len + alt_len),
                            float(density),
                        ],
                        dtype=np.float32,
                    ),
                    "event": by_key[(event["pos"], event["ref"], event["alt"])],
                }
            )
    return samples


def train_m1(samples: list[dict], rng: np.random.Generator) -> dict:
    trainable = [sample for sample in samples if sample["y"] is not None]
    strains = sorted({sample["strain"] for sample in samples})
    x = np.stack([sample["x"] for sample in trainable])
    y = np.array([sample["y"] for sample in trainable], dtype=np.int32)
    blocks = np.array([sample["block"] for sample in trainable])
    folds = _consecutive_folds(blocks)
    kinds = np.array([sample["kind"] for sample in trainable])
    strains_arr = np.array([sample["strain"] for sample in trainable])
    print(f"M1 train {len(trainable)} pos {int(y.sum())} neg {int((1 - y).sum())}", flush=True)
    print("M1 B0", flush=True)
    models = {
        "b0": oof_rule(x, y, folds),
        "logreg": oof_sklearn(x, y, folds, _scaled_logreg),
        "gbdt": oof_sklearn(
            x,
            y,
            folds,
            lambda: GradientBoostingClassifier(random_state=SEED, max_depth=3, n_estimators=80, learning_rate=0.08),
        ),
        "xgb": oof_sklearn(
            x,
            y,
            folds,
            lambda: XGBClassifier(
                n_estimators=80,
                max_depth=3,
                learning_rate=0.08,
                subsample=0.9,
                colsample_bytree=0.9,
                objective="binary:logistic",
                eval_metric="logloss",
                n_jobs=1,
                random_state=SEED,
            ),
        ),
        "mlp": oof_sklearn(
            x,
            y,
            folds,
            lambda: MLPClassifier(hidden_layer_sizes=(32, 16), max_iter=120, random_state=SEED),
        ),
    }
    keep_size = [i for i in range(x.shape[1]) if i not in SIZE_DROP]
    models["gbdt_no_size"] = oof_sklearn(
        x[:, keep_size],
        y,
        folds,
        lambda: GradientBoostingClassifier(random_state=SEED, max_depth=3, n_estimators=80, learning_rate=0.08),
    )
    keep_occ = [i for i in range(x.shape[1]) if i not in OCC_DROP]
    print("M1 GBDT no occupancy", flush=True)
    models["gbdt_no_occ"] = oof_sklearn(
        x[:, keep_occ],
        y,
        folds,
        lambda: GradientBoostingClassifier(random_state=SEED, max_depth=3, n_estimators=80, learning_rate=0.08),
    )
    print("M1 GCN", flush=True)
    gnn, search_log = oof_gcn(trainable, y, folds, use_occupancy=True)
    if gnn is not None:
        models["gnn"] = gnn
    print("M1 GCN no occupancy", flush=True)
    gnn_no, search_no = oof_gcn(trainable, y, folds, use_occupancy=False)
    if gnn_no is not None:
        models["gnn_no_occ"] = gnn_no
    search_log = list(search_log) + list(search_no)
    strain_folds = np.array([{name: i for i, name in enumerate(strains)}[name] for name in strains_arr])
    strain_gbdt = oof_sklearn(
        x,
        y,
        strain_folds,
        lambda: GradientBoostingClassifier(random_state=SEED, max_depth=3, n_estimators=80, learning_rate=0.08),
    )
    for name, payload in models.items():
        payload["metrics"] = score_binary(y, payload["p"], rng, blocks=blocks)
        payload["metrics"]["per_kind"] = {
            kind: score_binary(y[kinds == kind], payload["p"][kinds == kind], rng, blocks=blocks[kinds == kind])
            for kind in sorted(set(kinds.tolist()))
            if len(set(y[kinds == kind].tolist())) > 1
        }
        payload["metrics"]["per_size"] = _size_strata(x, y, payload["p"], rng, blocks)
        payload["metrics"]["per_repeat"] = _repeat_strata(
            y, payload["p"], np.array([bool(sample.get("in_repeat")) for sample in trainable]), rng, blocks
        )
    strain_gbdt["metrics"] = score_binary(y, strain_gbdt["p"], rng, blocks=blocks)
    print("M1 feature audit", flush=True)
    audit = _feature_audit(x, y, folds, rng, blocks)
    print("M1 covered vs uncovered", flush=True)
    covered = _covered_protocol(samples, rng)
    print("M1 without IAI39", flush=True)
    no_iai39 = _without_iai39(x, y, folds, blocks, strains_arr, rng)
    deployed = "gbdt"
    node_scores: dict[str, float] = {}
    for sample, prob in zip(trainable, models[deployed]["p"]):
        for node_id in sample["alt_ids"]:
            node_scores[node_id] = max(node_scores.get(node_id, 0.0), float(prob))
    drop = {
        "full": models["gbdt"]["metrics"].get("auroc"),
        "no_size": models["gbdt_no_size"]["metrics"].get("auroc"),
        "no_occ": models["gbdt_no_occ"]["metrics"].get("auroc"),
        "gnn": models["gnn"]["metrics"].get("auroc") if "gnn" in models else None,
        "gnn_no_occ": models["gnn_no_occ"]["metrics"].get("auroc") if "gnn_no_occ" in models else None,
    }
    return {
        "strains": strains,
        "models": models,
        "strain_gbdt": strain_gbdt["metrics"],
        "search_log": search_log,
        "deployed": deployed,
        "y": y,
        "p": models[deployed]["p"],
        "node_scores": node_scores,
        "failures": _m1_failures(trainable, y, models[deployed]["p"]),
        "n": int(len(y)),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "n_all": int(len(samples)),
        "categories": dict(Counter(sample["category"] for sample in samples)),
        "feature_names": list(FEATURE_NAMES),
        "importance": gbdt_importance(models["gbdt"].get("importances")),
        "ablation_auroc": drop,
        "audit": audit,
        "covered": covered,
        "no_iai39": no_iai39,
        "repeat": (models[deployed]["metrics"].get("per_repeat") if deployed in models else None),
        "split": "leave-100kb-block-out, five consecutive folds",
        "role": "diagnostic explore-only; not a passing training result",
    }


def _consecutive_folds(blocks: np.ndarray) -> np.ndarray:
    unique = np.array(sorted(set(blocks.tolist())))
    if len(unique) == 0:
        return np.zeros(len(blocks), dtype=np.int32)
    chunks = np.array_split(unique, min(N_FOLDS, len(unique)))
    fold_of = {int(block): fold for fold, chunk in enumerate(chunks) for block in chunk}
    return np.array([fold_of[int(block)] for block in blocks], dtype=np.int32)


def _repeat_strata(y, p, in_repeat, rng, blocks):
    flags = np.asarray(in_repeat, dtype=bool)
    out = {}
    for name, mask in (("in_repeat", flags), ("not_repeat", ~flags)):
        if int(mask.sum()) == 0 or len(set(y[mask].tolist())) < 2:
            out[name] = {
                "auroc": None,
                "n": int(mask.sum()),
                "n_pos": int(y[mask].sum()) if mask.any() else 0,
                "n_neg": int((1 - y[mask]).sum()) if mask.any() else 0,
            }
            continue
        out[name] = score_binary(y[mask], p[mask], rng, blocks=blocks[mask])
    return out


def _size_strata(x, y, p, rng, blocks):
    span = x[:, 3]
    edges = [(-0.5, 10), (10, 100), (100, 1000), (1000, 10**9)]
    out = {}
    for lo, hi in edges:
        mask = np.logical_and(span >= lo, span < hi)
        if len(set(y[mask].tolist())) < 2:
            continue
        out[f"{int(lo + 0.5)}-{int(hi) if hi < 10**8 else 'up'}"] = score_binary(y[mask], p[mask], rng, blocks=blocks[mask])
    return out


def _scaled_logreg():
    return Pipeline(
        [
            ("scale", StandardScaler()),
            ("model", LogisticRegression(max_iter=200, class_weight="balanced", random_state=SEED)),
        ]
    )


def oof_rule(x: np.ndarray, y: np.ndarray, groups: np.ndarray) -> dict:
    size = np.maximum(x[:, 0], x[:, 1])
    pred = np.zeros(len(y), dtype=np.float64)
    for fold in sorted(set(groups.tolist())):
        train = groups != fold
        test = groups == fold
        threshold = _best_size_threshold(size[train], y[train])
        pred[test] = (size[test] >= threshold).astype(np.float64)
    return {"p": pred, "threshold_rule": True}


def _best_size_threshold(size: np.ndarray, y: np.ndarray) -> float:
    if len(size) == 0 or len(set(y.tolist())) < 2:
        return float(np.median(size) if len(size) else 50)
    best_t = float(np.median(size))
    best_f1 = -1.0
    for threshold in np.unique(np.quantile(size, np.linspace(0.1, 0.9, 17))):
        hat = size >= threshold
        tp = np.logical_and(hat, y == 1).sum()
        fp = np.logical_and(hat, y == 0).sum()
        fn = np.logical_and(~hat, y == 1).sum()
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        if f1 > best_f1:
            best_f1 = f1
            best_t = float(threshold)
    return best_t


def _gbdt():
    return GradientBoostingClassifier(random_state=SEED, max_depth=3, n_estimators=80, learning_rate=0.08)


def _oof_gbdt(x, y, folds, rng, blocks) -> dict:
    payload = oof_sklearn(x, y, folds, _gbdt)
    payload["metrics"] = score_binary(y, payload["p"], rng, blocks=blocks)
    return payload


def _feature_audit(x, y, folds, rng, blocks) -> dict:
    groups = {
        "type_only": TYPE_ONLY,
        "type_count": TYPE_COUNT,
        "density_only": DENSITY_ONLY,
        "size_only": SIZE_DROP,
        "no_span": NO_SPAN,
    }
    out = {}
    for name, cols in groups.items():
        payload = _oof_gbdt(x[:, list(cols)], y, folds, rng, blocks)
        out[name] = payload["metrics"]
    shuffled = rng.permutation(y)
    shuf_model = _oof_gbdt(x, shuffled, folds, rng, blocks)
    out["shuffled_labels"] = {
        "vs_shuffled": shuf_model["metrics"],
        "vs_true": score_binary(y, shuf_model["p"], rng, blocks=blocks),
    }
    noise = rng.standard_normal(x.shape).astype(np.float32)
    out["random_features"] = _oof_gbdt(noise, y, folds, rng, blocks)["metrics"]
    type_auc = out["type_only"].get("auroc")
    out["type_only_ge_0.95"] = bool(type_auc is not None and type_auc >= 0.95)
    return out


def _covered_protocol(samples: list[dict], rng: np.random.Generator) -> dict:
    rows = [sample for sample in samples if sample.get("y_covered") is not None]
    if not rows:
        return {"n": 0, "metrics": None}
    x = np.stack([sample["x"] for sample in rows])
    y = np.array([sample["y_covered"] for sample in rows], dtype=np.int32)
    blocks = np.array([sample["block"] for sample in rows])
    folds = _consecutive_folds(blocks)
    payload = _oof_gbdt(x, y, folds, rng, blocks)
    return {
        "n": int(len(y)),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "n_match": int(sum(1 for sample in rows if sample["category"] == "match")),
        "n_writing_diff": int(sum(1 for sample in rows if sample["category"] == "writing_diff")),
        "n_uncovered": int(y.sum()),
        "below_300": int((1 - y).sum()) < 300 or int(y.sum()) < 300,
        "metrics": payload["metrics"],
        "split": "leave-100kb-block-out; negative = match or writing_diff",
    }


def _without_iai39(x, y, folds, blocks, strains_arr, rng) -> dict:
    keep = strains_arr != IAI39
    hold = ~keep
    out = {"n_keep": int(keep.sum()), "n_iai39": int(hold.sum())}
    if keep.sum() == 0 or len(set(y[keep].tolist())) < 2:
        return out
    keep_folds = _consecutive_folds(blocks[keep])
    kept = _oof_gbdt(x[keep], y[keep], keep_folds, rng, blocks[keep])
    out["without_iai39"] = kept["metrics"]
    if hold.sum() == 0:
        return out
    model = _gbdt()
    model.fit(x[keep], y[keep])
    p_hold = model.predict_proba(x[hold])[:, 1]
    out["iai39_held"] = score_binary(y[hold], p_hold, rng, blocks=blocks[hold])
    out["iai39_labels"] = {"pos": int(y[hold].sum()), "neg": int((1 - y[hold]).sum())}
    return out


def oof_sklearn(x, y, groups, factory) -> dict:
    pred = np.zeros(len(y), dtype=np.float64)
    importances = []
    for fold in sorted(set(groups.tolist())):
        train = groups != fold
        test = groups == fold
        if len(set(y[train].tolist())) < 2:
            pred[test] = float(y[train].mean()) if train.any() else 0.5
            continue
        model = factory()
        model.fit(x[train], y[train])
        if hasattr(model, "predict_proba"):
            pred[test] = model.predict_proba(x[test])[:, 1]
        else:
            pred[test] = model.predict(x[test])
        if hasattr(model, "feature_importances_"):
            importances.append(model.feature_importances_)
    payload = {"p": pred}
    if importances:
        payload["importances"] = np.mean(importances, axis=0)
    return payload


def oof_gcn(samples: list[dict], y: np.ndarray, groups: np.ndarray, use_occupancy: bool = True) -> tuple[dict | None, list]:
    try:
        import torch
        from torch import nn
    except ImportError:
        return None, []
    graph_doc = json.loads((ROOT / "results" / "ecoli" / "graph.json").read_text(encoding="utf-8"))
    index = {node["id"]: i for i, node in enumerate(graph_doc["nodes"])}
    n = len(graph_doc["nodes"])
    occ = np.array([(node.get("occupancy") or 0) / 5.0 for node in graph_doc["nodes"]], dtype=np.float32)
    if not use_occupancy:
        occ = np.zeros_like(occ)
    feats = np.stack(
        [
            [
                math.log1p(node["length"]),
                occ[i],
                1.0 if node.get("backbone") else 0.0,
                math.log1p(node["length"]) * occ[i],
            ]
            for i, node in enumerate(graph_doc["nodes"])
        ]
    ).astype(np.float32)
    src: list[int] = []
    dst: list[int] = []
    for edge in graph_doc["edges"]:
        if edge["from"] not in index or edge["to"] not in index:
            continue
        i, j = index[edge["from"]], index[edge["to"]]
        src.extend((i, j))
        dst.extend((j, i))
    src.extend(range(n))
    dst.extend(range(n))
    max_seeds = 12
    seeds = np.zeros((len(samples), max_seeds), dtype=np.int64)
    mask = np.zeros((len(samples), max_seeds), dtype=np.float32)
    for row, sample in enumerate(samples):
        ids = [index[node_id] for node_id in sample["alt_ids"] if node_id in index][:max_seeds]
        for col, node_i in enumerate(ids):
            seeds[row, col] = node_i
            mask[row, col] = 1
        if not ids:
            mask[row, 0] = 1
    pred = np.zeros(len(y), dtype=np.float64)
    device = torch.device("cpu")
    x_t = torch.tensor(feats, device=device)
    y_t = torch.tensor(y, dtype=torch.float32, device=device)
    seed_t = torch.tensor(seeds, device=device)
    mask_t = torch.tensor(mask, device=device)
    src_t = torch.tensor(src, dtype=torch.long, device=device)
    dst_t = torch.tensor(dst, dtype=torch.long, device=device)
    occ_t = torch.tensor(occ, device=device)
    edge_w = ((occ_t[src_t] + occ_t[dst_t]) * 0.5).clamp(min=0.05)
    deg = torch.zeros(n, device=device)
    deg.index_add_(0, dst_t, edge_w)
    deg = deg.clamp(min=1).unsqueeze(1)

    class GCN(nn.Module):
        def __init__(self, hidden: int) -> None:
            super().__init__()
            self.fc1 = nn.Linear(4, hidden)
            self.fc2 = nn.Linear(hidden, hidden)
            self.out = nn.Linear(hidden, 1)

        def _hop(self, h: torch.Tensor, layer: nn.Linear) -> torch.Tensor:
            msg = layer(h)[src_t] * edge_w.unsqueeze(-1)
            out = torch.zeros(n, msg.shape[1], device=device)
            out.index_add_(0, dst_t, msg)
            return torch.relu(out / deg)

        def forward(self, batch: torch.Tensor) -> torch.Tensor:
            h = self._hop(x_t, self.fc1)
            h = self._hop(h, self.fc2)
            pooled = (h[seed_t[batch]] * mask_t[batch].unsqueeze(-1)).sum(1)
            pooled = pooled / mask_t[batch].sum(1, keepdim=True).clamp(min=1)
            return self.out(pooled).squeeze(-1)

    def fit_one(train_idx, val_idx, lr, hidden):
        torch.manual_seed(SEED)
        model = GCN(hidden)
        opt = torch.optim.Adam(model.parameters(), lr=lr)
        pos = float(y[train_idx].sum())
        neg = float(len(train_idx) - pos)
        loss_fn = nn.BCEWithLogitsLoss(pos_weight=torch.tensor(neg / max(pos, 1.0), device=device))
        train_t = torch.tensor(train_idx, device=device)
        best_state = None
        best_val = -1.0
        best_epoch = 0
        wait = 0
        for epoch in range(40):
            model.train()
            opt.zero_grad()
            loss = loss_fn(model(train_t), y_t[train_t])
            loss.backward()
            opt.step()
            if len(val_idx) == 0 or len(set(y[val_idx].tolist())) < 2:
                best_state = {key: value.detach().clone() for key, value in model.state_dict().items()}
                best_epoch = epoch
                continue
            model.eval()
            with torch.no_grad():
                scores = torch.sigmoid(model(torch.tensor(val_idx, device=device))).cpu().numpy()
            try:
                val_auc = float(roc_auc_score(y[val_idx], scores))
            except ValueError:
                val_auc = 0.5
            if val_auc > best_val:
                best_val = val_auc
                best_epoch = epoch
                best_state = {key: value.detach().clone() for key, value in model.state_dict().items()}
                wait = 0
            else:
                wait += 1
                if wait >= 6:
                    break
        if best_state is not None:
            model.load_state_dict(best_state)
        return model, best_epoch, best_val

    search_log = []
    torch.manual_seed(SEED)
    for fold in sorted(set(groups.tolist())):
        train = np.where(groups != fold)[0]
        test = np.where(groups == fold)[0]
        if len(train) == 0 or len(test) == 0:
            continue
        train_blocks = sorted(set(groups[train].tolist()))
        val_fold = train_blocks[-1] if train_blocks else fold
        inner_train = train[groups[train] != val_fold] if val_fold != fold else train
        inner_val = train[groups[train] == val_fold] if val_fold != fold else np.array([], dtype=int)
        if len(inner_train) == 0:
            inner_train = train
            inner_val = np.array([], dtype=int)
        picked = None
        for lr in (0.01, 0.003):
            model, epoch, val_auc = fit_one(inner_train, inner_val, lr, 16)
            search_log.append(
                {
                    "outer_fold": int(fold),
                    "lr": lr,
                    "hidden": 16,
                    "best_epoch": int(epoch),
                    "val_auroc": val_auc,
                    "use_occupancy": use_occupancy,
                }
            )
            if picked is None or val_auc > picked[0]:
                picked = (val_auc, lr, epoch)
        lr = picked[1] if picked else 0.01
        model, epoch, val_auc = fit_one(train, np.array([], dtype=int), lr, 16)
        search_log.append(
            {
                "outer_fold": int(fold),
                "chosen_lr": lr,
                "retrain_epochs": int(epoch),
                "val_auroc": val_auc,
                "use_occupancy": use_occupancy,
            }
        )
        model.eval()
        with torch.no_grad():
            pred[test] = torch.sigmoid(model(torch.tensor(test, device=device))).cpu().numpy()
    return {"p": pred}, search_log


def gbdt_importance(values) -> dict[str, float] | None:
    if values is None:
        return None
    return {name: float(score) for name, score in zip(FEATURE_NAMES, values)}


def train_m2(rng: np.random.Generator) -> dict:
    pangenome = json.loads((ROOT / "results" / "ecoli" / "pangenome.json").read_text(encoding="utf-8"))
    gene_nodes = json.loads((ROOT / "results" / "ecoli" / "gene_nodes.json").read_text(encoding="utf-8"))
    graph_doc = json.loads((ROOT / "results" / "ecoli" / "graph.json").read_text(encoding="utf-8"))
    so = {node["id"]: node.get("so") if node.get("so") is not None else 10**12 for node in graph_doc["nodes"]}
    extra = {gene["name"]: gene for gene in gene_nodes["genes"]}
    genes = sorted(
        pangenome["genes"],
        key=lambda gene: (
            0 if extra.get(gene["name"], {}).get("nodes") else 1,
            min((so.get(node_id, 10**12) for node_id in extra.get(gene["name"], {}).get("nodes") or [None]), default=10**12),
            gene["name"],
        ),
    )
    present = np.array([gene["present"] for gene in genes], dtype=np.int8)
    strains = [item["strain"] for item in pangenome["strains"]]
    print(f"M2 matrix {present.shape}", flush=True)
    classes = np.array([gene["class"] for gene in genes])
    counts = np.array([gene["count"] for gene in genes])
    mlp_models = [_fit_mlp_m2(present, [j for j in range(len(strains)) if j != i]) for i in range(len(strains))]
    print("M2 gene-block folds", flush=True)
    gene_block = _gene_block_m2(present, classes, counts, strains, mlp_models, rng)
    by_mask = {}
    paired = {}
    for mode in ("random", "contiguous"):
        for frac in MASKS:
            bucket: dict[str, list] = defaultdict(list)
            for strain_i in range(len(strains)):
                others = [j for j in range(len(strains)) if j != strain_i]
                for repeat in range(M2_REPEATS):
                    local = np.random.default_rng(SEED + 31 * strain_i + 7 * repeat + int(frac * 100))
                    mask = _mask(present.shape[0], frac, local, contiguous=mode == "contiguous")
                    truth = present[mask, strain_i]
                    if len(truth) == 0:
                        continue
                    preds = {
                        "majority": _majority(present, mask, strain_i, others),
                        "nn": _nearest(present, mask, strain_i, others),
                        "li_stephens": _li_stephens(present, mask, strain_i, others),
                        "mlp": _predict_mlp_m2(mlp_models[strain_i], present, mask, strain_i, others),
                    }
                    for name, hat in preds.items():
                        bucket[name].append(_m2_scores(truth, hat, classes[mask], counts[mask]))
            key = f"{mode}:{frac}"
            by_mask[key] = {name: _summarize_m2(vals) for name, vals in bucket.items() if vals}
            if "mlp" in bucket and "majority" in bucket:
                paired[key] = _paired_delta(bucket["mlp"], bucket["majority"], rng)
    demo = []
    mlp_full = np.zeros_like(present)
    for strain_i in range(len(strains)):
        others = [j for j in range(len(strains)) if j != strain_i]
        mlp_full[:, strain_i] = _predict_mlp_m2(mlp_models[strain_i], present, np.ones(present.shape[0], dtype=bool), strain_i, others)
    for gene in pangenome.get("examples") or []:
        name = gene["name"] if isinstance(gene, dict) else gene
        row = next((item for item in genes if item["name"] == name), None)
        if row is None:
            continue
        index = next(i for i, item in enumerate(genes) if item["name"] == name)
        demo.append(
            {
                "name": name,
                "observed": [int(v) for v in row["present"]],
                "predicted": [int(v) for v in mlp_full[index]],
                "model": "mlp",
            }
        )
    return {
        "n_genes": int(present.shape[0]),
        "n_strains": int(present.shape[1]),
        "strains": strains,
        "core": pangenome["core"],
        "shell": pangenome["shell"],
        "cloud": pangenome["cloud"],
        "by_mask": by_mask,
        "gene_block": gene_block,
        "paired": paired,
        "examples": demo,
        "imputed_cells": int(sum(frac * present.shape[0] * present.shape[1] * M2_REPEATS for frac in MASKS) * 2),
    }


def _majority(present, mask, strain_i, others):
    freq = present[mask][:, others].mean(axis=1)
    return (freq >= 0.5).astype(np.int8)


def _nearest(present, mask, strain_i, others):
    visible = ~mask
    query = present[visible, strain_i]
    best = others[0]
    best_d = 10**9
    for other in others:
        dist = int(np.sum(present[visible, other] != query))
        if dist < best_d:
            best_d = dist
            best = other
    return present[mask, best]


def _li_stephens(present, mask, strain_i, others, rho=0.02):
    haps = present[:, others]
    n, k = haps.shape
    if k == 0:
        return np.zeros(int(mask.sum()), dtype=np.int8)
    log_stay = math.log(1.0 - rho)
    log_switch = math.log(rho / max(k - 1, 1))
    emit = np.zeros((n, k), dtype=np.float64)
    hidden = mask
    mismatch = present[:, strain_i][:, None] != haps
    emit[np.logical_and(~hidden[:, None], mismatch)] = -4.0
    trans = np.full((k, k), log_switch)
    np.fill_diagonal(trans, log_stay)
    dp = np.full((n, k), -1e18)
    ptr = np.zeros((n, k), dtype=np.int16)
    dp[0] = emit[0]
    for i in range(1, n):
        table = dp[i - 1][:, None] + trans
        ptr[i] = table.argmax(axis=0)
        dp[i] = table.max(axis=0) + emit[i]
    path = np.zeros(n, dtype=np.int16)
    path[-1] = int(np.argmax(dp[-1]))
    for i in range(n - 2, -1, -1):
        path[i] = ptr[i + 1, path[i + 1]]
    return haps[mask, path[mask]]


def _mask(n: int, frac: float, rng: np.random.Generator, contiguous: bool) -> np.ndarray:
    n_mask = max(1, int(round(frac * n)))
    n_mask = min(n_mask, n)
    mask = np.zeros(n, dtype=bool)
    if not contiguous:
        mask[rng.choice(n, size=n_mask, replace=False)] = True
        return mask
    start = int(rng.integers(0, n - n_mask + 1))
    mask[start : start + n_mask] = True
    return mask


def _m2_scores(truth, hat, classes, counts) -> dict:
    acc = _acc(truth, hat)
    bal = float(balanced_accuracy_score(truth, hat)) if len(set(truth.tolist())) > 1 else acc
    bins = {}
    for label in ("core", "shell", "cloud"):
        pick = classes == label
        if pick.any():
            bins[label] = _acc(truth[pick], hat[pick])
    unique = counts == 1
    if unique.any():
        bins["strain_unique"] = _acc(truth[unique], hat[unique])
    non_core = classes != "core"
    if non_core.any():
        bins["non_core"] = _acc(truth[non_core], hat[non_core])
    return {"accuracy": acc, "balanced_accuracy": bal, "bins": bins}


def _gene_block_m2(present, classes, counts, strains, mlp_models, rng) -> dict:
    n = present.shape[0]
    folds = _consecutive_folds(np.arange(n))
    bucket: dict[str, list] = defaultdict(list)
    fold_rows: dict[str, list] = defaultdict(list)
    for fold in sorted(set(folds.tolist())):
        mask = folds == fold
        for strain_i in range(len(strains)):
            others = [j for j in range(len(strains)) if j != strain_i]
            truth = present[mask, strain_i]
            if len(truth) == 0:
                continue
            preds = {
                "majority": _majority(present, mask, strain_i, others),
                "nn": _nearest(present, mask, strain_i, others),
                "li_stephens": _li_stephens(present, mask, strain_i, others),
                "mlp": _predict_mlp_m2(mlp_models[strain_i], present, mask, strain_i, others),
            }
            for name, hat in preds.items():
                scores = _m2_scores(truth, hat, classes[mask], counts[mask])
                bucket[name].append(scores)
                fold_rows[name].append({"fold": int(fold), "strain": strains[strain_i], "accuracy": scores["accuracy"], "non_core": scores["bins"].get("non_core")})
    by_method = {name: _summarize_m2(vals) for name, vals in bucket.items() if vals}
    non_core = {}
    for name, rows in fold_rows.items():
        vals = [row["non_core"] for row in rows if row["non_core"] is not None]
        non_core[name] = _mean_ci(vals, rng)
    delta = None
    if "mlp" in bucket and "majority" in bucket:
        delta = _paired_delta(bucket["mlp"], bucket["majority"], rng)
    return {
        "n_folds": int(len(set(folds.tolist()))),
        "n_eval": int(sum(len(vals) for vals in bucket.values()) // max(len(bucket), 1)),
        "by_method": by_method,
        "non_core": non_core,
        "paired": delta,
        "split": "five consecutive gene-position folds, leave-block-out, leave-strain-out",
    }


def _mean_ci(values, rng: np.random.Generator) -> dict:
    values = np.asarray(values, dtype=np.float64)
    values = values[np.isfinite(values)]
    if len(values) == 0:
        return {"mean": None, "ci": None, "n": 0, "excludes_zero": None}
    mean = float(values.mean())
    boots = []
    for _ in range(BOOTSTRAP):
        idx = rng.integers(0, len(values), len(values))
        boots.append(float(values[idx].mean()))
    lo = float(np.percentile(boots, 2.5))
    hi = float(np.percentile(boots, 97.5))
    return {"mean": mean, "ci": [lo, hi], "n": int(len(values)), "excludes_zero": bool(lo > 0 or hi < 0)}


def _paired_delta(mlp_vals: list[dict], maj_vals: list[dict], rng: np.random.Generator) -> dict:
    n = min(len(mlp_vals), len(maj_vals))
    out = {}
    for key in ("accuracy", "balanced_accuracy"):
        delta = [mlp_vals[i][key] - maj_vals[i][key] for i in range(n)]
        out[key] = _mean_ci(delta, rng)
    for bin_name in ("core", "shell", "cloud", "strain_unique", "non_core"):
        delta = []
        for i in range(n):
            left = mlp_vals[i]["bins"].get(bin_name)
            right = maj_vals[i]["bins"].get(bin_name)
            if left is None or right is None:
                continue
            delta.append(left - right)
        out[bin_name] = _mean_ci(delta, rng)
    return out


def _clip(text: str, limit: int = 40) -> str:
    if len(text) <= limit:
        return text
    return text[:limit] + "…"


def _m1_failures(samples: list[dict], y: np.ndarray, p: np.ndarray) -> dict:
    hat = (p >= THRESHOLD).astype(np.int32)
    rows = []
    for i, sample in enumerate(samples):
        if hat[i] == y[i]:
            continue
        rows.append(
            {
                "strain": sample["strain"],
                "accession": sample["accession"],
                "pos": int(sample["pos"]),
                "block": int(sample["block"]),
                "kind": sample["kind"],
                "category": sample["category"],
                "y": int(y[i]),
                "p": round(float(p[i]), 4),
                "error": "fp" if int(y[i]) == 0 else "fn",
                "ref": _clip(sample["ref"]),
                "alt": _clip(sample["alt"]),
                "occ_mean": round(float(sample["x"][6]), 3),
                "span": int(sample["x"][3]),
                "in_repeat": bool(sample.get("in_repeat")),
                "repeat_name": sample.get("repeat_name"),
            }
        )
    rows.sort(key=lambda row: abs(row["p"] - 0.5), reverse=True)
    picked: list[dict] = []
    seen: set[tuple] = set()
    for row in rows:
        key = (row["strain"], row["kind"], row["error"])
        if key in seen:
            continue
        seen.add(key)
        picked.append(row)
        if len(picked) >= FAILURE_N:
            break
    have = {(row["strain"], row["pos"], row["ref"], row["alt"]) for row in picked}
    for row in rows:
        if len(picked) >= FAILURE_N:
            break
        key = (row["strain"], row["pos"], row["ref"], row["alt"])
        if key in have:
            continue
        picked.append(row)
        have.add(key)
    examples = picked[:FAILURE_N]
    for row in examples:
        row["reason"] = _attribute_m1(row)
    return {
        "generated_by": "pipeline/ecoli_ml.py",
        "threshold": THRESHOLD,
        "n_errors": len(rows),
        "n_fp": int(sum(1 for row in rows if row["error"] == "fp")),
        "n_fn": int(sum(1 for row in rows if row["error"] == "fn")),
        "by_strain": dict(Counter(row["strain"] for row in rows)),
        "by_kind": dict(Counter(row["kind"] for row in rows)),
        "by_block": {str(key): val for key, val in Counter(row["block"] for row in rows).items()},
        "examples": examples,
    }


def _attribute_m1(row: dict) -> str:
    if row["error"] == "fp" and row["kind"] in ("ins", "del", "sub"):
        if row.get("in_repeat"):
            return "type_indicator_plus_repeat: insertion/deletion on an IS/repeat looks uncovered"
        return "type_indicator: insertion/deletion/substitution flag pushes p above 0.5 while the event is match"
    if row["error"] == "fn" and row["kind"] == "ins":
        return "uncovered insertion scored below 0.5; occupancy or length did not override the type/length mix"
    if row["error"] == "fn" and row["kind"] == "del":
        if row.get("span", 0) >= 1000:
            return "uncovered long deletion scored below 0.5; span alone is not the label"
        return "uncovered deletion scored below 0.5"
    if abs(float(row["p"]) - 0.5) < 0.15:
        return "probability near 0.5"
    return "OOF label disagrees with p at threshold 0.5"


def _summarize_m2(vals: list[dict]) -> dict:
    acc = np.array([row["accuracy"] for row in vals])
    bal = np.array([row["balanced_accuracy"] for row in vals])
    summary = {
        "accuracy_mean": float(acc.mean()),
        "accuracy_std": float(acc.std()),
        "accuracy_ci": [float(np.percentile(acc, 2.5)), float(np.percentile(acc, 97.5))] if len(acc) >= 10 else None,
        "balanced_accuracy_mean": float(bal.mean()),
        "balanced_accuracy_std": float(bal.std()),
        "repeats": len(vals),
        "bins": {},
    }
    names = {key for row in vals for key in row["bins"]}
    for name in sorted(names):
        series = np.array([row["bins"][name] for row in vals if name in row["bins"]])
        summary["bins"][name] = {"mean": float(series.mean()), "std": float(series.std())}
    return summary


def _fit_mlp_m2(present, others):
    xs = []
    ys = []
    for query in others:
        donors = [j for j in others if j != query]
        if not donors:
            continue
        freq = present[:, donors].mean(axis=1)
        left = np.r_[freq[0], freq[:-1]]
        right = np.r_[freq[1:], freq[-1]]
        xs.append(np.stack([freq, left, right], axis=1))
        ys.append(present[:, query])
    if not xs or len(set(np.concatenate(ys).tolist())) < 2:
        return None
    model = MLPClassifier(hidden_layer_sizes=(8,), max_iter=40, random_state=SEED)
    model.fit(np.concatenate(xs), np.concatenate(ys))
    return model


def _predict_mlp_m2(model, present, mask, strain_i, others):
    if model is None:
        return _majority(present, mask, strain_i, others)
    freq = present[:, others].mean(axis=1)
    left = np.r_[freq[0], freq[:-1]]
    right = np.r_[freq[1:], freq[-1]]
    x = np.stack([freq, left, right], axis=1)
    return model.predict(x[mask]).astype(np.int8)


def _acc(truth, hat) -> float:
    if len(truth) == 0:
        return 0.0
    return float(np.mean(truth == hat))


def score_binary(y: np.ndarray, p: np.ndarray, rng: np.random.Generator, blocks: np.ndarray | None = None) -> dict:
    if len(y) == 0 or len(set(y.tolist())) < 2:
        return {"auroc": None, "auprc": None, "auprc_neg": None, "brier": None, "n": int(len(y)), "n_pos": int(y.sum()) if len(y) else 0}
    auroc = float(roc_auc_score(y, p))
    auprc = float(average_precision_score(y, p))
    auprc_neg = float(average_precision_score(1 - y, 1 - p))
    brier = float(brier_score_loss(y, p))
    lo, hi = _bootstrap_blocks(y, p, rng, roc_auc_score, blocks)
    calib = None
    try:
        frac_pos, mean_pred = calibration_curve(y, p, n_bins=min(8, max(2, int(y.sum()))), strategy="quantile")
        calib = [{"mean_pred": float(a), "frac_pos": float(b)} for a, b in zip(mean_pred, frac_pos)]
    except ValueError:
        calib = None
    return {
        "auroc": auroc,
        "auprc": auprc,
        "auprc_neg": auprc_neg,
        "brier": brier,
        "auroc_ci": [lo, hi],
        "n": int(len(y)),
        "n_pos": int(y.sum()),
        "n_neg": int((1 - y).sum()),
        "prevalence": float(y.mean()),
        "calibration": calib,
    }


def _bootstrap_blocks(y, p, rng, fn, blocks) -> tuple[float | None, float | None]:
    vals = []
    if blocks is None or len(blocks) != len(y):
        n = len(y)
        for _ in range(BOOTSTRAP):
            idx = rng.integers(0, n, n)
            if len(set(y[idx].tolist())) < 2:
                continue
            vals.append(float(fn(y[idx], p[idx])))
    else:
        uniq = np.array(sorted(set(blocks.tolist())))
        index_of = {int(block): np.where(blocks == block)[0] for block in uniq}
        for _ in range(BOOTSTRAP):
            chosen = rng.choice(uniq, size=len(uniq), replace=True)
            idx = np.concatenate([index_of[int(block)] for block in chosen])
            if len(set(y[idx].tolist())) < 2:
                continue
            vals.append(float(fn(y[idx], p[idx])))
    if len(vals) < 20:
        return None, None
    return float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))


def write_outputs(samples: list[dict], m1: dict, m2: dict) -> None:
    human = json.loads((ROOT / "results" / "ml_feasibility.json").read_text(encoding="utf-8"))
    below = m1["n_neg"] < 300 or m1["n_pos"] < 300
    feasibility = {
        "generated_by": "pipeline/ecoli_ml.py",
        "regions": human.get("regions"),
        "totals": human.get("totals"),
        "reconcile_counts": human.get("reconcile_counts"),
        "ecoli": {
            "m1_events_all": m1.get("n_all"),
            "m1_train": m1["n"],
            "m1_positive": m1["n_pos"],
            "m1_negative": m1["n_neg"],
            "m1_categories": m1["categories"],
            "m1_strains": m1["strains"],
            "m1_split": m1.get("split"),
            "m2_genes": m2["n_genes"],
            "m2_strains": m2["n_strains"],
            "below_human_line": below,
        },
        "gates": {
            "m1_train": bool((human.get("gates") or {}).get("m1_train")),
            "m2_train": bool((human.get("gates") or {}).get("m2_train")),
            "ecoli_m1_train": not below,
            "ecoli_m1_explore": True,
            "ecoli_m2_train": True,
            "m2_preconditions": bool((human.get("gates") or {}).get("m2_preconditions")),
        },
        "wave": human.get("wave"),
        "human_m2": human.get("human_m2"),
        "human_m1": human.get("human_m1"),
        "human_linear": human.get("human_linear"),
        "generated_by_wave": human.get("generated_by_wave"),
        "generated_by_human_m2": human.get("generated_by_human_m2"),
        "generated_by_human_m1": human.get("generated_by_human_m1"),
        "generated_by_hgsvc3_snv": human.get("generated_by_hgsvc3_snv"),
        "notes": _feasibility_notes(m1, m2, human),
    }
    metrics = {
        "scope": "ecoli",
        "seed": SEED,
        "m1": {name: payload["metrics"] for name, payload in m1["models"].items()},
        "m1_deployed": m1["deployed"],
        "m1_importance": m1["importance"],
        "m1_ablation_auroc": m1.get("ablation_auroc"),
        "m1_strain_gbdt": m1.get("strain_gbdt"),
        "m1_split": m1.get("split"),
        "m1_failures": {
            "n_errors": (m1.get("failures") or {}).get("n_errors"),
            "n_fp": (m1.get("failures") or {}).get("n_fp"),
            "n_fn": (m1.get("failures") or {}).get("n_fn"),
            "path": "results/models/m1_failures.json",
        },
        "m1_audit": m1.get("audit"),
        "m1_covered": m1.get("covered"),
        "m1_no_iai39": m1.get("no_iai39"),
        "m1_repeat": m1.get("repeat"),
        "m2": m2["by_mask"],
        "m2_paired": m2.get("paired"),
        "m2_gene_block": m2.get("gene_block"),
        "m2_examples": m2["examples"],
    }
    (ROOT / "results" / "models").mkdir(parents=True, exist_ok=True)
    _write(ROOT / "results" / "ml_feasibility.json", feasibility)
    _write(ROOT / "results" / "models" / "ecoli_metrics.json", metrics)
    if m1.get("search_log"):
        _write(ROOT / "results" / "models" / "gnn_search.json", {"generated_by": "pipeline/ecoli_ml.py", "log": m1["search_log"]})
    if m1.get("failures"):
        _write(ROOT / "results" / "models" / "m1_failures.json", m1["failures"])
        _write_failure_md(m1["failures"])
    public_m1 = {
        "generated_by": "pipeline/ecoli_ml.py",
        "model": m1["deployed"],
        "threshold": THRESHOLD,
        "role": "explore",
        "nodes": {key: round(val, 4) for key, val in m1["node_scores"].items()},
        "events": m1.get("inspect") or {},
        "blind_spot_count": int((m1["p"] >= THRESHOLD).sum()),
    }
    _write(ROOT / "results" / "ecoli" / "m1_scores.json", public_m1)
    _write(ROOT / "web" / "public" / "regions" / "ecoli.m1.json", public_m1)
    public_m2 = {
        "generated_by": "pipeline/ecoli_ml.py",
        "examples": m2["examples"],
        "by_mask": m2["by_mask"],
    }
    _write(ROOT / "results" / "ecoli" / "m2_scores.json", public_m2)
    _write(ROOT / "web" / "public" / "regions" / "ecoli.m2.json", public_m2)
    models = {
        "generated_by": "pipeline/ecoli_ml.py",
        "source": "results/ml_feasibility.json",
        "scope": "ecoli",
        "gates": feasibility["gates"],
        "scores": "results/ecoli/m1_scores.json",
        "metrics": {
            "m1": metrics["m1"],
            "m1_deployed": m1["deployed"],
            "m1_ablation_auroc": metrics["m1_ablation_auroc"],
            "m1_audit_auroc": _audit_auroc_map(metrics.get("m1_audit") or {}),
            "m1_covered": {
                "n": (metrics.get("m1_covered") or {}).get("n"),
                "n_neg": (metrics.get("m1_covered") or {}).get("n_neg"),
                "auroc": ((metrics.get("m1_covered") or {}).get("metrics") or {}).get("auroc"),
            },
            "m1_no_iai39": {
                "without": ((metrics.get("m1_no_iai39") or {}).get("without_iai39") or {}).get("auroc"),
                "held": ((metrics.get("m1_no_iai39") or {}).get("iai39_held") or {}).get("auroc"),
            },
            "m1_repeat": metrics.get("m1_repeat"),
            "m2": metrics["m2"],
            "m2_paired": metrics["m2_paired"],
            "m2_gene_block": {
                "mlp": ((metrics.get("m2_gene_block") or {}).get("by_method") or {}).get("mlp"),
                "majority": ((metrics.get("m2_gene_block") or {}).get("by_method") or {}).get("majority"),
                "non_core": (metrics.get("m2_gene_block") or {}).get("non_core"),
                "paired": (metrics.get("m2_gene_block") or {}).get("paired"),
            },
        },
        "threshold": THRESHOLD,
        "blind_spot_count": public_m1["blind_spot_count"],
        "imputed_cells": m2["imputed_cells"],
        "notes": feasibility["notes"],
    }
    existing_path = ROOT / "results" / "models.json"
    if existing_path.is_file():
        existing = json.loads(existing_path.read_text(encoding="utf-8"))
        existing_metrics = existing.get("metrics") or {}
        if existing_metrics.get("human_m2"):
            models["metrics"]["human_m2"] = existing_metrics["human_m2"]
        if existing_metrics.get("human_m1"):
            models["metrics"]["human_m1"] = existing_metrics["human_m1"]
        if existing.get("imputed_cells"):
            models["imputed_cells"] = existing["imputed_cells"]
    _write(ROOT / "results" / "models.json", models)
    _write(ROOT / "web" / "public" / "models.json", models)
    _write_cards(m1, m2, feasibility, metrics)
    _write_paper(m1, m2, feasibility, metrics)


def _audit_auroc_map(audit: dict) -> dict:
    out = {}
    for name, row in audit.items():
        if name == "type_only_ge_0.95":
            out[name] = row
        elif name == "shuffled_labels" and isinstance(row, dict):
            out["shuffled_vs_shuffled"] = (row.get("vs_shuffled") or {}).get("auroc")
            out["shuffled_vs_true"] = (row.get("vs_true") or {}).get("auroc")
        elif isinstance(row, dict) and "auroc" in row:
            out[name] = row.get("auroc")
    return out


def _fmt(value) -> str:
    if value is None:
        return "NA"
    if isinstance(value, float):
        return f"{value:.3f}"
    return str(value)


def _feasibility_notes(m1: dict, m2: dict, human: dict | None = None) -> list[str]:
    ablation = m1.get("ablation_auroc") or {}
    audit = m1.get("audit") or {}
    covered = m1.get("covered") or {}
    iai = m1.get("no_iai39") or {}
    type_auc = (audit.get("type_only") or {}).get("auroc")
    type_note = (
        f"GBDT type-only AUROC {_fmt(type_auc)}. "
        + (
            "Event type almost determines the uncovered label; M1 is a diagnostic of the label rule, not a blind-spot predictor."
            if audit.get("type_only_ge_0.95")
            else "Event type is not sufficient by itself to explain the score."
        )
    )
    covered_note = (
        f"Covered vs uncovered (negatives = match + writing_diff, n_neg={covered.get('n_neg')}): "
        f"AUROC {_fmt(((covered.get('metrics') or {}).get('auroc')))}. Still below the 300 line; M1 stays diagnostic."
    )
    iai_note = (
        f"GBDT without IAI39 AUROC {_fmt(((iai.get('without_iai39') or {}).get('auroc')))}; "
        f"IAI39 held-out AUROC {_fmt(((iai.get('iai39_held') or {}).get('auroc')))}."
    )
    block = m2.get("gene_block") or {}
    mlp_block = ((block.get("by_method") or {}).get("mlp") or {}).get("accuracy_mean")
    maj_block = ((block.get("by_method") or {}).get("majority") or {}).get("accuracy_mean")
    non_core = ((block.get("non_core") or {}).get("mlp") or {}).get("mean")
    paired = ((m2.get("paired") or {}).get("random:0.2") or {}).get("accuracy") or {}
    ci = paired.get("ci") or [None, None]
    m2_note = (
        f"M2 gene-block MLP {_fmt(mlp_block)} vs majority {_fmt(maj_block)}; non-core MLP {_fmt(non_core)}. "
        f"Random 20% paired delta {_fmt(paired.get('mean'))} (95% CI {_fmt(ci[0])}–{_fmt(ci[1])})."
    )
    kept = []
    if human:
        for item in human.get("notes") or []:
            if "wave VCF" in item or "Human imputation" in item or "Human linear callset" in item or "Human M1 site-level" in item:
                kept.append(item)
    if not kept:
        kept = ["Human M1 stays closed without an independent linear callset. Human M2 is pipeline/human_m2.py."]
    ecoli_gate = "true" if m1["n_neg"] >= 300 and m1["n_pos"] >= 300 else "false"
    return kept + [
        "E. coli M1 is diagnostic explore-only. Positive = uncovered. Match vs uncovered remains the canvas task; it is not a passing training result.",
        f"ecoli_m1_train is {ecoli_gate}: {m1['n_neg']} negatives and {m1['n_pos']} positives.",
        (
            f"GBDT AUROC full {_fmt(ablation.get('full'))} vs no occupancy {_fmt(ablation.get('no_occ'))}. "
            f"GCN {_fmt(ablation.get('gnn'))} vs no occupancy {_fmt(ablation.get('gnn_no_occ'))}."
        ),
        type_note,
        covered_note,
        iai_note,
        m2_note,
    ]


def _write_failure_md(payload: dict) -> None:
    lines = [
        "# M1 误判（大肠杆菌探索）",
        "",
        f"OOF 阈值 {payload['threshold']}。共 {payload['n_errors']} 条错误（假阳性 {payload['n_fp']}，假阴性 {payload['n_fn']}）。下列 {len(payload['examples'])} 条按 |p−0.5| 分层，覆盖株、类型和 100 kb 区块。",
        "",
        "| strain | pos | block | kind | error | y | p | occ_mean | span | reason |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for row in payload["examples"]:
        lines.append(
            f"| {row['strain']} | {row['pos']} | {row['block']} | {row['kind']} | {row['error']} | {row['y']} | {row['p']} | {row['occ_mean']} | {row['span']} | {row.get('reason', '')} |"
        )
    lines.extend(
        [
            "",
            "完整表在 `results/models/m1_failures.json`。occupancy 不是独立队列。",
            "",
        ]
    )
    (ROOT / "docs" / "m1-failures.md").write_text("\n".join(lines), encoding="utf-8")


def _write_cards(m1: dict, m2: dict, feasibility: dict, metrics: dict) -> None:
    ablation = m1.get("ablation_auroc") or {}
    audit = m1.get("audit") or {}
    covered = m1.get("covered") or {}
    iai = m1.get("no_iai39") or {}
    paired = ((m2.get("paired") or {}).get("random:0.2") or {})
    acc = paired.get("accuracy") or {}
    shell = paired.get("shell") or {}
    cloud = paired.get("cloud") or {}
    ci = acc.get("ci") or [None, None]
    block = m2.get("gene_block") or {}
    mlp_block = ((block.get("by_method") or {}).get("mlp") or {})
    maj_block = ((block.get("by_method") or {}).get("majority") or {})
    non_core = ((block.get("non_core") or {}).get("mlp") or {})
    gate = "关（探索）" if feasibility["gates"]["ecoli_m1_train"] is False else "开"
    type_line = (
        "只留插入/缺失/替换指示就能到 0.95 以上，说明分数几乎由事件类型决定，M1 是标签诊断而不是盲区预测。"
        if audit.get("type_only_ge_0.95")
        else "只留类型特征不足以单独解释分数。"
    )
    m1_body = "\n".join(
        [
            "# Model card: M1 标签诊断（大肠杆菌）",
            "",
            "任务改到大肠杆菌。人类位点级 M1/M2 关口已按 wave 打开；覆盖度仍未定义，也没有走法。大肠杆菌 M1 定位为诊断分析，不是达标训练结果。",
            "",
            "## 数据",
            "- 图侧：minigraph `--call` 事件，不拆成 SNP。",
            "- 线性侧：minimap2 `-cx asm5 --cs`，全部 cs 等位，不把 wave VCF 当线性。",
            f"- 全部事件 {m1.get('n_all')}。画布任务：训练 {m1['n']}（正类 uncovered {m1['n_pos']}，负类 match {m1['n_neg']}）。",
            f"- 对照任务：covered vs uncovered，负类 = match + writing_diff，共 {covered.get('n_neg')} 条，仍低于 300。",
            f"- `ecoli_m1_train`：{gate}。",
            "- 划分：K-12 上 100 kb 区块，五段连续留出。",
            "",
            "## 模型",
            "- B0 大小阈值；B1 逻辑回归；B2 梯度提升 / XGBoost。",
            "- 探索：sklearn MLP；2 层 GCN。",
            f"- 画布分数来自 {m1['deployed']} 的 OOF 概率，阈值 0.5。",
            "",
            "## 指标",
            f"- GBDT 全特征 {_fmt(ablation.get('full'))}，去 occupancy {_fmt(ablation.get('no_occ'))}，去长度 {_fmt(ablation.get('no_size'))}。",
            f"- 只留类型 {_fmt((audit.get('type_only') or {}).get('auroc'))}；类型+计数 {_fmt((audit.get('type_count') or {}).get('auroc'))}；只留 density {_fmt((audit.get('density_only') or {}).get('auroc'))}。",
            f"- 打乱标签 {_fmt(((audit.get('shuffled_labels') or {}).get('vs_shuffled') or {}).get('auroc'))}；随机特征 {_fmt((audit.get('random_features') or {}).get('auroc'))}。",
            f"- covered 对照 AUROC {_fmt(((covered.get('metrics') or {}).get('auroc')))}。",
            f"- 去掉 IAI39 {_fmt(((iai.get('without_iai39') or {}).get('auroc')))}；IAI39 留出 {_fmt(((iai.get('iai39_held') or {}).get('auroc')))}。",
            f"- GCN {_fmt(ablation.get('gnn'))}，去 occupancy {_fmt(ablation.get('gnn_no_occ'))}。",
            "- 误判见 `docs/m1-failures.md`。",
            "",
            "## 不适用",
            type_line,
            "不能推广到人类窗口。GCN 依赖 occupancy，不能说成从结构预测盲区。",
        ]
    )
    m2_body = "\n".join(
        [
            "# Model card: M2 基因有无补全（大肠杆菌）",
            "",
            "人类单倍型数低于判定线。按规格把 M2 改成细菌基因存在/缺失矩阵。",
            "",
            "## 数据",
            f"- {m2['n_genes']} 个基因名 × {m2['n_strains']} 株，来自 `results/ecoli/pangenome.json`。",
            "- 主划分：按基因在参考上的顺序分成五段，整段留出，再 leave-strain-out。",
            "- 随机/连续遮蔽 30 次只作对照，不单独当作独立验证。",
            "",
            "## 模型",
            "- B0 其余株众数。B1 最近一株。B2 Li–Stephens。探索：MLP。",
            "",
            "## 指标",
            f"- 基因块留出：MLP 准确率 {_fmt(mlp_block.get('accuracy_mean'))}，众数 {_fmt(maj_block.get('accuracy_mean'))}。",
            f"- 非 core：MLP {_fmt(non_core.get('mean'))}（95% 区间 {_fmt(((non_core.get('ci') or [None, None])[0]))}–{_fmt(((non_core.get('ci') or [None, None])[1]))}）。",
            f"- 随机 20% 配对差 {_fmt(acc.get('mean'))}（{_fmt(ci[0])}–{_fmt(ci[1])}）。shell {_fmt(shell.get('mean'))}，cloud {_fmt(cloud.get('mean'))}。",
            "",
            "## 不适用",
            f"{m2['n_strains']} 株仍偏少。基因块留出才是独立验证；150 次同矩阵重复会把区间收得过窄。不能当成人类单倍型补全。",
        ]
    )
    (ROOT / "docs" / "model-card-m1.md").write_text(m1_body + "\n", encoding="utf-8")
    (ROOT / "docs" / "model-card-m2.md").write_text(m2_body + "\n", encoding="utf-8")


def _write_paper(m1: dict, m2: dict, feasibility: dict, metrics: dict) -> None:
    ablation = m1.get("ablation_auroc") or {}
    audit = m1.get("audit") or {}
    covered = m1.get("covered") or {}
    iai = m1.get("no_iai39") or {}
    block = m2.get("gene_block") or {}
    mlp_block = ((block.get("by_method") or {}).get("mlp") or {})
    maj_block = ((block.get("by_method") or {}).get("majority") or {})
    nn_block = ((block.get("by_method") or {}).get("nn") or {})
    ls_block = ((block.get("by_method") or {}).get("li_stephens") or {})
    non_core = ((block.get("non_core") or {}).get("mlp") or {})
    paired = ((m2.get("paired") or {}).get("random:0.2") or {}).get("accuracy") or {}
    ci = paired.get("ci") or [None, None]
    shuf = ((audit.get("shuffled_labels") or {}).get("vs_shuffled") or {}).get("auroc")
    rand = (audit.get("random_features") or {}).get("auroc")
    type_auc = (audit.get("type_only") or {}).get("auroc")
    type_count = (audit.get("type_count") or {}).get("auroc")
    dens = (audit.get("density_only") or {}).get("auroc")
    no_span = (audit.get("no_span") or {}).get("auroc")
    size_only = (audit.get("size_only") or {}).get("auroc")
    covered_auc = ((covered.get("metrics") or {}).get("auroc"))
    gbdt = ((metrics.get("m1") or {}).get("gbdt") or {})
    gnn = ablation.get("gnn")
    gnn_no = ablation.get("gnn_no_occ")
    body = "\n".join(
        [
            "# PanLoom：把 Minigraph-Cactus 图读成一张可核对的图页",
            "",
            f"福州大学生物信息学课程报告草稿。数字只引用 `results/`。人类窗口没有单倍型走法。位点级 M1（wave 对照 HGSVC3 SNV/indel）和 M2（wave VCF 补全）关口已开；覆盖度仍未定义。机器学习探索在大肠杆菌 {m2['n_strains']} 株装配上，M1 负类不足，`ecoli_m1_train` 关闭。",
            "",
            "## 摘要",
            "",
            f"PanLoom 把 HPRC 人类 SV rGFA 的五个公开窗口切出来，画在一页上：参考骨架、气泡、刻度和 wave 等位矩阵。这张 SV rGFA 没有 P/W 行，路径数是 0，不能编走法。人类位点级对账用同一张图的 wave 对照 HGSVC3。大肠杆菌 {m2['n_strains']} 株用 minigraph 构图，用 minimap2 对照 K-12 做独立线性对账。大肠杆菌 M1 预测 `--call` 事件是否被线性比对盖住；M2 补全基因名有无矩阵。M1 负类低于 300，关口 `ecoli_m1_train` 关闭。特征泄漏审计、covered 对照、去掉 IAI39、以及 M2 按基因位置整段留出，用来判断这些分数能不能写成模型贡献。",
            "",
            "## 1 引言",
            "",
            "泛基因组图把多条基因组收成节点和边，但课堂里常见的界面是工作台：工具栏、图层、检查器。PanLoom 把产品做成图页，让一张图同时承担坐标、气泡和路径。人类窗口来自 HPRC Minigraph-Cactus SV rGFA 的流式切开，布局是参考锚定的 SO，不是 odgi。因为没有走法，路径数是 0。位点矩阵来自同源 wave VCF。对账状态是 wave 对照 HGSVC3。覆盖度关口未定义；位点级 M1/M2 关口已开。",
            "",
            f"课程要求五步：公开数据、复现至少三项分析、基线加深度学习、产品化、留出评估。人类主线没有走法，位点级任务改走 wave。大肠杆菌 {m2['n_strains']} 株登录号冻在 `config/ecoli.yaml`，只用装配，不用 reads。图由这些株建成，走法是把同样的装配比回去，occupancy 不是独立队列。本文第四、五节只讨论这套探索结果能说什么、不能说什么。",
            "",
            "## 2 数据与方法",
            "",
            "人类窗口从 `hprc-v2.1-mc-grch38.sv.gfa.gz` 按公开坐标切开，坐标 1-based 闭区间。大肠杆菌用 minigraph 0.21 构图，GAF 过滤 `tp:A:P` 且 MAPQ≥30。线性等位来自 minimap2 `-cx asm5 --cs`，解析 `cs:Z:`，K-12 为参考，Sakai 质粒丢掉。wave VCF 不作为独立线性集。`--call` 是气泡尺度，minimap2 拆出的单碱基替换记为 linear_snv，不进公开对账。插入、缺失和多碱基替换才和 `--call` 对账。K-12 不当查询。公开窗口坐标来自配置，不在界面上编造。",
            "",
            "M1 图侧是未拆开的 `--call` 事件。标签：match、allele_mismatch、writing_diff（线性盖住但对不上）、uncovered（主比对没有盖住）。画布任务只用 match 对 uncovered。划分是 K-12 上 100 kb 连续五折。对照一：负类改成 match+writing_diff。对照二：去掉 IAI39 再训，并把 IAI39 整株留出。特征审计：只留类型、类型加计数、只留 density、去掉 span、打乱标签、随机特征。模型是大小阈值、逻辑回归、GBDT、XGBoost、MLP 和两层 GCN。GCN 超参只在训练折内搜。",
            "",
            f"M2 是基因名有无矩阵。主评估按基因在参考上的顺序分成五段，整段留出，再对每一株做 leave-strain-out，每个基因只评一次。随机和连续遮蔽各 30 次只作对照。单独报非 core 准确率。MLP 用其余株的频率窗口，不把 core/shell/cloud 标签当特征。基因名来自 RefSeq GFF 的 Name，不是序列聚类，也不能当成直系同源。{m2['n_strains']} 株都有的记为核心，只有一株有的记为云，其余为壳。这些标签由同一矩阵算出来，所以训练时不得当作输入特征，只允许在评估时分箱。",
            "",
            "## 3 产品",
            "",
            "界面是图页，不是工作台。顶栏选区段和着色，刻度贴在图上沿。四个层级改同一张图。人类窗口写明没有走法。大肠杆菌页显示节点级核心/壳/云、基因名有无、minimap2 对账条数。盲区着色用 GBDT 的 OOF 概率，斜线是预测。补全着色下菌株按钮斜线是 MLP 预测，实心是观测。人类关口在模型栏保持关闭。用法见 `docs/usage.md`。空图、加载和错误三种状态仍按 M0。第一次打开有引导。动效可以关掉。页面上出现的计数都要能追溯到 `results/`，配置项要标明是配置。不得把人类窗口的空矩阵填上编造的单倍型，也不得把大肠杆菌 occupancy 画成独立流行病学队列。",
            "",
            "## 4 结果",
            "",
            "### 4.1 M1 画布任务仍低于判定线",
            "",
            f"全部 `--call` 事件 {m1.get('n_all')} 条。画布训练 {m1['n']} 条，正类 uncovered {m1['n_pos']}，负类 match {m1['n_neg']}。负类低于 300，`ecoli_m1_train` 关闭。GBDT AUROC {_fmt(gbdt.get('auroc'))}，负类 AUPRC {_fmt(gbdt.get('auprc_neg'))}。B0 只在训练折上选一个大小阈值，AUROC 接近随机，说明单阈值吃不下插入和缺失两种写法。GBDT 用长度列可以到 0.97，并不是因为长度有独立生物学含义，而是长度列能把空 REF 和空 ALT 分开。去长度后 AUROC {_fmt(ablation.get('no_size'))} 仍然高，因为类型指示还在。去 occupancy 后 {_fmt(ablation.get('no_occ'))}，树模型不靠构图占用。GCN {_fmt(gnn)}，去掉 occupancy 后 {_fmt(gnn_no)}，图网络在读占用。校准曲线在低分段偏低、高分段贴 1，排序可用，概率不能当风险。",
            "",
            "### 4.2 特征泄漏审计",
            "",
            f"只留插入/缺失/替换三个指示，GBDT AUROC {_fmt(type_auc)}，已经超过 0.95。类型加节点计数 {_fmt(type_count)}，与全模型几乎一样。只留长度相关列 {_fmt(size_only)}，同样很高，因为空 REF 就是插入、空 ALT 就是缺失，长度列和类型列在编码上是一件事。只留 5 kb 内事件密度 {_fmt(dens)}，接近随机。去掉 span 后 {_fmt(no_span)}，说明跨度本身不是分数来源。打乱标签后 {_fmt(shuf)}，随机特征 {_fmt(rand)}，说明流水线不会凭空造出高 AUROC。结论应写成：M1 几乎由事件类型决定，分类器在复述“没被 PAF 盖住的 `--call` 事件常常是插入或缺失”，不是从图里发现独立盲区。",
            "",
            "### 4.3 covered 对照与 IAI39",
            "",
            f"把 writing_diff 并进负类后，负类 {covered.get('n_neg')} 条（match {covered.get('n_match')}，writing_diff {covered.get('n_writing_diff')}），正类 {covered.get('n_pos')}，AUROC {_fmt(covered_auc)}。有线性证据的一侧仍只有 185 条，低于 300，不能打开训练关口。AUROC 从画布任务的 {_fmt(gbdt.get('auroc'))} 降到 {_fmt(covered_auc)}，说明原来的高分有一部分来自“负类只留 match、正类几乎全是 indel”这一不平衡，而不是来自更强的预测能力。去掉 IAI39 后 AUROC {_fmt(((iai.get('without_iai39') or {}).get('auroc')))}。把 IAI39 整株留出，AUROC {_fmt(((iai.get('iai39_held') or {}).get('auroc')))}，留出标签正类 {((iai.get('iai39_labels') or {}).get('pos'))}、负类 {((iai.get('iai39_labels') or {}).get('neg'))}。两套分数接近，IAI39 不是总 AUROC 的唯一来源，但误判仍偏这一株和 CFT073 的缺失事件，应在正文单列，而不是从训练集里删掉。见 `docs/m1-failures.md`。",
            "",
            "### 4.4 M2 基因块留出",
            "",
            f"矩阵 {m2['n_genes']} × {m2['n_strains']}。按基因位置五折整段留出后，MLP 准确率 {_fmt(mlp_block.get('accuracy_mean'))}，众数 {_fmt(maj_block.get('accuracy_mean'))}，最近株 {_fmt(nn_block.get('accuracy_mean'))}，Li–Stephens {_fmt(ls_block.get('accuracy_mean'))}。非 core 上 MLP {_fmt(non_core.get('mean'))}，明显低于含 core 的总体，说明总体准确率被所有株都有的基因抬高。基因块上 MLP 减众数的配对差仍然为正，但只有约四个百分点。随机 20% 遮蔽的配对差 {_fmt(paired.get('mean'))}（95% 区间 {_fmt(ci[0])} 到 {_fmt(ci[1])}）会把同一矩阵重复很多次，区间偏窄，只作对照。深度学习在 {m2['n_strains']} 株上没有拉开与众数的距离，不能把 MLP 写成深度模型成功。",
            "",
            "## 5 讨论",
            "",
            "M1 不能写成“从图结构预测线性盲区”。树模型去掉 occupancy 几乎不掉分，GCN 去掉 occupancy 明显掉分，说明两类模型读的不是同一件事：GCN 在读构图占用，GBDT 在读事件写法。特征审计把这件事说死了：三个类型指示已经到 0.95 以上，再堆 occupancy、密度或图卷积都不会改变科学结论。课堂里应把 M1 写成诊断：minigraph `--call` 与 minimap2 主比对在插入缺失上本来就不对齐，分类器只是把这种不对齐标出来。深度学习在这里没有增益，GCN 低于树模型，去掉占用后接近随机到弱于基线，不能用来满足“基线加深度”的加分想象。",
            "",
            f"covered 对照把有线性证据的位点并到一起，负类仍然不够 300，AUROC 也下降。大肠杆菌 M1 关口保持关闭是对的，不要为了达标去凑样本，也不要把 writing_diff 偷偷算进正类。IAI39 的走法 Jaccard 低于其余株，误判偏多，但去掉它之后总 AUROC 并不塌掉，IAI39 留出仍然很高。处理办法是在结果里单列这一株，而不是把它从名单里删掉。{m2['n_strains']} 株登录号冻在 `config/ecoli.yaml`。",
            "",
            f"M2 的 150 次重复不能当成独立验证。基因在矩阵里的位置固定，重复遮蔽会让同一批容易位点反复出现，置信区间被压窄。按位置整段留出以后，每个基因只出现一次，折间差异才接近真实不确定性。非 core 准确率必须单独报，因为 core 在全部 {m2['n_strains']} 株上都存在，众数和 MLP 都会得到 1，总体准确率会被抬高。即使 MLP 在基因块留出上仍高于众数，也只是大约四个百分点的小幅增益，不能外推到人类走法补全，更不能说深度模型在泛基因组上成立。",
            "",
            "产品上，这些限制已经写进模型栏：人类覆盖度仍未定义，位点级关口已开，大肠杆菌 M1 标明探索。画布上的斜线是 OOF 概率，不是临床风险。论文和页面都不得把探索分数说成验收通过。课程其余硬缺口仍是论文定稿、同学试用、公开仓库和发布标签。人类走法无法从这张 SV rGFA 发明出来，这一条应在答辩时主动说明。界面不得恢复成工作台，也不得把 occupancy 色标说成独立队列上的核心基因组。大肠杆菌对账条数只引用 `results/ecoli/reconcile.json`，人类对账条数只引用 `results/human/hgsvc3_snv.json`。",
            "",
            "## 6 结论与局限",
            "",
            f"PanLoom 交付了一张可核对的图页、大肠杆菌独立线性对账，以及人类位点级和大肠杆菌探索模型。大肠杆菌 M1 是诊断分析：负类不足，类型特征复述标签定义，GCN 依赖 occupancy。M2 在基因块留出下可以报准确率，但 {m2['n_strains']} 株仍偏少，非 core 才是有信息的分箱。人类窗口仍然没有走法，覆盖度未定义；位点级 M1/M2 关口已开。下一步应把时间放在论文格式、同学试用和公开仓库。所有测量数字以 `results/` 为准，重跑 `make train` 后模型卡和本稿第四、五节会一起更新。本稿还不是福大最终排版，章节已经按引言、方法、产品、结果、讨论、结论排好，提交前套学校模板即可，不要再改结论方向。不写临床声明。",
            "",
            "数字来源：`results/models/ecoli_metrics.json`。复现：`make train`。人类关口保持关闭。页面底部写明仅用于研究与教学，不用于临床决策。",
            "",
            "## 参考文献与可复现材料",
            "",
            "文献对照三项写在 `results/reproduce.json`，出处见 `docs/reproduce.md`。大肠杆菌登录号冻在 `config/ecoli.yaml`。模型卡见 `docs/model-card-m1.md` 与 `docs/model-card-m2.md`。误判 30 条见 `docs/m1-failures.md`。GCN 训练折内搜索见 `results/models/gnn_search.json`。本文不引用未跑通的人类窗口指标，也不引用图外的变异目录。训练命令是 `make train`，不下载新菌株，不打开人类关口。图构建与线性比对只在 Docker 里调用 minigraph 与 minimap2。",
            "",
        ]
    )
    (ROOT / "docs" / "paper.md").write_text(body + "\n", encoding="utf-8")


def _write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def wilson_interval(k: int, n: int, z: float = 1.96) -> list[float] | None:
    if n <= 0:
        return None
    p = k / n
    z2 = z * z
    den = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / den
    margin = z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n) / den
    return [max(0.0, center - margin), min(1.0, center + margin)]


def calibration_bins(y: np.ndarray, p: np.ndarray, n_bins: int = 5) -> tuple[list[dict], np.ndarray]:
    order = np.argsort(p)
    chunks = np.array_split(order, min(n_bins, max(1, len(p))))
    bins: list[dict] = []
    assign = np.full(len(p), -1, dtype=np.int32)
    for index, idx in enumerate(chunks):
        if len(idx) == 0:
            continue
        k = int(y[idx].sum())
        n = int(len(idx))
        bins.append(
            {
                "index": index,
                "n": n,
                "n_pos": k,
                "mean_p": float(p[idx].mean()),
                "rate": float(k / n),
                "ci": wilson_interval(k, n),
            }
        )
        assign[idx] = index
    return bins, assign


def inspect_events(trainable: list[dict], y: np.ndarray, p: np.ndarray, importance: dict | None) -> dict:
    bins, assign = calibration_bins(y, p)
    ranked = []
    if importance:
        ranked = sorted(importance.items(), key=lambda item: -abs(item[1]))[:3]
    events: list[dict] = []
    by_node: dict[str, int] = {}
    for i, sample in enumerate(trainable):
        bin_i = int(assign[i])
        cal = bins[bin_i] if 0 <= bin_i < len(bins) else None
        features = []
        for name, weight in ranked:
            idx = FEATURE_NAMES.index(name)
            features.append(
                {
                    "name": name,
                    "value": round(float(sample["x"][idx]), 4),
                    "importance": round(float(weight), 4),
                }
            )
        row = {
            "strain": sample["strain"],
            "pos": int(sample["pos"]),
            "kind": sample["kind"],
            "category": sample["category"],
            "y": int(y[i]),
            "p": round(float(p[i]), 4),
            "in_repeat": bool(sample.get("in_repeat")),
            "repeat_name": sample.get("repeat_name"),
            "ci": None if cal is None else cal["ci"],
            "bin_rate": None if cal is None else round(float(cal["rate"]), 4),
            "features": features,
            "explore": True,
            "alt_ids": list(sample["alt_ids"]),
        }
        events.append(row)
        for node_id in sample["alt_ids"]:
            prev = by_node.get(node_id)
            if prev is None or row["p"] > events[prev]["p"]:
                by_node[node_id] = len(events) - 1
    return {"bins": bins, "events": events, "by_node": by_node}


def split_audit(blocks: np.ndarray) -> dict:
    folds = _consecutive_folds(blocks)
    rows = []
    for fold in sorted(set(folds.tolist())):
        train = set(int(item) for item in blocks[folds != fold].tolist())
        test = set(int(item) for item in blocks[folds == fold].tolist())
        rows.append(
            {
                "fold": int(fold),
                "n_train_blocks": len(train),
                "n_test_blocks": len(test),
                "overlap": sorted(train & test),
            }
        )
    return {"disjoint": all(not row["overlap"] for row in rows), "n_folds": len(rows), "folds": rows}


def leakage_audit() -> dict:
    return {
        "feature_names": list(FEATURE_NAMES),
        "contains_label": any(name in {"y", "category", "label"} for name in FEATURE_NAMES),
        "type_features": [FEATURE_NAMES[i] for i in TYPE_ONLY],
        "occupancy_features": [FEATURE_NAMES[i] for i in OCC_DROP],
        "note": "Type indicators reconstruct the uncovered rule. Occupancy is from the same five assemblies, not an independent cohort.",
    }


def run_stage_e_ml() -> dict:
    rng = np.random.default_rng(SEED)
    print("stage E: building M1 events", flush=True)
    samples = build_m1_samples()
    trainable = [sample for sample in samples if sample["y"] is not None]
    x = np.stack([sample["x"] for sample in trainable])
    y = np.array([sample["y"] for sample in trainable], dtype=np.int32)
    blocks = np.array([sample["block"] for sample in trainable])
    folds = _consecutive_folds(blocks)
    print(f"stage E: GBDT OOF {len(trainable)}", flush=True)
    first = oof_sklearn(x, y, folds, _gbdt)
    second = oof_sklearn(x, y, folds, _gbdt)
    delta = float(np.max(np.abs(first["p"] - second["p"])))
    metrics_gbdt = score_binary(y, first["p"], rng, blocks=blocks)
    existing = json.loads((ROOT / "results" / "models" / "ecoli_metrics.json").read_text(encoding="utf-8"))
    stored_auc = ((existing.get("m1") or {}).get("gbdt") or {}).get("auroc")
    abs_delta = None if stored_auc is None else abs(float(metrics_gbdt["auroc"]) - float(stored_auc))
    precompute = {
        "stored_auroc": stored_auc,
        "recomputed_auroc": metrics_gbdt.get("auroc"),
        "abs_delta": abs_delta,
        "tol": 0.02,
        "within_tol": None if abs_delta is None else abs_delta <= 0.02,
    }
    if precompute["within_tol"] is False:
        raise SystemExit(f"GBDT AUROC moved {abs_delta}; stop and discuss")
    importance = gbdt_importance(first.get("importances"))
    in_repeat = np.array([bool(sample.get("in_repeat")) for sample in trainable])
    repeat = _repeat_strata(y, first["p"], in_repeat, rng, blocks)
    inspect = inspect_events(trainable, y, first["p"], importance)
    failures = _m1_failures(trainable, y, first["p"])
    split = split_audit(blocks)
    leak = leakage_audit()
    seed = {"max_abs_p_delta": delta, "tol": 1e-12, "within_tol": delta <= 1e-12, "seed": SEED}
    existing["m1_repeat"] = repeat
    existing["m1_split_audit"] = split
    existing["m1_leakage_audit"] = leak
    existing["m1_seed"] = seed
    existing["m1_precompute"] = precompute
    existing["m1_inspect"] = {"n_events": len(inspect["events"]), "n_nodes": len(inspect["by_node"]), "bins": inspect["bins"]}
    if "gbdt" in (existing.get("m1") or {}):
        existing["m1"]["gbdt"]["per_repeat"] = repeat
    _write(ROOT / "results" / "models" / "ecoli_metrics.json", existing)
    models = json.loads((ROOT / "results" / "models.json").read_text(encoding="utf-8"))
    models.setdefault("metrics", {})
    models["metrics"]["m1_repeat"] = {
        name: {key: row.get(key) for key in ("auroc", "n", "n_pos", "n_neg") if key in row}
        for name, row in repeat.items()
    }
    _write(ROOT / "results" / "models.json", models)
    _write(ROOT / "web" / "public" / "models.json", models)
    public_m1 = json.loads((ROOT / "results" / "ecoli" / "m1_scores.json").read_text(encoding="utf-8"))
    public_m1["role"] = "explore"
    public_m1["events"] = inspect
    _write(ROOT / "results" / "ecoli" / "m1_scores.json", public_m1)
    _write(ROOT / "web" / "public" / "regions" / "ecoli.m1.json", public_m1)
    _write(ROOT / "results" / "models" / "m1_failures.json", failures)
    _write_failure_md(failures)
    card_path = ROOT / "docs" / "model-card-m1.md"
    card = card_path.read_text(encoding="utf-8")
    card = card.replace("# Model card: M1 盲区预测（大肠杆菌）", "# Model card: M1 标签诊断（大肠杆菌）")
    if "按重复分层" not in card:
        in_row = repeat.get("in_repeat") or {}
        out_row = repeat.get("not_repeat") or {}
        card = card.rstrip() + (
            f"\n- 按重复分层：IS/repeat 重叠 AUROC {_fmt(in_row.get('auroc'))}（n={in_row.get('n')}）；"
            f"非重复 {_fmt(out_row.get('auroc'))}（n={out_row.get('n')}）。注释来自 K-12 RefSeq GFF。\n"
        )
    card_path.write_text(card if card.endswith("\n") else card + "\n", encoding="utf-8")
    print(
        json.dumps(
            {
                "n": len(trainable),
                "repeat": {name: row.get("auroc") for name, row in repeat.items()},
                "seed": seed,
                "precompute": precompute,
                "split": split["disjoint"],
            },
            indent=2,
        ),
        flush=True,
    )
    return {"repeat": repeat, "split": split, "seed": seed, "precompute": precompute, "n": len(trainable)}


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--stage-e", action="store_true")
    args = parser.parse_args()
    if args.stage_e:
        run_stage_e_ml()
    else:
        main()
