import { maskPattern, type AlleleRow, type MaskPct } from "./demo";
import { alleleChar, encodeRow, impute, SOURCE, type ImputeResult } from "./impute";

const encodedMemo = new WeakMap<readonly AlleleRow[], Int8Array[]>();
const predMemo = new WeakMap<AlleleRow, Partial<Record<MaskPct, string>>>();

const person = (id: string) => id.split("#")[0];

function encodedOf(rows: readonly AlleleRow[]): Int8Array[] {
  let hit = encodedMemo.get(rows);
  if (!hit) {
    hit = rows.map((row) => encodeRow(row.observed));
    encodedMemo.set(rows, hit);
  }
  return hit;
}

function charAt(result: ImputeResult, site: number): string {
  // With no neighbour observed at the site the vote carries no evidence, so show nothing.
  return result.source[site] === SOURCE.noNeighbor ? "." : alleleChar(result.pred[site]!);
}

function predictSites(rows: readonly AlleleRow[], index: number, mask: MaskPct): string {
  const row = rows[index]!;
  const all = encodedOf(rows);
  const query = all[index]!;
  const own = person(row.id);
  // Both haplotypes of this person leave the reference, as in the hold-out evaluation.
  const reference = all.filter((_, j) => person(rows[j]!.id) !== own);
  if (!reference.length) return row.observed;

  const observed: number[] = [];
  for (let site = 0; site < query.length; site += 1) if (query[site]! >= 0) observed.push(site);
  // A haplotype with nothing observed (e.g. CHM13#2) gives no evidence to impute from.
  if (!observed.length) return row.observed;
  const hidden = maskPattern(row.id, row.observed, mask);
  const masked = impute(query, reference, observed.filter((site) => hidden[site] === "0"));
  const full = observed.length < query.length ? impute(query, reference, observed) : null;

  const out = new Array<string>(query.length);
  for (let site = 0; site < query.length; site += 1) out[site] = charAt(query[site]! < 0 && full ? full : masked, site);
  return out.join("");
}

/**
 * Site-matrix rows whose predictions come from the frozen attention_v2 model, computed on
 * first read. Missing cells use every observed site of the haplotype; the hidden test cells
 * use only the sites left visible by the mask.
 */
export function attentionRows(rows: readonly AlleleRow[], mask: MaskPct): AlleleRow[] {
  return rows.map((row, index) =>
    Object.defineProperties({ id: row.id, observed: row.observed } as AlleleRow, {
      predicted: {
        enumerable: true,
        get: () => {
          let bag = predMemo.get(row);
          if (!bag) {
            bag = {};
            predMemo.set(row, bag);
          }
          return (bag[mask] ??= predictSites(rows, index, mask));
        },
      },
      masked: { enumerable: true, get: () => maskPattern(row.id, row.observed, mask) },
    }),
  );
}
