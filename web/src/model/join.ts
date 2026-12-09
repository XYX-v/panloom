/** Coordinate join: GRCh38 pos ↔ GBZ node.so. Never treat a matrix hap as a GBZ path. */

export interface CoordNode {
  id: string;
  length: number;
  so: number | null;
}

export interface CoordGene {
  symbol: string;
  start?: number;
  end?: number;
}

export interface CoordSite {
  pos: number;
  bubble_ids?: string[];
}

/** Inclusive gene [start, end] as a half-open interval. */
export function geneHalfOpen(start: number, end: number): { start: number; end: number } {
  const a = Math.min(start, end);
  const b = Math.max(start, end);
  return { start: a, end: b + 1 };
}

export function rangesOverlap(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

/** Smallest covering node whose [so, so+length) contains pos. */
export function nodeCoveringPos(nodes: readonly CoordNode[], pos: number): CoordNode | null {
  let best: CoordNode | null = null;
  for (const node of nodes) {
    if (node.so == null) continue;
    if (pos >= node.so && pos < node.so + node.length) {
      if (!best || node.length < best.length || (node.length === best.length && node.id.localeCompare(best.id) < 0)) {
        best = node;
      }
    }
  }
  return best;
}

export function columnsCoveredByNode(sites: readonly CoordSite[], node: CoordNode | null | undefined): number[] {
  if (!node || node.so == null) return [];
  const start = node.so;
  const end = node.so + node.length;
  const out: number[] = [];
  for (let i = 0; i < sites.length; i += 1) {
    const pos = sites[i]?.pos;
    if (pos != null && pos >= start && pos < end) out.push(i);
  }
  return out;
}

export function posFromColumnId(id: string | null | undefined, sites: readonly CoordSite[] = []): number | null {
  if (!id) return null;
  if (id.startsWith("s:")) {
    const n = Number(id.slice(2));
    return Number.isFinite(n) ? n : null;
  }
  const site = sites.find((item) => item.bubble_ids?.includes(id));
  return site?.pos ?? null;
}

export function geneTintsByCoord(
  nodes: readonly CoordNode[],
  genes: readonly CoordGene[],
  palette: readonly string[],
): Record<string, string> {
  const map: Record<string, string> = {};
  genes.forEach((gene, index) => {
    if (gene.start == null || gene.end == null) return;
    const span = geneHalfOpen(gene.start, gene.end);
    const color = palette[index % palette.length] ?? "#1d3f66";
    for (const node of nodes) {
      if (node.so == null) continue;
      if (!rangesOverlap(node.so, node.so + node.length, span.start, span.end)) continue;
      if (!map[node.id]) map[node.id] = color;
    }
  });
  return map;
}

export function genesOverlappingNode(genes: readonly CoordGene[], node: CoordNode | null | undefined): CoordGene[] {
  if (!node || node.so == null) return [];
  return genes.filter((gene) => {
    if (gene.start == null || gene.end == null) return false;
    const span = geneHalfOpen(gene.start, gene.end);
    return rangesOverlap(node.so!, node.so! + node.length, span.start, span.end);
  });
}

export function geneOverlappingNode(genes: readonly CoordGene[], node: CoordNode | null | undefined): CoordGene | undefined {
  return genesOverlappingNode(genes, node)[0];
}

export function geneNodeIds(nodes: readonly CoordNode[], gene: CoordGene | null | undefined): string[] {
  if (!gene || gene.start == null || gene.end == null) return [];
  const span = geneHalfOpen(gene.start, gene.end);
  return nodes.filter((node) => node.so != null && rangesOverlap(node.so, node.so + node.length, span.start, span.end)).map((node) => node.id);
}

export function sampleColumnIndices(width: number, max = 64): number[] {
  if (width <= 0) return [];
  if (width <= max) return Array.from({ length: width }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < max; i += 1) out.push(Math.floor((i * width) / max));
  return out;
}

export function hammingSampled(a: string, b: string, cols: readonly number[]): number {
  let n = 0;
  for (const i of cols) {
    const x = a[i] ?? ".";
    const y = b[i] ?? ".";
    if (x === "." || y === "." || x === "u" || y === "u") continue;
    if (x !== y) n += 1;
  }
  return n;
}

/** Hamming vs current hap on up to 64 sampled columns. Tie-break by id. */
export function clusterHapRows<T extends { id: string; observed: string }>(
  rows: readonly T[],
  referenceObserved: string,
  maxCols = 64,
): T[] {
  const width = Math.max(referenceObserved.length, ...rows.map((row) => row.observed.length), 0);
  const cols = sampleColumnIndices(width, maxCols);
  return [...rows].sort((a, b) => {
    const da = hammingSampled(a.observed, referenceObserved, cols);
    const db = hammingSampled(b.observed, referenceObserved, cols);
    if (da !== db) return da - db;
    return a.id.localeCompare(b.id);
  });
}

export function isNumericNodeId(id: string | null | undefined): boolean {
  return Boolean(id && /^\d+$/.test(id));
}
