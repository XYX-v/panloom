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

  it("keeps wave VCF haplotype rows in lockstep with results and leaves graph walks empty", () => {
    const windows = JSON.parse(readFileSync(join(root, "results/human/wave_window_counts.json"), "utf8")) as {
      windows: { id: string; site_count: number }[];
    };
    const byId = Object.fromEntries(windows.windows.map((item) => [item.id, item.site_count]));
    for (const region of REGIONS.filter((item) => item.status === "extracted")) {
      const disk = JSON.parse(readFileSync(join(root, "results", region.id, "alleles.json"), "utf8")) as {
        haplotypes: string[];
        haplotype_count: number;
        individual_count: number;
        site_count: number;
        calls: string[];
        bubble_calls: string[];
        bubble_ids: string[];
        note: string;
      };
      const publicFile = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.alleles.json`), "utf8")) as {
        haplotypes: string[];
        haplotype_count: number;
        site_count: number;
        bubble_calls: string[];
        bubble_ids: string[];
      };
      const view = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.json`), "utf8")) as {
        path_count: number;
      };
      expect(publicFile.haplotypes).toEqual(disk.haplotypes);
      expect(publicFile.haplotype_count).toBe(disk.haplotype_count);
      expect(publicFile.site_count).toBe(disk.site_count);
      expect(disk.site_count).toBe(byId[region.id]);
      expect(disk.haplotype_count).toBe(disk.haplotypes.length);
      expect(disk.haplotype_count).toBe(disk.individual_count * 2);
      expect(disk.haplotype_count).toBeGreaterThanOrEqual(40);
      expect(disk.individual_count).toBeGreaterThanOrEqual(20);
      expect(disk.calls).toHaveLength(disk.haplotype_count);
      expect(disk.calls[0]).toHaveLength(disk.site_count);
      expect(publicFile.bubble_calls).toEqual(disk.bubble_calls);
      expect(publicFile.bubble_ids).toEqual(disk.bubble_ids);
      expect(view.path_count).toBe(0);
      expect(disk.note.includes("independent")).toBe(true);
      expect(callMatrix([], {})).toEqual([]);
      const previewPath = join(root, "web/public/regions", `${region.id}.m2.json`);
      let preview: {
        haplotypes: string[];
        bubble_ids: string[];
        bubble_predicted: string[];
        bubble_observed: string[];
        method: string;
        note: string;
      } | null = null;
      try {
        preview = JSON.parse(readFileSync(previewPath, "utf8"));
      } catch {
        preview = null;
      }
      if (!preview) continue;
      const diskPreview = JSON.parse(readFileSync(join(root, "results", region.id, "m2_preview.json"), "utf8")) as {
        bubble_predicted: string[];
        haplotypes: string[];
        imputed_cells: number;
      };
      expect(preview.haplotypes).toEqual(disk.haplotypes);
      expect(preview.bubble_ids).toEqual(disk.bubble_ids);
      expect(preview.bubble_predicted).toHaveLength(disk.haplotypes.length);
      expect(preview.bubble_observed).toEqual(disk.bubble_calls);
      expect(preview.note.includes("walk")).toBe(true);
      expect(diskPreview.imputed_cells).toBeGreaterThan(0);
      expect(preview.method.length).toBeGreaterThan(0);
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
