import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SOURCE,
  alleleChar,
  alleleFlag,
  countAlleleAt,
  encodeChar,
  encodeRow,
  impute,
  imputeAsync,
  topNeighbors,
} from "./impute";

const here = dirname(fileURLToPath(import.meta.url));
const read = <T>(path: string): T => JSON.parse(readFileSync(join(here, path), "utf8")) as T;

const chars = (row: Int8Array) => Array.from(row, alleleChar).join("");

interface C4Case {
  hap: string;
  panel: "k100" | "k200";
  removed: string[];
  pred: string;
  neighbors: { hap: string; distance: number; weight: number }[];
  share_hidden: number[];
  flags_hidden: string;
  n_hidden: number;
  n_scored: number;
  n_correct: number;
  n_correct_majority: number;
}

const fixture = read<{ n_sites: number; cases: C4Case[] }>("__fixtures__/impute-c4.json");
const sites = read<{ haplotypes: string[]; calls: string[] }>("../../public/regions/c4.sites.json");
const panel = read<{ recommendations: Record<string, Record<string, { sites: number[] }>> }>(
  "../../public/decision/c4/c4.typing_panel.json",
);
const summary = read<{ sites: { alleles: { allele: string; accuracy: number | null; ci: [number, number] | null }[] }[] }>(
  "../../public/decision/c4/c4.summary.json",
);
const rows = sites.calls.map(encodeRow);

describe("parity with pipeline/decision_c4.py on C4", () => {
  for (const item of fixture.cases) {
    it(`${item.hap} ${item.panel}`, () => {
      const names = sites.haplotypes.filter((name) => !item.removed.includes(name));
      const train = sites.haplotypes.flatMap((name, i) => (item.removed.includes(name) ? [] : [rows[i]!]));
      expect(train.length).toBe(sites.haplotypes.length - 2);
      const query = rows[sites.haplotypes.indexOf(item.hap)]!;
      const typed = panel.recommendations["rare-aware"]![item.panel]!.sites;
      const out = impute(query, train, typed);

      expect(chars(out.pred)).toBe(item.pred);
      expect(out.neighbors.map((n) => names[n.index])).toEqual(item.neighbors.map((n) => n.hap));
      expect(out.neighbors.map((n) => n.distance)).toEqual(item.neighbors.map((n) => n.distance));
      out.neighbors.forEach((n, k) => expect(n.weight).toBeCloseTo(item.neighbors[k]!.weight, 12));

      const typedSet = new Set(typed);
      const hidden = Array.from({ length: fixture.n_sites }, (_, i) => i).filter((i) => !typedSet.has(i));
      expect(hidden.length).toBe(item.n_hidden);
      hidden.forEach((site, k) => expect(out.share[site]).toBeCloseTo(item.share_hidden[k]!, 12));

      const flags = hidden
        .map((site) => {
          const allele = out.pred[site]!;
          const stats = summary.sites[site]!.alleles.find((a) => a.allele === alleleChar(allele));
          return alleleFlag({
            nRef: train.length,
            ...countAlleleAt(train, site, allele),
            accuracy: stats?.accuracy ?? null,
            ciLo: stats?.ci?.[0] ?? null,
          });
        })
        .join("");
      expect(flags).toBe(item.flags_hidden);

      const scored = hidden.filter((site) => query[site]! >= 0);
      expect(scored.length).toBe(item.n_scored);
      expect(scored.filter((site) => out.pred[site] === query[site]).length).toBe(item.n_correct);
      for (const site of typed) {
        expect(out.pred[site]).toBe(query[site]);
        expect(out.source[site]).toBe(SOURCE.observed);
      }
    });
  }

  it("imputeAsync gives the same output and reports progress", async () => {
    const train = rows.slice(2);
    const typed = panel.recommendations["rare-aware"]!.k100!.sites;
    const seen: number[] = [];
    const a = await imputeAsync(rows[0]!, train, typed, (f) => seen.push(f), 100);
    const b = impute(rows[0]!, train, typed);
    expect(a.pred).toEqual(b.pred);
    expect(a.source).toEqual(b.source);
    expect(seen.at(-1)).toBe(1);
  });
});

describe("parity on small matrices with many missing cells", () => {
  const edge = read<{ cases: { name: string; train: string[]; query: string; typed: number[]; pred: string }[] }>(
    "__fixtures__/impute-edge.json",
  );
  it("matches every case", () => {
    expect(edge.cases.length).toBeGreaterThan(40);
    for (const item of edge.cases) {
      const out = impute(encodeRow(item.query), item.train.map(encodeRow), item.typed);
      expect(chars(out.pred), item.name).toBe(item.pred);
    }
  });
});

describe("encoding and ordering", () => {
  it("round-trips allele characters and treats . u * as missing", () => {
    for (const c of "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ") expect(alleleChar(encodeChar(c))).toBe(c);
    for (const c of [".", "u", "*", "a", "", "10"]) expect(encodeChar(c)).toBe(-1);
  });
  it("keeps panel order on distance ties", () => {
    expect(topNeighbors([0.5, 0.1, 0.1, 0.0, 0.1], 3)).toEqual([3, 1, 2]);
  });
  it("rejects mismatched site counts and out-of-range typed sites", () => {
    expect(() => impute(encodeRow("00"), [encodeRow("000")], [0])).toThrow();
    expect(() => impute(encodeRow("00"), [encodeRow("00")], [2])).toThrow();
  });
});
