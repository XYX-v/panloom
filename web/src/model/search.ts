export type SearchKind = "node" | "hap" | "gene" | "pos";

export interface SearchHit {
  kind: SearchKind;
  id: string;
  label: string;
  hint?: string;
}

export interface SearchCatalog {
  nodes: readonly { id: string; so?: number | null; length: number }[];
  haplotypes: readonly string[];
  genes: readonly { symbol: string; backbone?: string[]; start?: number; end?: number }[];
}

export interface ParsedQuery {
  raw: string;
  text: string;
  nodeId?: string;
  hapId?: string;
  chrom?: string;
  pos?: number;
}

const NODE_RE = /^s\d+$/i;
const HAP_RE = /^[A-Za-z0-9._-]+#\d+$/;
const CHR_POS_RE = /(?:^|[#_])(?:chr)?([0-9XYM]+):(\d+)$/i;
const BARE_POS_RE = /^\d{4,}$/;

export function parseSearch(q: string): ParsedQuery {
  const raw = q.trim();
  const text = raw;
  if (!raw) return { raw, text };

  const chrPos = raw.match(CHR_POS_RE);
  if (chrPos) {
    const chrom = chrPos[1]?.toLowerCase() === "m" ? "M" : chrPos[1];
    return { raw, text, chrom: chrom ? `chr${chrom}` : undefined, pos: Number(chrPos[2]) };
  }
  if (BARE_POS_RE.test(raw)) return { raw, text, pos: Number(raw) };
  if (NODE_RE.test(raw)) return { raw, text, nodeId: raw };
  if (HAP_RE.test(raw)) return { raw, text, hapId: raw };
  return { raw, text };
}

function nodeAtPos(
  nodes: SearchCatalog["nodes"],
  pos: number,
): { id: string; so: number; length: number } | undefined {
  let best: { id: string; so: number; length: number } | undefined;
  for (const node of nodes) {
    if (node.so == null) continue;
    if (pos >= node.so && pos < node.so + node.length) {
      if (!best || node.length < best.length) best = { id: node.id, so: node.so, length: node.length };
    }
  }
  return best;
}

function pushHit(out: SearchHit[], seen: Set<string>, hit: SearchHit, limit: number) {
  if (out.length >= limit) return;
  const key = `${hit.kind}:${hit.id}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push(hit);
}

/** Ranked workbench jump targets. Caps at 12. */
export function searchHits(q: string, catalog: SearchCatalog, limit = 12): SearchHit[] {
  const parsed = parseSearch(q);
  if (!parsed.text) return [];
  const needle = parsed.text.toLowerCase();
  const out: SearchHit[] = [];
  const seen = new Set<string>();

  if (parsed.pos != null) {
    const hit = nodeAtPos(catalog.nodes, parsed.pos);
    if (hit) {
      pushHit(
        out,
        seen,
        {
          kind: "pos",
          id: hit.id,
          label: parsed.chrom ? `${parsed.chrom}:${parsed.pos}` : String(parsed.pos),
          hint: hit.id,
        },
        limit,
      );
    }
  }

  if (parsed.nodeId) {
    const exact = catalog.nodes.find((node) => node.id.toLowerCase() === parsed.nodeId!.toLowerCase());
    if (exact) pushHit(out, seen, { kind: "node", id: exact.id, label: exact.id }, limit);
  }

  if (parsed.hapId) {
    const exact = catalog.haplotypes.find((id) => id.toLowerCase() === parsed.hapId!.toLowerCase());
    if (exact) pushHit(out, seen, { kind: "hap", id: exact, label: exact }, limit);
  }

  for (const gene of catalog.genes) {
    if (gene.symbol.toLowerCase() === needle) {
      pushHit(
        out,
        seen,
        {
          kind: "gene",
          id: gene.symbol,
          label: gene.symbol,
          hint: gene.backbone?.[0],
        },
        limit,
      );
    }
  }

  for (const node of catalog.nodes) {
    if (node.id.toLowerCase() === needle) {
      pushHit(out, seen, { kind: "node", id: node.id, label: node.id }, limit);
    }
  }

  for (const hap of catalog.haplotypes) {
    if (hap.toLowerCase() === needle) {
      pushHit(out, seen, { kind: "hap", id: hap, label: hap }, limit);
    }
  }

  for (const gene of catalog.genes) {
    if (gene.symbol.toLowerCase().startsWith(needle) || gene.symbol.toLowerCase().includes(needle)) {
      pushHit(
        out,
        seen,
        {
          kind: "gene",
          id: gene.symbol,
          label: gene.symbol,
          hint: gene.start != null && gene.end != null ? `${gene.start}–${gene.end}` : gene.backbone?.[0],
        },
        limit,
      );
    }
  }

  for (const hap of catalog.haplotypes) {
    if (hap.toLowerCase().startsWith(needle) || hap.toLowerCase().includes(needle)) {
      pushHit(out, seen, { kind: "hap", id: hap, label: hap }, limit);
    }
  }

  for (const node of catalog.nodes) {
    if (node.id.toLowerCase().includes(needle)) {
      pushHit(out, seen, { kind: "node", id: node.id, label: node.id }, limit);
    }
  }

  return out;
}

/** A stored recent hit is usable only when the current graph still has that target. */
export function hitAvailable(
  hit: SearchHit,
  catalog: SearchCatalog,
  window?: { start: number; end: number },
): boolean {
  if (hit.kind === "node") return catalog.nodes.some((node) => node.id === hit.id);
  if (hit.kind === "hap") return catalog.haplotypes.some((id) => id === hit.id);
  if (hit.kind === "gene") return catalog.genes.some((gene) => gene.symbol === hit.id);
  if (hit.kind !== "pos") return false;
  if (catalog.nodes.some((node) => node.id === hit.id)) return true;
  const parsed = parseSearch(hit.label || hit.id);
  if (parsed.pos == null) return false;
  if (window && (parsed.pos < window.start || parsed.pos > window.end)) return false;
  return Boolean(nodeAtPos(catalog.nodes, parsed.pos));
}
