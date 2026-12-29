/**
 * Browser port of the frozen attention_v2 inference for one haplotype.
 *
 * Mirrors pipeline/decision_c4.py: visible_distance, vote_shared and the branch
 * order of evaluate_typed, plus human_m2.encode_char / majority_row.
 * tau = 0.002, top-m = 10, beta = 0. Nothing is trained or fitted here.
 * Parity is checked against Python output in impute.test.ts.
 */

export const MISSING = -1;
export const TAU = 0.002;
export const TOP_M = 10;
export const MODEL_NAME = "attention_v2";
/** Distance Python assigns when a reference shares no observed typed site with the query. */
export const NO_OVERLAP = 1e9;
/** Allele indexes are 0..35 ('0'-'9', 'A'-'Z'). */
const N_ALLELE = 36;

/** Where the value of a site came from. */
export const SOURCE = {
  /** Typed site: the input value is kept as it is. */
  observed: 0,
  /** Weighted vote of the nearest reference haplotypes. */
  vote: 1,
  /** No neighbour vote was possible: the most common reference allele. */
  majority: 2,
  /**
   * All top neighbours are missing at this site. The Python code still returns an
   * allele here (all scores are 0, the lowest allele seen in the neighbours wins),
   * so the port does the same. It carries no evidence for this site.
   */
  noNeighbor: 3,
} as const;

export function encodeChar(char: string): number {
  if (char.length !== 1) return MISSING;
  const code = char.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 90) return code - 55;
  return MISSING; // '.', 'u', '*' and anything else
}

export function alleleChar(value: number): string {
  if (value < 0) return ".";
  if (value <= 9) return String(value);
  if (value <= 35) return String.fromCharCode(55 + value);
  return "*";
}

export function encodeRow(call: string): Int8Array {
  const out = new Int8Array(call.length);
  for (let i = 0; i < call.length; i += 1) out[i] = encodeChar(call[i]!);
  return out;
}

/** Hamming fraction over typed sites observed in both. */
export function visibleDistance(
  query: Int8Array,
  train: readonly Int8Array[],
  typed: ArrayLike<number>,
): { dist: Float64Array; mismatch: Int32Array; compared: Int32Array } {
  const n = train.length;
  const dist = new Float64Array(n);
  const mismatch = new Int32Array(n);
  const compared = new Int32Array(n);
  for (let r = 0; r < n; r += 1) {
    const row = train[r]!;
    let mis = 0;
    let val = 0;
    for (let i = 0; i < typed.length; i += 1) {
      const site = typed[i]!;
      const q = query[site]!;
      const t = row[site]!;
      if (q < 0 || t < 0) continue;
      val += 1;
      if (q !== t) mis += 1;
    }
    mismatch[r] = mis;
    compared[r] = val;
    dist[r] = val > 0 ? mis / val : NO_OVERLAP;
  }
  return { dist, mismatch, compared };
}

/** Indexes of the m closest rows. Ties keep panel order (same as a stable mergesort). */
export function topNeighbors(dist: ArrayLike<number>, m: number): number[] {
  const order = Array.from({ length: dist.length }, (_, i) => i);
  order.sort((a, b) => dist[a]! - dist[b]!);
  return order.slice(0, Math.min(m, order.length));
}

/**
 * numpy sums a contiguous float64 row of 8..128 values with eight accumulators.
 * Reproducing that order keeps the normalised weights identical to Python.
 */
function numpySum(a: readonly number[]): number {
  const n = a.length;
  if (n < 8) {
    let s = 0;
    for (let i = 0; i < n; i += 1) s += a[i]!;
    return s;
  }
  const r = a.slice(0, 8);
  let i = 8;
  for (; i < n - (n % 8); i += 8) for (let j = 0; j < 8; j += 1) r[j]! += a[i + j]!;
  let s = r[0]! + r[1]! + (r[2]! + r[3]!) + (r[4]! + r[5]! + (r[6]! + r[7]!));
  for (; i < n; i += 1) s += a[i]!;
  return s;
}

/** Softmax of -d / tau over the neighbours. */
export function neighborWeights(topDist: readonly number[], tau: number = TAU): number[] {
  const logits = topDist.map((d) => -d / Math.max(tau, 1e-6));
  const max = Math.max(...logits);
  const weight = logits.map((l) => Math.exp(l - max));
  const total = Math.max(numpySum(weight), 1e-12);
  return weight.map((w) => w / total);
}

/** Most common observed allele, lowest allele on ties, 0 when nothing is observed. */
export function majorityAt(train: readonly Int8Array[], site: number): number {
  const counts = new Int32Array(N_ALLELE);
  for (let r = 0; r < train.length; r += 1) {
    const a = train[r]![site]!;
    if (a >= 0) counts[a]! += 1;
  }
  let best = 0;
  for (let a = 1; a < N_ALLELE; a += 1) if (counts[a]! > counts[best]!) best = a;
  return best;
}

export interface Neighbor {
  /** Row index in the reference passed in. */
  index: number;
  distance: number;
  mismatch: number;
  compared: number;
  weight: number;
}

export interface ImputeResult {
  /** Allele index per site, -1 when a typed site was given as missing. */
  pred: Int8Array;
  /** SOURCE code per site. */
  source: Uint8Array;
  /** Weighted vote share of the returned allele. NaN unless source is vote or noNeighbor. */
  share: Float64Array;
  /** How many of the top neighbours carry the returned allele at this site. */
  carriers: Uint8Array;
  /** How many of the top neighbours are observed at this site. */
  present: Uint8Array;
  neighbors: Neighbor[];
  /** References whose distance is not larger than that of the last neighbour taken. */
  nWithinCutoff: number;
  nTyped: number;
  nSite: number;
}

interface Plan {
  mode: "vote" | "majority" | "copy";
  isTyped: Uint8Array;
  rows: Int8Array[];
  weights: number[];
  seen: Uint8Array;
  result: ImputeResult;
}

function plan(query: Int8Array, train: readonly Int8Array[], typedSites: readonly number[]): Plan {
  const nSite = query.length;
  if (!train.length) throw new Error("empty reference panel");
  if (train.some((row) => row.length !== nSite)) throw new Error("reference and query have different site counts");
  const isTyped = new Uint8Array(nSite);
  let nTyped = 0;
  for (const site of typedSites) {
    if (!Number.isInteger(site) || site < 0 || site >= nSite) throw new Error(`typed site out of range: ${site}`);
    if (!isTyped[site]) nTyped += 1;
    isTyped[site] = 1;
  }
  const typed: number[] = [];
  for (let i = 0; i < nSite; i += 1) if (isTyped[i]) typed.push(i);

  const mode = nTyped === 0 ? "majority" : nTyped === nSite ? "copy" : "vote";
  const result: ImputeResult = {
    pred: new Int8Array(nSite),
    source: new Uint8Array(nSite),
    share: new Float64Array(nSite).fill(Number.NaN),
    carriers: new Uint8Array(nSite),
    present: new Uint8Array(nSite),
    neighbors: [],
    nWithinCutoff: 0,
    nTyped,
    nSite,
  };
  const seen = new Uint8Array(N_ALLELE);
  let rows: Int8Array[] = [];
  let weights: number[] = [];
  if (mode === "vote") {
    const { dist, mismatch, compared } = visibleDistance(query, train, typed);
    const order = topNeighbors(dist, TOP_M);
    weights = neighborWeights(order.map((i) => dist[i]!));
    rows = order.map((i) => train[i]!);
    result.neighbors = order.map((index, k) => ({
      index,
      distance: dist[index]!,
      mismatch: mismatch[index]!,
      compared: compared[index]!,
      weight: weights[k]!,
    }));
    const cutoff = dist[order[order.length - 1]!]!;
    for (let r = 0; r < dist.length; r += 1) if (dist[r]! <= cutoff) result.nWithinCutoff += 1;
    for (const row of rows) {
      for (let site = 0; site < nSite; site += 1) {
        const a = row[site]!;
        if (a >= 0) seen[a] = 1;
      }
    }
  }
  return { mode, isTyped, rows, weights, seen, result };
}

function fillRange(p: Plan, query: Int8Array, train: readonly Int8Array[], start: number, end: number): void {
  const { pred, source, share, carriers, present } = p.result;
  const scores = new Float64Array(N_ALLELE);
  const counts = new Uint8Array(N_ALLELE);
  for (let site = start; site < end; site += 1) {
    if (p.mode === "copy" || p.isTyped[site]) {
      pred[site] = query[site]!;
      source[site] = SOURCE.observed;
      continue;
    }
    if (p.mode === "majority") {
      pred[site] = majorityAt(train, site);
      source[site] = SOURCE.majority;
      continue;
    }
    scores.fill(0);
    counts.fill(0);
    let observed = 0;
    for (let k = 0; k < p.rows.length; k += 1) {
      const a = p.rows[k]![site]!;
      if (a < 0) continue;
      observed += 1;
      counts[a]! += 1;
      scores[a]! += p.weights[k]!;
    }
    let chosen = MISSING;
    let best = -1;
    for (let a = 0; a < N_ALLELE; a += 1) {
      if (p.seen[a] && scores[a]! > best) {
        best = scores[a]!;
        chosen = a;
      }
    }
    present[site] = observed;
    if (chosen < 0) {
      pred[site] = majorityAt(train, site);
      source[site] = SOURCE.majority;
      continue;
    }
    pred[site] = chosen;
    source[site] = observed ? SOURCE.vote : SOURCE.noNeighbor;
    share[site] = best;
    carriers[site] = counts[chosen]!;
  }
}

/** Impute one haplotype. `typedSites` are 0-based site indexes whose query value is kept. */
export function impute(query: Int8Array, train: readonly Int8Array[], typedSites: readonly number[]): ImputeResult {
  const p = plan(query, train, typedSites);
  fillRange(p, query, train, 0, query.length);
  return p.result;
}

const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Same output as impute(), yielding to the event loop between site chunks. */
export async function imputeAsync(
  query: Int8Array,
  train: readonly Int8Array[],
  typedSites: readonly number[],
  onProgress?: (fraction: number) => void,
  chunk = 500,
): Promise<ImputeResult> {
  await nextTick();
  const p = plan(query, train, typedSites);
  for (let start = 0; start < query.length; start += chunk) {
    fillRange(p, query, train, start, Math.min(start + chunk, query.length));
    onProgress?.(Math.min(1, (start + chunk) / query.length));
    await nextTick();
  }
  return p.result;
}

/** I = imputable, R = rare or unreliable, A = absent in panel, ? = not evaluable. */
export type Flag = "I" | "R" | "A" | "?";

/**
 * The protocol v1.0 rule (decision_c4.cell_decision) applied to one allele at one
 * site, given the reference actually used. `accuracy` and `ciLo` are the
 * single-site hold-out figures for that allele from summary.json.
 */
export function alleleFlag(input: {
  nRef: number;
  nObserved: number;
  alleleCount: number;
  accuracy: number | null;
  ciLo: number | null;
}): Flag {
  const { nRef, nObserved, alleleCount, accuracy, ciLo } = input;
  if (1 - nObserved / Math.max(nRef, 1) > 0.5) return "?";
  if (nObserved < 10) return "?";
  if (alleleCount === 0) return "A";
  if (alleleCount / nObserved < 0.05 || alleleCount < 5 || accuracy == null || ciLo == null || accuracy < 0.95 || ciLo < 0.9) return "R";
  return "I";
}

export function countAlleleAt(train: readonly Int8Array[], site: number, allele: number): { nObserved: number; alleleCount: number } {
  let nObserved = 0;
  let alleleCount = 0;
  for (let r = 0; r < train.length; r += 1) {
    const a = train[r]![site]!;
    if (a < 0) continue;
    nObserved += 1;
    if (a === allele) alleleCount += 1;
  }
  return { nObserved, alleleCount };
}
