"""Pack GBZ window walks for the browser.

Nodes become integer indices. Paths are lists of those indices (a JSON
array of ints, or base64 of little-endian Uint16/Uint32 when that is
smaller). Occupancy is how many packed paths visit the node — honest
GBWT-thread occupancy, not an independent coverage. Previews are dropped
or clipped to 16 bp. If extract packed first, AMY1/KIR keep deferred path
bodies. If graph.json already says dropped_over_size, names stay and node
lists are not invented.

C4 uncompressed target: < 2.5 MB with all paths. Other windows that cannot
fit ~3 MB with walks keep nodes+edges+occupancy and defer path bodies.
"""

from __future__ import annotations

import argparse
import base64
import json
import struct
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WALKS = ROOT / "results" / "human" / "walks"
PUBLIC = ROOT / "web" / "public" / "regions"
C4_MAX_BYTES = int(2.5 * 1024 * 1024)
OTHER_MAX_BYTES = 3 * 1024 * 1024
DEFER_MAX_BYTES = 12 * 1024 * 1024
PREVIEW_BP = 16
NOTE = (
    "Occupancy is how many packed GBWT threads visit the node. "
    "thread_i stays thread_i. named_sample_paths=0; SAMPLE not mapped. "
    "Walks are not invented."
)


def compact_json(payload: object) -> str:
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=True)


def encoded_bytes(payload: object) -> int:
    return len(compact_json(payload).encode("utf-8"))


def index_width(node_count: int) -> int:
    return 32 if node_count > 65535 else 16


def encode_indices(indices: list[int], width: int) -> tuple[object, str]:
    """JSON ints, or base64 Uint16/Uint32, whichever is smaller."""
    json_payload: object = indices
    json_size = encoded_bytes(json_payload)
    if not indices:
        return json_payload, "json"
    fmt = "<" + ("I" if width == 32 else "H") * len(indices)
    raw = struct.pack(fmt, *indices)
    b64 = base64.b64encode(raw).decode("ascii")
    enc = "u32" if width == 32 else "u16"
    if len(b64) + 2 < json_size:
        return b64, enc
    return json_payload, "json"


def decode_indices(payload: object, enc: str | None, width: int | None = None) -> list[int]:
    if payload is None:
        return []
    if isinstance(payload, list):
        return [int(item) for item in payload]
    if not isinstance(payload, str) or not payload:
        return []
    raw = base64.b64decode(payload.encode("ascii"))
    kind = enc or ("u32" if (width or 16) == 32 else "u16")
    if kind == "u32":
        count = len(raw) // 4
        return list(struct.unpack("<" + "I" * count, raw[: count * 4])) if count else []
    count = len(raw) // 2
    return list(struct.unpack("<" + "H" * count, raw[: count * 2])) if count else []


def encode_blob(indices: list[int], width: int) -> tuple[object, str]:
    return encode_indices(indices, width)


def node_id(node: object) -> str:
    if isinstance(node, dict):
        return str(node.get("id"))
    return str(node)


def clip_preview(text: object) -> str | None:
    if not isinstance(text, str) or not text:
        return None
    clipped = text[:PREVIEW_BP]
    return clipped or None


def pick_backbone_name(paths: list[dict]) -> str:
    named = [path for path in paths if isinstance(path, dict) and path.get("name")]
    with_nodes = [path for path in named if path.get("nodes")]
    pool = with_nodes or named
    if not pool:
        return ""
    for needle in ("GRCh38", "CHM13"):
        hits = [path for path in pool if needle in str(path.get("name"))]
        if hits:
            return str(max(hits, key=lambda path: len(path.get("nodes") or [])).get("name"))
    return str(max(pool, key=lambda path: len(path.get("nodes") or [])).get("name"))


def occupancy_of(index_lists: list[list[int]], node_count: int) -> list[int]:
    occ = [0] * node_count
    for indices in index_lists:
        seen: set[int] = set()
        for idx in indices:
            if 0 <= idx < node_count and idx not in seen:
                seen.add(idx)
                occ[idx] += 1
    return occ


def pack_graph(src: dict, *, inline_limit: int | None = None, defer_limit: int = DEFER_MAX_BYTES) -> tuple[dict, dict | None]:
    """Return (walks.json payload, deferred paths payload or None). Never invent walks."""
    window = str(src.get("window") or src.get("region_id") or "")
    nodes_in = [node for node in (src.get("nodes") or []) if isinstance(node, dict) and node.get("id") is not None]
    id_of = {node_id(node): index for index, node in enumerate(nodes_in)}
    width = index_width(len(nodes_in))
    paths_in = [path for path in (src.get("paths") or []) if isinstance(path, dict) and path.get("name")]
    names = [str(path["name"]) for path in paths_in]
    index_lists: list[list[int]] = []
    walk_count = 0
    dropped = src.get("walks") == "dropped_over_size"
    for path in paths_in:
        raw_nodes = path.get("nodes") or []
        if not raw_nodes:
            index_lists.append([])
            continue
        indices = [id_of[str(item)] for item in raw_nodes if str(item) in id_of]
        index_lists.append(indices)
        if indices:
            walk_count += 1
    occ = occupancy_of(index_lists, len(nodes_in))
    packed_nodes = []
    for index, node in enumerate(nodes_in):
        row = {"id": node_id(node), "length": int(node.get("length") or 0), "occupancy": occ[index]}
        preview = clip_preview(node.get("preview"))
        if preview:
            row["preview"] = preview
        packed_nodes.append(row)
    edges = []
    seen_edges: set[tuple[int, int]] = set()
    for edge in src.get("edges") or []:
        if not isinstance(edge, dict):
            continue
        frm = id_of.get(str(edge.get("from")))
        to = id_of.get(str(edge.get("to")))
        if frm is None or to is None:
            continue
        key = (frm, to)
        if key in seen_edges:
            continue
        seen_edges.add(key)
        edges.append([frm, to])
    walks_status = "dropped_over_size" if dropped else ("obtained" if walk_count else "absent")
    if dropped:
        index_lists = [[] for _ in names]
        walk_count = 0
        occ = occupancy_of(index_lists, len(nodes_in))
        for index, row in enumerate(packed_nodes):
            row["occupancy"] = occ[index]
            row.pop("preview", None)
    payload = {
        "format": "panloom.walks",
        "format_version": 1,
        "region_id": window,
        "reference": pick_backbone_name(paths_in) or src.get("reference") or "",
        "chrom": src.get("chrom"),
        "start": src.get("start"),
        "end": src.get("end"),
        "node_count": len(packed_nodes),
        "edge_count": len(edges),
        "path_count": len(names),
        "path_walks": walk_count,
        "named_sample_paths": int(src.get("named_sample_paths") or 0),
        "sample_map": "not_obtained",
        "index_width": width,
        "walks": walks_status,
        "nodes": packed_nodes,
        "edges": edges,
        "path_names": names,
        "note": NOTE,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_by": "pipeline/pack_walks.py",
    }
    deferred = None
    if walk_count:
        concat: list[int] = []
        offs = [0]
        for indices in index_lists:
            concat.extend(indices)
            offs.append(len(concat))
        blob, enc = encode_blob(concat, width)
        path_block = {"path_enc": enc, "path_off": offs, "path_blob": blob}
        candidate = dict(payload)
        candidate.update(path_block)
        drop_previews(candidate)
        limit = inline_limit if inline_limit is not None else (C4_MAX_BYTES if window == "c4" else OTHER_MAX_BYTES)
        if encoded_bytes(candidate) <= limit:
            payload = candidate
            payload["walks"] = "obtained"
        else:
            drop_previews(payload)
            deferred = {
                "format": "panloom.walks.paths",
                "format_version": 1,
                "region_id": window,
                "index_width": width,
                "path_count": len(names),
                "path_walks": walk_count,
                **path_block,
            }
            if encoded_bytes(deferred) <= defer_limit:
                payload["walks"] = "deferred"
                payload["paths_asset"] = f"regions/{window}.walks.paths.json"
            else:
                payload["walks"] = "occupancy_only"
                payload["walks_note"] = "Path bodies exceeded the deferred-file budget. Nodes, edges, occupancy, and path names kept. Walks were not invented."
                deferred = None
    else:
        drop_previews(payload)
    payload["path_walks"] = walk_count if payload.get("walks") in {"obtained", "deferred"} else 0
    if payload.get("walks") == "occupancy_only":
        payload["path_walks"] = 0
    return payload, deferred


def drop_previews(payload: dict) -> None:
    for node in payload.get("nodes") or []:
        if isinstance(node, dict):
            node.pop("preview", None)


def unpack_graph(packed: dict, paths_file: dict | None = None) -> dict:
    """Expand a packed walks document to string node ids and path node lists."""
    nodes = list(packed.get("nodes") or [])
    ids = [str(node["id"]) for node in nodes if isinstance(node, dict)]
    width = int(packed.get("index_width") or index_width(len(ids)))
    edges = [{"from": ids[frm], "to": ids[to]} for frm, to in (packed.get("edges") or []) if 0 <= frm < len(ids) and 0 <= to < len(ids)]
    names = [str(name) for name in (packed.get("path_names") or [])]
    block = paths_file or packed
    enc = block.get("path_enc")
    blob = block.get("path_blob")
    offs = block.get("path_off")
    paths: list[dict] = []
    if blob is not None and offs:
        concat = decode_indices(blob, enc, width)
        for i, name in enumerate(names):
            start = int(offs[i])
            end = int(offs[i + 1]) if i + 1 < len(offs) else len(concat)
            indices = concat[start:end]
            paths.append({"name": name, "nodes": [ids[idx] for idx in indices if 0 <= idx < len(ids)]})
    elif packed.get("paths"):
        for i, name in enumerate(names):
            item = packed["paths"][i] if i < len(packed["paths"]) else []
            if isinstance(item, dict):
                indices = decode_indices(item.get("nodes"), item.get("enc") or enc, width)
            else:
                indices = decode_indices(item, enc, width)
            paths.append({"name": name, "nodes": [ids[idx] for idx in indices if 0 <= idx < len(ids)]})
    else:
        paths = [{"name": name, "nodes": []} for name in names]
    return {
        "region_id": packed.get("region_id"),
        "reference": packed.get("reference"),
        "chrom": packed.get("chrom"),
        "start": packed.get("start"),
        "end": packed.get("end"),
        "node_count": packed.get("node_count") or len(nodes),
        "edge_count": packed.get("edge_count") or len(edges),
        "path_count": packed.get("path_count") or len(names),
        "named_sample_paths": packed.get("named_sample_paths") or 0,
        "walks": packed.get("walks"),
        "nodes": nodes,
        "edges": edges,
        "paths": paths,
        "path_names": names,
        "note": packed.get("note"),
    }


def pack_window(window_id: str, *, dest_dir: Path | None = None) -> dict:
    src_path = WALKS / f"{window_id}.graph.json"
    if not src_path.is_file():
        raise SystemExit(f"missing {src_path}")
    src = json.loads(src_path.read_text(encoding="utf-8"))
    packed, deferred = pack_graph(src)
    out_dir = dest_dir or PUBLIC
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / f"{window_id}.walks.json"
    dest.write_text(compact_json(packed) + "\n", encoding="utf-8")
    paths_dest = out_dir / f"{window_id}.walks.paths.json"
    if deferred:
        paths_dest.write_text(compact_json(deferred) + "\n", encoding="utf-8")
    elif paths_dest.is_file():
        paths_dest.unlink()
    return {
        "window": window_id,
        "walks_bytes": dest.stat().st_size,
        "paths_bytes": paths_dest.stat().st_size if deferred else 0,
        "node_count": packed["node_count"],
        "path_count": packed["path_count"],
        "path_walks": packed.get("path_walks") or 0,
        "walks": packed.get("walks"),
        "named_sample_paths": packed.get("named_sample_paths"),
    }


def iter_windows() -> list[str]:
    return sorted(path.name[: -len(".graph.json")] for path in WALKS.glob("*.graph.json"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("windows", nargs="*", help="Window ids (default: every results/human/walks/*.graph.json)")
    args = parser.parse_args(argv)
    windows = args.windows or iter_windows()
    rows = [pack_window(window_id) for window_id in windows]
    print(json.dumps(rows, indent=2))
    for row in rows:
        if row["window"] == "c4" and row["walks_bytes"] >= C4_MAX_BYTES:
            raise SystemExit(f"C4 packed walks is {row['walks_bytes']} bytes, need < {C4_MAX_BYTES}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
