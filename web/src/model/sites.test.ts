import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const WINDOWS = ["c4", "mhc-ii", "amy1", "lpa", "kir"] as const;

describe("shipped site matrices", () => {
  it("keeps site_count and call length in lockstep with results", () => {
    for (const id of WINDOWS) {
      const disk = JSON.parse(readFileSync(join(root, "results", id, "alleles.json"), "utf8")) as {
        site_count: number;
        haplotypes: string[];
        calls: string[];
        sites: { pos: number; ref?: string; alt?: string[] }[];
      };
      const publicFile = JSON.parse(readFileSync(join(root, "web/public/regions", `${id}.sites.json`), "utf8")) as {
        site_count: number;
        haplotypes: string[];
        calls: string[];
        sites: { pos: number; mapping: string; bubble_ids: string[]; ref?: string; alt?: string[] }[];
      };
      expect(publicFile.site_count).toBe(disk.site_count);
      expect(publicFile.haplotypes).toEqual(disk.haplotypes);
      expect(publicFile.calls).toHaveLength(disk.haplotypes.length);
      expect(publicFile.calls[0]).toHaveLength(disk.site_count);
      expect(publicFile.sites).toHaveLength(disk.site_count);
      expect(publicFile.sites[0]?.pos).toBe(disk.sites[0]?.pos);
      expect(publicFile.sites[0]?.ref).toBeUndefined();
      expect(publicFile.sites[0]?.alt).toBeUndefined();
    }
  });

  it("ships C4 with 970 site columns", () => {
    const publicFile = JSON.parse(readFileSync(join(root, "web/public/regions/c4.sites.json"), "utf8")) as {
      site_count: number;
      calls: string[];
    };
    expect(publicFile.site_count).toBe(970);
    expect(publicFile.calls[0]).toHaveLength(970);
  });
});
