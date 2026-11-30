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
