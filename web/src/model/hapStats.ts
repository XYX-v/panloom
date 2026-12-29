import { naturalOrder } from "./naturalOrder";

export type HapSort = "id" | "missing" | "diff";

/** Sorting asks for the same rows thousands of times; large windows have ~10k sites per row. */
const missingCache = new Map<string, number>();

export function missingCount(observed: string): number {
  const known = missingCache.get(observed);
  if (known !== undefined) return known;
  let n = 0;
  for (let i = 0; i < observed.length; i += 1) {
    const ch = observed[i];
    if (ch === "." || ch === "u" || ch === "?") n += 1;
  }
  if (missingCache.size > 8000) missingCache.clear();
  missingCache.set(observed, n);
  return n;
}

/** Count sites where both calls are observed and disagree. Missing is skipped. */
export function nDiff(a: string, b: string): number {
  const width = Math.max(a.length, b.length);
  let n = 0;
  for (let i = 0; i < width; i += 1) {
    const x = a[i] ?? ".";
    const y = b[i] ?? ".";
    if (x === "." || y === "." || x === "u" || y === "u") continue;
    if (x !== y) n += 1;
  }
  return n;
}

export function columnMissingness(calls: readonly string[], col: number): number {
  if (!calls.length) return 0;
  let miss = 0;
  for (const row of calls) {
    const ch = row[col] ?? ".";
    if (!ch || ch === "." || ch === "u") miss += 1;
  }
  return miss / calls.length;
}

/** Shannon entropy (bits) of observed alleles in one column. Dots skipped. */
export function columnEntropy(calls: readonly string[], col: number): number {
  const counts = new Map<string, number>();
  let n = 0;
  for (const row of calls) {
    const ch = row[col] ?? ".";
    if (!ch || ch === "." || ch === "u") continue;
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
    n += 1;
  }
  if (n <= 0) return 0;
  let h = 0;
  for (const c of counts.values()) {
    const p = c / n;
    h -= p * Math.log2(p);
  }
  return h;
}

export function fewestMissing<T extends { id: string; observed: string }>(rows: readonly T[], n: number): T[] {
  return [...rows]
    .sort((a, b) => missingCount(a.observed) - missingCount(b.observed) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, n));
}

export function sortHapRows<T extends { id: string; observed: string }>(
  rows: readonly T[],
  sort: HapSort,
  referenceObserved?: string,
): T[] {
  const copy = [...rows];
  if (sort === "id") return copy.sort((a, b) => naturalOrder(a.id, b.id));
  if (sort === "missing") return copy.sort((a, b) => missingCount(a.observed) - missingCount(b.observed) || a.id.localeCompare(b.id));
  const ref = referenceObserved ?? "";
  return copy.sort((a, b) => {
    const da = nDiff(a.observed, ref);
    const db = nDiff(b.observed, ref);
    if (da !== db) return da - db;
    return missingCount(a.observed) - missingCount(b.observed) || a.id.localeCompare(b.id);
  });
}

export function decisionCells(
  rows: readonly { id: string }[],
  labelsByHap: ReadonlyMap<string, string>,
  letters = "RA?",
): { hap: string; col: number }[] {
  const want = new Set(letters);
  const out: { hap: string; col: number }[] = [];
  for (const row of rows) {
    const labels = labelsByHap.get(row.id);
    if (!labels) continue;
    for (let col = 0; col < labels.length; col += 1) {
      if (want.has(labels[col] ?? "")) out.push({ hap: row.id, col });
    }
  }
  return out;
}

export function mismatchCells(rows: readonly { id: string; observed: string; predicted: string }[]): { hap: string; col: number }[] {
  const out: { hap: string; col: number }[] = [];
  for (const row of rows) {
    const width = Math.max(row.observed.length, row.predicted.length);
    for (let col = 0; col < width; col += 1) {
      const obs = row.observed[col] ?? ".";
      const pred = row.predicted[col] ?? ".";
      if (obs === "." || pred === ".") continue;
      if (obs !== pred) out.push({ hap: row.id, col });
    }
  }
  return out;
}

