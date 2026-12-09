import type { ViewGraph, ViewNode } from "../charts/GraphCanvas";
import { layoutGbz, pickBackbonePath, type LayoutPath } from "./gbzLayout";

export type PathEnc = "json" | "u16" | "u32";

export interface PackedWalks {
  format?: string;
  region_id: string;
  reference?: string;
  chrom?: string;
  start: number;
  end: number;
  node_count: number;
  edge_count: number;
  path_count: number;
  path_walks?: number;
  named_sample_paths?: number;
  sample_map?: string;
  index_width?: number;
  walks?: string;
  paths_asset?: string;
  path_enc?: PathEnc;
  path_off?: number[];
  path_blob?: string | number[];
  path_names?: string[];
  paths?: Array<number[] | string | { name?: string; nodes?: number[] | string; enc?: PathEnc }>;
  nodes: { id: string; length: number; occupancy?: number; preview?: string }[];
  edges: Array<[number, number] | { from: number; to: number }>;
  note?: string;
}

export interface PackedPathFile {
  region_id?: string;
  index_width?: number;
  path_enc?: PathEnc;
  path_off?: number[];
  path_blob?: string | number[];
}

function decodeBlob(payload: string | number[] | undefined, enc: PathEnc | undefined, width: number): number[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload.map((item) => Number(item));
  if (typeof payload !== "string" || !payload) return [];
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const little = true;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kind = enc ?? (width === 32 ? "u32" : "u16");
  if (kind === "u32") {
    const count = Math.floor(bytes.length / 4);
    const out = new Array<number>(count);
    for (let i = 0; i < count; i += 1) out[i] = view.getUint32(i * 4, little);
    return out;
  }
  const count = Math.floor(bytes.length / 2);
  const out = new Array<number>(count);
  for (let i = 0; i < count; i += 1) out[i] = view.getUint16(i * 2, little);
  return out;
}

const indexCache = new WeakMap<object, number[][]>();
const concatCache = new WeakMap<object, number[]>();

export function unpackPathIndices(packed: PackedWalks, extra?: PackedPathFile | null): number[][] {
  const cacheKey = extra ?? packed;
  const cached = indexCache.get(cacheKey);
  if (cached) return cached;
  const names = packed.path_names ?? [];
  const width = packed.index_width ?? 16;
  const block = extra ?? packed;
  const enc = block.path_enc ?? packed.path_enc;
  let lists: number[][];
  if (block.path_blob != null && block.path_off?.length) {
    const concat = decodeBlob(block.path_blob, enc, extra?.index_width ?? width);
    const offs = block.path_off;
    lists = names.map((_, i) => {
      const start = offs[i] ?? concat.length;
      const end = offs[i + 1] ?? concat.length;
      return concat.slice(start, end);
    });
  } else if (packed.paths?.length) {
    lists = names.map((_, i) => {
      const item = packed.paths?.[i];
      if (!item) return [];
      if (Array.isArray(item)) return item.map(Number);
      if (typeof item === "string") return decodeBlob(item, enc, width);
      return decodeBlob(item.nodes, item.enc ?? enc, width);
    });
  } else {
    lists = names.map(() => []);
  }
  indexCache.set(cacheKey, lists);
  return lists;
}

export function unpackWalks(packed: PackedWalks, extra?: PackedPathFile | null): {
  nodes: PackedWalks["nodes"];
  edges: { from: string; to: string }[];
  paths: LayoutPath[];
  pathNames: string[];
} {
  const ids = packed.nodes.map((node) => node.id);
  const edges = packed.edges.map((edge) => {
    if (Array.isArray(edge)) return { from: ids[edge[0]] ?? "", to: ids[edge[1]] ?? "" };
    return { from: ids[edge.from] ?? "", to: ids[edge.to] ?? "" };
  });
  const names = packed.path_names ?? [];
  const indexLists = unpackPathIndices(packed, extra);
  const paths = names.map((name, i) => ({
    name,
    nodes: (indexLists[i] ?? []).map((idx) => ids[idx]).filter((id): id is string => Boolean(id)),
  }));
  return { nodes: packed.nodes, edges, paths, pathNames: names };
}

function concatIndices(packed: PackedWalks, extra?: PackedPathFile | null): number[] {
  const block = extra ?? packed;
  const cached = concatCache.get(block);
  if (cached) return cached;
  const width = extra?.index_width ?? packed.index_width ?? 16;
  const enc = block.path_enc ?? packed.path_enc;
  const concat = decodeBlob(block.path_blob, enc, width);
  concatCache.set(block, concat);
  return concat;
}

export function walkByName(packed: PackedWalks, name: string, extra?: PackedPathFile | null): string[] {
  const names = packed.path_names ?? [];
  const index = names.indexOf(name);
  if (index < 0) return [];
  const ids = packed.nodes.map((node) => node.id);
  const block = extra ?? packed;
  let indices: number[] = [];
  if (block.path_blob != null && block.path_off?.length) {
    const concat = concatIndices(packed, extra);
    const start = block.path_off[index] ?? concat.length;
    const end = block.path_off[index + 1] ?? concat.length;
    indices = concat.slice(start, end);
  } else {
    indices = unpackPathIndices(packed, extra)[index] ?? [];
  }
  return indices.map((idx) => ids[idx]).filter((id): id is string => Boolean(id));
}

export function packedRefNames(names: readonly string[]): { grch38: boolean; chm13: boolean; both: boolean } {
  const grch38 = names.some((name) => name.includes("GRCh38"));
  const chm13 = names.some((name) => name.includes("CHM13"));
  return { grch38, chm13, both: grch38 && chm13 };
}

/** Longest packed path whose name contains the preferred reference. */
export function pickPackedBackboneName(packed: PackedWalks, extra?: PackedPathFile | null, prefer?: string | null): string {
  const names = packed.path_names ?? [];
  if (!names.length) return packed.reference ?? "";
  const offs = extra?.path_off ?? packed.path_off;
  const lengthOf = (index: number): number => {
    if (!offs?.length) return 0;
    return (offs[index + 1] ?? 0) - (offs[index] ?? 0);
  };
  const needles = prefer === "CHM13" ? (["CHM13", "GRCh38"] as const) : (["GRCh38", "CHM13"] as const);
  for (const needle of needles) {
    let best = -1;
    let bestLen = -1;
    for (let i = 0; i < names.length; i += 1) {
      if (!names[i]?.includes(needle)) continue;
      const n = lengthOf(i);
      if (n > bestLen) {
        best = i;
        bestLen = n;
      }
    }
    if (best >= 0 && bestLen > 0) return names[best] ?? "";
    const named = names.find((name) => name.includes(needle));
    if (named) return named;
  }
  return names[0] ?? packed.reference ?? "";
}

export function walksToViewGraph(packed: PackedWalks, extra?: PackedPathFile | null, prefer?: string | null): ViewGraph {
  const ids = packed.nodes.map((node) => node.id);
  const edges = packed.edges.map((edge) => {
    if (Array.isArray(edge)) return { from: ids[edge[0]] ?? "", to: ids[edge[1]] ?? "" };
    return { from: ids[edge.from] ?? "", to: ids[edge.to] ?? "" };
  });
  const names = packed.path_names ?? [];
  const backboneName = pickPackedBackboneName(packed, extra, prefer);
  const backboneNodes = backboneName ? walkByName(packed, backboneName, extra) : [];
  const layoutPaths: LayoutPath[] = backboneName ? [{ name: backboneName, nodes: backboneNodes }] : [];
  const placed = layoutGbz(packed.nodes, edges, layoutPaths, packed.start ?? 0, prefer);
  const backbonePath = pickBackbonePath(layoutPaths, prefer);
  const nodes: ViewNode[] = placed.map((node) => ({
    id: node.id,
    length: node.length,
    occupancy: node.occupancy,
    preview: node.preview,
    x: node.x,
    y: node.y,
    so: node.so,
    sr: node.sr,
    backbone: node.backbone,
  }));
  return {
    region_id: packed.region_id,
    reference: packed.reference || backbonePath?.name || packed.chrom || packed.region_id,
    start: packed.start,
    end: packed.end,
    node_count: packed.node_count,
    edge_count: packed.edge_count,
    backbone_count: nodes.filter((node) => node.backbone).length,
    path_count: packed.path_count,
    nodes,
    edges,
    backbone: backbonePath ? [...backbonePath.nodes] : nodes.filter((node) => node.backbone).map((node) => node.id),
    paths: names.map((name) => ({ name, nodes: name === backboneName ? backboneNodes : [] })),
  };
}

export function threadNames(packed: PackedWalks | null | undefined): string[] {
  return (packed?.path_names ?? []).filter((name) => name.startsWith("thread_"));
}

export const WALKS_REGIONS = new Set(["c4", "mhc-ii", "amy1", "lpa", "kir", "cfh"]);
