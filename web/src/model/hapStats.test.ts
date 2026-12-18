import { describe, expect, it } from "vitest";
import { columnEntropy, columnMissingness, decisionCells, fewestMissing, missingCount, nDiff, sortHapRows } from "./hapStats";

describe("haplotype stats", () => {
  it("counts missing calls", () => {
    expect(missingCount("xx000xx")).toBe(0);
    expect(missingCount("..0.x")).toBe(3);
    expect(missingCount("uuu")).toBe(3);
  });

  it("counts differences only on jointly observed sites", () => {
    expect(nDiff("xx0", "x00")).toBe(1);
    expect(nDiff("x.0", "x00")).toBe(0);
    expect(nDiff("aaa", "bbb")).toBe(3);
  });

  it("ranks the least-missing haplotypes first", () => {
    const rows = [
      { id: "B", observed: ".." },
      { id: "A", observed: "x0" },
      { id: "C", observed: ".0" },
    ];
    expect(fewestMissing(rows, 2).map((row) => row.id)).toEqual(["A", "C"]);
  });

  it("sorts by id, missing, and difference to a reference", () => {
    const rows = [
      { id: "HG002#2", observed: "x00" },
      { id: "HG002#1", observed: "xx0" },
      { id: "CHM13#1", observed: "..." },
    ];
    expect(sortHapRows(rows, "id").map((row) => row.id)).toEqual(["CHM13#1", "HG002#1", "HG002#2"]);
    expect(sortHapRows([{ id: "thread_10", observed: "x" }, { id: "thread_2", observed: "x" }], "id").map((row) => row.id)).toEqual(["thread_2", "thread_10"]);
    expect(sortHapRows(rows, "missing")[0]?.id).toBe("HG002#1");
    expect(sortHapRows(rows, "diff", "xx0")[0]?.id).toBe("HG002#1");
  });
});

describe("column entropy and missingness", () => {
  const calls = ["xx0", "xx0", "x00", "...", "xx0"];

  it("is 0 when a column is fixed, and positive when mixed", () => {
    expect(columnEntropy(calls, 0)).toBe(0);
    expect(columnEntropy(calls, 1)).toBeGreaterThan(0);
    expect(columnEntropy(["aaa", "aaa"], 0)).toBe(0);
    expect(columnEntropy(["a", "b"], 0)).toBe(1);
  });

  it("walks rare, absent, and unevaluable decision cells", () => {
    const labels = new Map([
      ["HG002#1", "IRA?"],
      ["HG002#2", "IIII"],
    ]);
    expect(decisionCells([{ id: "HG002#1" }, { id: "HG002#2" }], labels)).toEqual([
      { hap: "HG002#1", col: 1 },
      { hap: "HG002#1", col: 2 },
      { hap: "HG002#1", col: 3 },
    ]);
    expect(decisionCells([{ id: "HG002#2" }], labels)).toEqual([]);
  });

  it("reports the fraction of missing cells", () => {
    expect(columnMissingness(calls, 2)).toBeCloseTo(1 / 5);
    expect(columnMissingness(["...", "..."], 0)).toBe(1);
    expect(columnMissingness(["abc"], 0)).toBe(0);
  });
});
