export const UNKNOWN = "unknown";
export const REFERENCE = "ref";

export const RECONCILE_CATEGORIES = [
  "match",
  "graph_only",
  "linear_only",
  "allele_mismatch",
  "incomparable",
] as const;

export type ReconcileCategory = (typeof RECONCILE_CATEGORIES)[number];

export interface AlleleBubble {
  id: string;
  kind: "bubble" | "tip";
  members: string[];
  touches: string[];
}

export interface AlleleCell {
  haplotype: string;
  bubble: string;
  allele: string;
}

export interface AlleleMatrix {
  haplotypes: string[];
  cells?: AlleleCell[];
  haplotype_count?: number;
  site_count?: number;
  mapped_site_count?: number;
  unmapped_site_count?: number;
  bubble_ids?: string[];
  bubble_calls?: string[];
  note?: string;
}

export interface HumanM2View {
  method: string;
  note?: string;
  haplotypes: string[];
  bubble_ids: string[];
  bubble_predicted: string[];
  bubble_observed?: string[];
  masked_bubble?: string[];
  bubble_confidence?: number[][];
}

export function callIsObserved(char: string | undefined): boolean {
  return Boolean(char && char !== "." && char !== "u");
}

export interface ReconcileRecord {
  category: string;
  pos?: number;
  ref?: string;
  alt?: string;
  side?: string;
  strain?: string;
}

export interface ReconcileFile {
  region_id: string;
  status: string;
  records: ReconcileRecord[];
  reason: string;
  totals?: Record<ReconcileCategory, number>;
  n_records?: number;
  records_listed?: number;
  records_clipped?: number;
}

export interface ReconcileStrataWindow {
  totals: Record<string, number>;
  n_records?: number;
  by_kind?: {
    snp: Record<string, number>;
    indel: Record<string, number>;
  };
  by_size?: Record<string, Record<string, number>>;
  m1?: { n: number; n_pos: number; n_neg: number };
}

export interface ReconcileStrata {
  generated_by: string;
  unit: string;
  note: string;
  pooled: Record<string, number>;
  by_window: Record<string, ReconcileStrataWindow>;
  by_kind: {
    snp: Record<string, number>;
    indel: Record<string, number>;
  };
  by_kind_n: number;
  by_size?: Record<string, Record<string, number>>;
  m1?: { n: number; n_pos: number; n_neg: number };
}

/** Same rules as pipeline/alleles.py. A walk that never meets the bubble stays unknown. */
export function callWalk(bubble: AlleleBubble, walk: readonly string[]): string {
  const members = new Set(bubble.members);
  const touches = new Set(bubble.touches);
  const seenMembers = walk.filter((node) => members.has(node));
  const seenTouch = walk.filter((node) => touches.has(node));
  if (!seenMembers.length && !seenTouch.length) return UNKNOWN;
  if (bubble.kind === "tip") return seenMembers.length ? seenMembers.join("+") : UNKNOWN;
  if (!seenTouch.length) return UNKNOWN;
  if (seenMembers.length) return seenMembers.join("+");
  if (new Set(seenTouch).size === touches.size || seenTouch.length >= 2) return REFERENCE;
  return UNKNOWN;
}

export function callMatrix(bubbles: readonly AlleleBubble[], walks: Record<string, readonly string[]>): AlleleCell[] {
  const rows: AlleleCell[] = [];
  for (const [haplotype, walk] of Object.entries(walks)) {
    for (const bubble of bubbles) {
      rows.push({ haplotype, bubble: bubble.id, allele: callWalk(bubble, walk) });
    }
  }
  return rows;
}

export function categoryCounts(records: readonly { category: string }[]): Record<ReconcileCategory, number> {
  const counts = Object.fromEntries(RECONCILE_CATEGORIES.map((category) => [category, 0])) as Record<ReconcileCategory, number>;
  for (const record of records) {
    if (record.category in counts) counts[record.category as ReconcileCategory] += 1;
  }
  return counts;
}

const FREQ_REF = { r: 30, g: 58, b: 95 };
const FREQ_ALT = { r: 227, g: 154, b: 86 };

/** Share of non-reference wave alleles in one bubble column. Dots and u are skipped. */
export function columnAltShare(calls: readonly string[], col: number): { n: number; alt: number; share: number } | null {
  let n = 0;
  let alt = 0;
  for (const row of calls) {
    const code = row[col];
    if (!code || code === "." || code === "u") continue;
    n += 1;
    if (code !== "0") alt += 1;
  }
  if (!n) return null;
  return { n, alt, share: alt / n };
}

export function waveFreqColor(share: number): string {
  const t = Math.max(0, Math.min(1, share));
  const r = Math.round(FREQ_REF.r + (FREQ_ALT.r - FREQ_REF.r) * t);
  const g = Math.round(FREQ_REF.g + (FREQ_ALT.g - FREQ_REF.g) * t);
  const b = Math.round(FREQ_REF.b + (FREQ_ALT.b - FREQ_REF.b) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Paint SV bubble members by wave bubble-call alt share. Not occupancy. Not GBZ. */
export function waveFreqTints(
  bubbles: readonly { id: string; members: readonly string[] }[],
  alleles: { bubble_ids?: readonly string[]; bubble_calls?: readonly string[] } | null,
): Record<string, string> | null {
  const ids = alleles?.bubble_ids ?? [];
  const calls = alleles?.bubble_calls ?? [];
  if (!ids.length || !calls.length) return null;
  const colOf = new Map(ids.map((id, index) => [id, index]));
  const map: Record<string, string> = {};
  let painted = 0;
  for (const bubble of bubbles) {
    const col = colOf.get(bubble.id);
    if (col == null) continue;
    const share = columnAltShare(calls, col);
    if (!share) continue;
    const color = waveFreqColor(share.share);
    for (const id of bubble.members) map[id] = color;
    painted += 1;
  }
  return painted ? map : null;
}
