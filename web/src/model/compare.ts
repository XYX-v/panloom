/** Pairwise haplotype/thread compare. Missing calls are skipped for identity. */

const MISSING = new Set(["", ".", "u", "U", "?"]);

export function isMissingAllele(ch: string | undefined): boolean {
  if (ch == null || ch === "") return true;
  return MISSING.has(ch);
}

export interface CompareMismatch {
  col: number;
  bubble: string;
  a: string;
  b: string;
}

export interface CompareStats {
  columns: number;
  identical: number;
  differing: number;
  missing: number;
  /** identical / (identical + differing); null when nothing is jointly observed. */
  identity: number | null;
  mismatches: CompareMismatch[];
}

export function compareObserved(a: string, b: string, columnIds: readonly string[] = []): CompareStats {
  const width = Math.max(a.length, b.length, columnIds.length);
  let identical = 0;
  let differing = 0;
  let missing = 0;
  const mismatches: CompareMismatch[] = [];
  for (let col = 0; col < width; col += 1) {
    const x = a[col] ?? ".";
    const y = b[col] ?? ".";
    const bubble = columnIds[col] || String(col);
    if (isMissingAllele(x) || isMissingAllele(y)) {
      missing += 1;
      continue;
    }
    if (x === y) {
      identical += 1;
    } else {
      differing += 1;
      mismatches.push({ col, bubble, a: x, b: y });
    }
  }
  const comparable = identical + differing;
  return {
    columns: width,
    identical,
    differing,
    missing,
    identity: comparable > 0 ? identical / comparable : null,
    mismatches,
  };
}

export function alleleDistribution(calls: readonly string[], col: number): { allele: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const row of calls) {
    const ch = row[col] ?? ".";
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([allele, n]) => ({ allele, n }));
}
