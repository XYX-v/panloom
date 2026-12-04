import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { REGIONS } from "./catalog";
import { REFERENCE, UNKNOWN, callMatrix, callWalk, columnAltShare, waveFreqColor, waveFreqTints } from "./alleles";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function extracted() {
  return REGIONS.filter((item) => item.status === "extracted");
}

function waveRegions() {
  return extracted().filter((item) => {
    try {
      const disk = JSON.parse(readFileSync(join(root, "results", item.id, "alleles.json"), "utf8")) as { site_count?: number; calls?: string[] };
      return Number(disk.site_count) > 0 && Array.isArray(disk.calls);
    } catch {
      return false;
    }
  });
}

function gbzRegions() {
  return extracted().filter((item) => existsSync(join(root, "results/human/walks", `${item.id}.paths.json`)));
}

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
    for (const region of waveRegions()) {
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
      if (byId[region.id] != null) expect(disk.site_count).toBe(byId[region.id]);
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

  it("keeps human reconcile lockstep with HGSVC3 and sums five categories to the record count", () => {
    for (const region of extracted().filter((item) => {
      try {
        const disk = JSON.parse(readFileSync(join(root, "results", item.id, "reconcile.json"), "utf8")) as { status?: string };
        return disk.status === "compared";
      } catch {
        return false;
      }
    })) {
      const disk = JSON.parse(readFileSync(join(root, "results", region.id, "reconcile.json"), "utf8")) as {
        status: string;
        records: { category: string }[];
        reason: string;
        totals: Record<string, number>;
        linear_method: string;
        n_records?: number;
        records_listed?: number;
        records_clipped?: number;
      };
      const publicFile = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.reconcile.json`), "utf8")) as typeof disk;
      const linear = JSON.parse(readFileSync(join(root, "results", region.id, "linear.json"), "utf8")) as {
        site_count: number;
        sites: { alt?: string; ref?: string }[];
      };
      const totalN = Object.values(disk.totals).reduce((sum, value) => sum + value, 0);
      expect(publicFile.totals).toEqual(disk.totals);
      expect(publicFile.status).toBe(disk.status);
      expect(publicFile.linear_method).toBe(disk.linear_method);
      expect(disk.status).toBe("compared");
      expect(disk.linear_method.includes("HGSVC3")).toBe(true);
      expect(disk.reason.includes("wave")).toBe(true);
      expect(linear.site_count).toBeGreaterThan(0);
      expect(linear.sites.some((site) => Boolean(site.ref && site.alt))).toBe(true);
      expect(totalN).toBe(disk.n_records ?? totalN);
      expect(disk.records.length + (disk.records_clipped ?? 0)).toBe(totalN);
      expect(disk.records.length).toBeGreaterThan(0);
      expect(disk.records.every((row) => row.category in disk.totals)).toBe(true);
      expect((disk.records_listed ?? disk.records.length) + (disk.records_clipped ?? 0)).toBe(totalN);
      expect(publicFile.n_records).toBe(disk.n_records);
    }
  });

  it("keeps complete strata in lockstep between results and public", () => {
    const disk = JSON.parse(readFileSync(join(root, "results/human/reconcile_strata.json"), "utf8")) as {
      pooled: Record<string, number>;
      by_kind_n: number;
      m1: { n: number; n_pos: number; n_neg: number };
    };
    const publicFile = JSON.parse(readFileSync(join(root, "web/public/reconcile_strata.json"), "utf8")) as typeof disk;
    const snv = JSON.parse(readFileSync(join(root, "results/human/hgsvc3_snv.json"), "utf8")) as { pooled: Record<string, number> };
    expect(publicFile).toEqual(disk);
    expect(disk.pooled).toEqual(snv.pooled);
    expect(disk.m1.n_pos + disk.m1.n_neg).toBe(disk.m1.n);
    expect(disk.by_kind_n).toBe(disk.m1.n);
  });

  it("keeps SV path_count at 0 and reports GBZ threads from the walk slices", () => {
    const summary = JSON.parse(readFileSync(join(root, "web/public/gbz_walks.json"), "utf8")) as {
      sv_path_count: number;
      cohort_max: number;
      sample_map: { status: string; n: number };
      windows: Record<string, { haplotype_sum: number; occupancy: { status: string; graph: string }; sample_map: { status: string }; haplotype_trace: { status: string; cohort_max: number } }>;
    };
    expect(summary.sv_path_count).toBe(0);
    expect(summary.sample_map.status).toBe("not_obtained");
    expect(summary.sample_map.n).toBe(0);
    expect(summary.cohort_max).toBeGreaterThan(0);
    for (const region of gbzRegions()) {
      const disk = JSON.parse(readFileSync(join(root, "results/human/walks", `${region.id}.paths.json`), "utf8")) as {
        paths: string[];
        path_count: number;
      };
      const publicFile = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.gbz.json`), "utf8")) as {
        sv_path_count: number;
        thread_count: number;
        fragment_count: number;
        haplotype_sum: number;
        occupancy: { status: string; graph: string; core: number; shell: number; cloud: number; unassigned: number };
        sample_map: { status: string; n: number };
        haplotype_trace: { status: string; haplotype_sum: number; cohort_max: number };
      };
      const view = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.json`), "utf8")) as {
        path_count: number;
      };
      const threads = disk.paths.filter((name) => name.startsWith("thread_")).length;
      const fragments = disk.paths.filter((name) => name.includes("[") && !name.startsWith("GRCh38") && !name.startsWith("thread_")).length;
      expect(view.path_count).toBe(0);
      expect(publicFile.sv_path_count).toBe(0);
      expect(publicFile.thread_count).toBe(threads);
      expect(publicFile.fragment_count).toBe(fragments);
      expect(publicFile.thread_count).toBeGreaterThan(0);
      expect(disk.path_count).toBe(disk.paths.length);
      expect(disk.paths.some((name) => name.startsWith("thread_"))).toBe(true);
      expect(disk.paths.some((name) => /^HG\d|^NA\d/.test(name))).toBe(false);
      expect(publicFile.occupancy.status).toBe("compared");
      expect(publicFile.occupancy.graph).toBe("gbz-window");
      expect(publicFile.occupancy.core + publicFile.occupancy.shell + publicFile.occupancy.cloud + publicFile.occupancy.unassigned).toBeGreaterThan(0);
      expect(publicFile.sample_map.status).toBe("not_obtained");
      expect(publicFile.sample_map.n).toBe(0);
      expect(publicFile.haplotype_trace.cohort_max).toBe(summary.cohort_max);
      expect(publicFile.haplotype_sum).toBe(summary.windows[region.id].haplotype_sum);
      if (publicFile.haplotype_sum < summary.cohort_max / 2) {
        expect(publicFile.haplotype_trace.status).toBe("incomplete");
      } else {
        expect(publicFile.haplotype_trace.status).toBe("compared");
      }
    }
  });

  it("paints wave bubble alt share, not occupancy", () => {
    expect(columnAltShare(["000", "0x0", "..."], 1)).toEqual({ n: 2, alt: 1, share: 0.5 });
    expect(columnAltShare(["...", "uuu"], 0)).toBeNull();
    expect(waveFreqColor(0)).toBe("rgb(30, 58, 95)");
    expect(waveFreqColor(1)).toBe("rgb(227, 154, 86)");
    const tints = waveFreqTints(
      [
        { id: "b:a", members: ["n1", "n2"] },
        { id: "b:b", members: ["n3"] },
      ],
      { bubble_ids: ["b:a", "b:b"], bubble_calls: ["0x", "0x", "0x"] },
    );
    expect(tints?.n1).toBe(waveFreqColor(0));
    expect(tints?.n2).toBe(waveFreqColor(0));
    expect(tints?.n3).toBe(waveFreqColor(1));
    expect(waveFreqTints([{ id: "b:a", members: ["n1"] }], { bubble_ids: [], bubble_calls: [] })).toBeNull();
  });

  it("keeps GIAB high-conf public counts in lockstep when compared", () => {
    let disk: {
      status: string;
      windows: Record<string, { overlap_bp: number; window_bp: number }>;
      m1?: { n_in?: number; n_out?: number; coverage_m1_train?: boolean };
    };
    let publicFile: typeof disk;
    try {
      disk = JSON.parse(readFileSync(join(root, "results/human/giab_highconf.json"), "utf8"));
      publicFile = JSON.parse(readFileSync(join(root, "web/public/giab_highconf.json"), "utf8"));
    } catch {
      return;
    }
    expect(publicFile.status).toBe(disk.status);
    if (disk.status !== "compared") return;
    for (const region of extracted()) {
      if (!disk.windows[region.id]) continue;
      expect(publicFile.windows[region.id].overlap_bp).toBe(disk.windows[region.id].overlap_bp);
      expect(publicFile.windows[region.id].window_bp).toBe(disk.windows[region.id].window_bp);
    }
    expect(publicFile.m1?.n_in).toBe(disk.m1?.n_in);
    expect(publicFile.m1?.coverage_m1_train).toBe(disk.m1?.coverage_m1_train);
    const models = JSON.parse(readFileSync(join(root, "results/models.json"), "utf8")) as {
      gates?: { coverage_m1_train?: boolean };
    };
    const features = JSON.parse(readFileSync(join(root, "results/models/human_m1_features.json"), "utf8")) as {
      coverage_m1_train?: boolean;
    };
    expect(models.gates?.coverage_m1_train).toBe(Boolean(features.coverage_m1_train));
  });
});
