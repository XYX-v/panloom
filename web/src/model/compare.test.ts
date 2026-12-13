import { describe, expect, it } from "vitest";
import { alleleDistribution, compareObserved, isMissingAllele } from "./compare";

describe("compareObserved", () => {
  it("treats matching observed calls as identical", () => {
    const stats = compareObserved("xx0", "xx0", ["b:a", "b:b", "b:c"]);
    expect(stats.columns).toBe(3);
    expect(stats.identical).toBe(3);
    expect(stats.differing).toBe(0);
    expect(stats.missing).toBe(0);
    expect(stats.identity).toBe(1);
    expect(stats.mismatches).toEqual([]);
  });

  it("counts jointly observed disagreements", () => {
    const stats = compareObserved("x00a", "x10a", ["c0", "c1", "c2", "c3"]);
    expect(stats.identical).toBe(3);
    expect(stats.differing).toBe(1);
    expect(stats.identity).toBe(0.75);
    expect(stats.mismatches).toEqual([{ col: 1, bubble: "c1", a: "0", b: "1" }]);
  });

  it("skips missing in either string for identity", () => {
    const stats = compareObserved("x.0u?", "x01x?");
    expect(stats.missing).toBe(3);
    expect(stats.identical).toBe(1);
    expect(stats.differing).toBe(1);
    expect(stats.identity).toBe(0.5);
    expect(stats.mismatches).toEqual([{ col: 2, bubble: "2", a: "0", b: "1" }]);
  });

  it("returns null identity when nothing is comparable", () => {
    const stats = compareObserved("...", "uuu");
    expect(stats.columns).toBe(3);
    expect(stats.identical).toBe(0);
    expect(stats.differing).toBe(0);
    expect(stats.missing).toBe(3);
    expect(stats.identity).toBeNull();
    expect(stats.mismatches).toEqual([]);
  });

  it("pads unequal lengths as missing", () => {
    const stats = compareObserved("xx", "xxx", ["a", "b", "c"]);
    expect(stats.columns).toBe(3);
    expect(stats.identical).toBe(2);
    expect(stats.missing).toBe(1);
    expect(stats.identity).toBe(1);
  });

  it("uses column index when ids are omitted", () => {
    const stats = compareObserved("ab", "ac");
    expect(stats.mismatches[0]).toEqual({ col: 1, bubble: "1", a: "b", b: "c" });
  });

  it("handles empty strings", () => {
    const stats = compareObserved("", "");
    expect(stats.columns).toBe(0);
    expect(stats.identity).toBeNull();
  });
});

describe("isMissingAllele", () => {
  it("treats empty, dot, u, and ? as missing", () => {
    expect(isMissingAllele(undefined)).toBe(true);
    expect(isMissingAllele("")).toBe(true);
    expect(isMissingAllele(".")).toBe(true);
    expect(isMissingAllele("u")).toBe(true);
    expect(isMissingAllele("?")).toBe(true);
    expect(isMissingAllele("x")).toBe(false);
    expect(isMissingAllele("0")).toBe(false);
  });
});

describe("alleleDistribution", () => {
  it("ranks alleles by count then id", () => {
    expect(alleleDistribution(["xx0", "x00", "xx0", "..."], 1)).toEqual([
      { allele: "x", n: 2 },
      { allele: ".", n: 1 },
      { allele: "0", n: 1 },
    ]);
  });
});
