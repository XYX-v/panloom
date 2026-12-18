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

/** Longest non-backbone node on this graph. A 1 bp stub is not a fork. */
export function focusNode(nodes: readonly { id: string; backbone: boolean; length: number }[]): string | null {
  const forks = nodes.filter((node) => !node.backbone && node.length > 1);
  const pool = forks.length ? forks : nodes.filter((node) => node.length > 1);
  const ranked = [...(pool.length ? pool : nodes)].sort((a, b) => b.length - a.length || a.id.localeCompare(b.id));
  return ranked[0]?.id ?? null;
}

/** Deterministic held-out mask. Unknown '.' stays masked. */
const DOT = 46;

function mixHash(h: number, code: number): number {
  return Math.imul(h ^ code, 16777619);
}

/** Same bytes as hash32(`${id}|${index}|${pct}`), without building that string. */
function hashMask(id: string, index: number, pct: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) h = mixHash(h, id.charCodeAt(i));
  h = mixHash(h, 124);
  if (index >= 1000) {
    h = mixHash(h, 48 + Math.floor(index / 1000));
    index %= 1000;
    h = mixHash(h, 48 + Math.floor(index / 100));
    index %= 100;
    h = mixHash(h, 48 + Math.floor(index / 10));
    h = mixHash(h, 48 + (index % 10));
  } else if (index >= 100) {
    h = mixHash(h, 48 + Math.floor(index / 100));
    index %= 100;
    h = mixHash(h, 48 + Math.floor(index / 10));
    h = mixHash(h, 48 + (index % 10));
  } else if (index >= 10) {
    h = mixHash(h, 48 + Math.floor(index / 10));
    h = mixHash(h, 48 + (index % 10));
  } else {
    h = mixHash(h, 48 + index);
  }
  h = mixHash(h, 124);
  for (let i = 0; i < pct.length; i += 1) h = mixHash(h, pct.charCodeAt(i));
  return h >>> 0;
}

export function maskPattern(id: string, observed: string, pct: MaskPct): string {
  const p = Number(pct) / 100;
  const chars = new Array<string>(observed.length);
  for (let i = 0; i < observed.length; i += 1) {
    if ((observed.charCodeAt(i) || DOT) === DOT) {
      chars[i] = "1";
      continue;
    }
    chars[i] = hashMask(id, i, pct) / 4294967295 < p ? "1" : "0";
  }
  return chars.join("");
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
  const ta = target.observed;
  for (let j = 0; j < rows.length; j += 1) {
    if (j === index) continue;
    let dist = 0;
    let compared = 0;
    const other = rows[j];
    // Past the shorter string one side is "." and the column is skipped anyway.
    const width = Math.min(ta.length, other.observed.length);
    const tb = other.observed;
    for (let c = 0; c < width; c += 1) {
      const a = ta.charCodeAt(c);
      const b = tb.charCodeAt(c);
      if (a === DOT || b === DOT) continue;
      compared += 1;
      if (a !== b) {
        dist += 1;
        // j only increases, so a tie cannot beat the neighbour already chosen.
        if (bestIdx >= 0 && dist >= bestDist) {
          compared = 0;
          break;
        }
      }
    }
    if (compared === 0) continue;
    if (dist < bestDist || (dist === bestDist && (bestIdx < 0 || j < bestIdx))) {
      bestDist = dist;
      bestIdx = j;
    }
  }
  return bestIdx;
}

type Imputer = { majority: string; nn: Int32Array };

// Column majorities and nearest neighbours depend only on the observed matrix, so they are
// computed once per matrix and shared by every method / mask switch.
const imputers = new WeakMap<readonly AlleleRow[], Imputer>();
const NN_UNSET = -2;

function imputerFor(rows: readonly AlleleRow[]): Imputer {
  const hit = imputers.get(rows);
  if (hit) return hit;
  let width = 0;
  for (const row of rows) width = Math.max(width, row.observed.length);
  const majorityChars = new Array<string>(width);
  for (let col = 0; col < width; col += 1) majorityChars[col] = majorityAllele(rows, col);
  const majority = majorityChars.join("");
  const made: Imputer = { majority, nn: new Int32Array(rows.length).fill(NN_UNSET) };
  imputers.set(rows, made);
  return made;
}

function nnOf(rows: readonly AlleleRow[], imputer: Imputer, index: number): number {
  const cached = imputer.nn[index];
  if (cached !== undefined && cached !== NN_UNSET) return cached;
  const found = nearestNeighbourIndex(rows, index);
  imputer.nn[index] = found;
  return found;
}

export function predictCell(rows: readonly AlleleRow[], index: number, col: number, method: ImputeMethod): string {
  const row = rows[index];
  if (!row) return ".";
  if (method === "attention_v2") return row.predicted[col] ?? row.observed[col] ?? ".";
  const imputer = imputerFor(rows);
  if (method === "majority") return imputer.majority[col] ?? "x";
  const nn = nnOf(rows, imputer, index);
  if (nn >= 0) {
    const allele = rows[nn]?.observed[col] ?? ".";
    if (allele !== ".") return allele;
  }
  return imputer.majority[col] ?? "x";
}

export function predictRow(rows: readonly AlleleRow[], index: number, method: ImputeMethod): string {
  const row = rows[index];
  if (!row) return "";
  const width = Math.max(row.observed.length, row.predicted.length);
  if (method === "attention_v2" && row.predicted.length >= width) {
    return row.predicted.length === width ? row.predicted : row.predicted.slice(0, width);
  }
  if (method === "majority") {
    const majority = imputerFor(rows).majority;
    if (majority.length >= width) return majority.length === width ? majority : majority.slice(0, width);
  }
  if (method === "nn") {
    const imputer = imputerFor(rows);
    const nn = nnOf(rows, imputer, index);
    const src = nn >= 0 ? (rows[nn]?.observed ?? "") : "";
    const chars = new Array<string>(width);
    for (let col = 0; col < width; col += 1) {
      const allele = src[col] ?? ".";
      chars[col] = allele !== "." ? allele : (imputer.majority[col] ?? "x");
    }
    return chars.join("");
  }
  const chars = new Array<string>(width);
  for (let col = 0; col < width; col += 1) chars[col] = predictCell(rows, index, col, method);
  return chars.join("");
}

/**
 * Display rows whose `predicted` / `masked` strings are built on first read, so switching the
 * imputation method or mask only pays for rows that are actually on screen.
 */
const maskMemo = new WeakMap<AlleleRow, Partial<Record<MaskPct, string>>>();
const predMemo = new WeakMap<AlleleRow, Partial<Record<ImputeMethod, string>>>();

function cachedMask(row: AlleleRow, mask: MaskPct): string {
  let bag = maskMemo.get(row);
  if (!bag) {
    bag = {};
    maskMemo.set(row, bag);
  }
  return (bag[mask] ??= maskPattern(row.id, row.observed, mask));
}

function cachedPred(rows: readonly AlleleRow[], index: number, method: ImputeMethod): string {
  const row = rows[index];
  if (!row) return "";
  let bag = predMemo.get(row);
  if (!bag) {
    bag = {};
    predMemo.set(row, bag);
  }
  return (bag[method] ??= predictRow(rows, index, method));
}

export function lazyRows(rows: readonly AlleleRow[], method: ImputeMethod, mask: MaskPct): AlleleRow[] {
  return rows.map((row, index) =>
    Object.defineProperties({ id: row.id, observed: row.observed } as AlleleRow, {
      predicted: { enumerable: true, get: () => cachedPred(rows, index, method) },
      masked: { enumerable: true, get: () => cachedMask(row, mask) },
    }),
  );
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
