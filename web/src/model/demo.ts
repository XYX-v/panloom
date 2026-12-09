export const DEMO_REGION = "c4";
export const DEMO_MS = 1500;

export const DEMO_STEPS: readonly { region: string; level: "overview" | "chain" | "bubble" | "node" }[] = [
  { region: DEMO_REGION, level: "overview" },
  { region: DEMO_REGION, level: "chain" },
  { region: DEMO_REGION, level: "bubble" },
  { region: DEMO_REGION, level: "node" },
];

export type AlleleRow = {
  id: string;
  observed: string;
  predicted: string;
  masked: string;
};

export type ImputeMethod = "majority" | "nn" | "attention_v2";
export type MaskPct = "5" | "20" | "50";

export const HAP_COLORS = ["#1d3f66", "#e5a50a"] as const;

export function bubbleMembers(id: string): string[] {
  return id.replace(/^b:/, "").split(".").filter(Boolean);
}

export function bubbleForNode(bubbleIds: readonly string[], nodeId: string): string | null {
  return bubbleIds.find((id) => bubbleMembers(id).includes(nodeId)) ?? null;
}

export function demoFocusId(nodeIds: readonly string[]): string | null {
  if (nodeIds.includes("s349695")) return "s349695";
  return nodeIds[0] ?? null;
}

function hash32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic held-out mask. Unknown '.' stays masked. */
export function maskPattern(id: string, observed: string, pct: MaskPct): string {
  const p = Number(pct) / 100;
  let out = "";
  for (let i = 0; i < observed.length; i += 1) {
    if ((observed[i] ?? ".") === ".") {
      out += "1";
      continue;
    }
    const unit = hash32(`${id}|${i}|${pct}`) / 4294967295;
    out += unit < p ? "1" : "0";
  }
  return out;
}

export function majorityAllele(rows: readonly AlleleRow[], col: number): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const a = row.observed[col] ?? ".";
    if (a === ".") continue;
    counts.set(a, (counts.get(a) ?? 0) + 1);
  }
  let best = "x";
  let n = -1;
  for (const [allele, count] of counts) {
    if (count > n || (count === n && allele < best)) {
      best = allele;
      n = count;
    }
  }
  return n < 0 ? "x" : best;
}

export function nearestNeighbourIndex(rows: readonly AlleleRow[], index: number): number {
  const target = rows[index];
  if (!target) return -1;
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let j = 0; j < rows.length; j += 1) {
    if (j === index) continue;
    let dist = 0;
    let compared = 0;
    const other = rows[j];
    const width = Math.max(target.observed.length, other.observed.length);
    for (let c = 0; c < width; c += 1) {
      const a = target.observed[c] ?? ".";
      const b = other.observed[c] ?? ".";
      if (a === "." || b === ".") continue;
      compared += 1;
      if (a !== b) dist += 1;
    }
    if (compared === 0) continue;
    if (dist < bestDist || (dist === bestDist && (bestIdx < 0 || j < bestIdx))) {
      bestDist = dist;
      bestIdx = j;
    }
  }
  return bestIdx;
}

export function predictCell(rows: readonly AlleleRow[], index: number, col: number, method: ImputeMethod): string {
  const row = rows[index];
  if (!row) return ".";
  if (method === "attention_v2") return row.predicted[col] ?? row.observed[col] ?? ".";
  if (method === "majority") return majorityAllele(rows, col);
  const nn = nearestNeighbourIndex(rows, index);
  if (nn >= 0) {
    const allele = rows[nn]?.observed[col] ?? ".";
    if (allele !== ".") return allele;
  }
  return majorityAllele(rows, col);
}

export function predictRow(rows: readonly AlleleRow[], index: number, method: ImputeMethod): string {
  const row = rows[index];
  if (!row) return "";
  const width = Math.max(row.observed.length, row.predicted.length);
  let out = "";
  for (let col = 0; col < width; col += 1) {
    out += predictCell(rows, index, col, method);
  }
  return out;
}

export function cellKey(hap: string, index: number): string {
  return `${hap}:${index}`;
}

/**
 * Nodes to light for a haplotype: bubble members of non-missing alleles.
 * This is allele linkage, not a GBZ walk (path_count stays 0).
 */
export function hapBubbleNodes(bubbles: readonly string[], alleles: string): string[] {
  const nodes = new Set<string>();
  for (let i = 0; i < bubbles.length; i += 1) {
    const allele = alleles[i];
    if (!allele || allele === ".") continue;
    const members = bubbleMembers(bubbles[i] ?? "");
    if (allele === "0") {
      const first = members[0];
      if (first) nodes.add(first);
    } else {
      for (const id of members) nodes.add(id);
    }
  }
  return [...nodes];
}

export type CaseStep = "fork" | "matrix" | "compare" | "impute" | "reconcile" | "export";

export const CASE_STEPS: readonly CaseStep[] = ["fork", "matrix", "compare", "impute", "reconcile", "export"];

export type CaseDone = Record<CaseStep, boolean>;

export const EMPTY_CASE: CaseDone = {
  fork: false,
  matrix: false,
  compare: false,
  impute: false,
  reconcile: false,
  export: false,
};

export function currentCaseStep(done: CaseDone): CaseStep {
  return CASE_STEPS.find((step) => !done[step]) ?? "export";
}
