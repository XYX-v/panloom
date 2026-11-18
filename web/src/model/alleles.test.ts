import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { REGIONS } from "./catalog";
import { REFERENCE, UNKNOWN, callMatrix, callWalk, categoryCounts } from "./alleles";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("haplotype alleles stay unknown without a walk", () => {
  const bubble = { id: "b:a", kind: "bubble" as const, members: ["a"], touches: ["s1", "s2"] };

  it("does not fill a missing walk with the reference allele", () => {
    expect(callWalk(bubble, ["s1", "s2"])).toBe(REFERENCE);
    expect(callWalk(bubble, ["s1", "a", "s2"])).toBe("a");
    expect(callWalk(bubble, ["left"])).toBe(UNKNOWN);
    const rows = callMatrix([bubble], { hap1: ["s1", "s2"], hap2: ["left"] });
    expect(rows.find((row) => row.haplotype === "hap2")?.allele).toBe(UNKNOWN);
  });

  it("writes an empty matrix for every extracted window", () => {
    for (const region of REGIONS.filter((item) => item.status === "extracted")) {
      const disk = JSON.parse(readFileSync(join(root, "results", region.id, "alleles.json"), "utf8")) as {
        haplotypes: string[];
        cells: unknown[];
      };
      const publicFile = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.alleles.json`), "utf8")) as {
        haplotypes: string[];
        cells: unknown[];
      };
      const view = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.json`), "utf8")) as {
        path_count: number;
      };
      expect(disk).toEqual(publicFile);
      expect(disk.haplotypes).toEqual([]);
      expect(disk.cells).toEqual([]);
      expect(view.path_count).toBe(0);
      expect(callMatrix([], {})).toEqual([]);
    }
  });

  it("keeps reconcile categories empty until an independent linear callset exists", () => {
    for (const region of REGIONS.filter((item) => item.status === "extracted")) {
      const disk = JSON.parse(readFileSync(join(root, "results", region.id, "reconcile.json"), "utf8")) as {
        status: string;
        records: { category: string }[];
        reason: string;
      };
      const publicFile = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.reconcile.json`), "utf8"));
      expect(publicFile).toEqual(disk);
      expect(disk.status).toBe("not_compared");
      expect(disk.records).toEqual([]);
      expect(disk.reason.includes("wave")).toBe(true);
      expect(categoryCounts(disk.records)).toEqual({
        match: 0,
        graph_only: 0,
        linear_only: 0,
        allele_mismatch: 0,
        incomparable: 0,
      });
    }
  });
});
