import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ASSEMBLIES } from "./catalog";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("E. coli named genes", () => {
  it("keeps the public counts in lockstep with the downloaded accessions", () => {
    const full = JSON.parse(readFileSync(join(root, "results/ecoli/pangenome.json"), "utf8")) as {
      core: number;
      shell: number;
      cloud: number;
      named_gene_count: number;
      strains: { accession: string }[];
      genes: { name: string; present: boolean[]; class: string }[];
    };
    const view = JSON.parse(readFileSync(join(root, "web/public/regions/ecoli.json"), "utf8")) as {
      core: number;
      shell: number;
      cloud: number;
      named_gene_count: number;
      examples: { name: string; present: boolean[]; nodes?: string[]; status?: string[] }[];
      graph?: { minigraph: string; path_count: number; node_classes: { core: number; shell: number; cloud: number; unassigned?: number } };
    };
    expect(full.strains.map((item) => item.accession)).toEqual(ASSEMBLIES.map((item) => item.accession));
    expect(full.core + full.shell + full.cloud).toBe(full.named_gene_count);
    expect(view.core).toBe(full.core);
    expect(view.shell).toBe(full.shell);
    expect(view.cloud).toBe(full.cloud);
    expect(view.named_gene_count).toBe(full.named_gene_count);
    const stx = view.examples.find((item) => item.name === "stx2A");
    expect(stx).toBeTruthy();
    expect(stx!.present.filter(Boolean)).toHaveLength(1);
    expect(view).not.toHaveProperty("sequence");
    expect(view.graph?.path_count).toBe(ASSEMBLIES.length);
    expect(view.graph?.minigraph).toBe("0.21-r606");
    const classes = view.graph!.node_classes;
    expect(classes.core + classes.shell + classes.cloud + (classes.unassigned ?? 0)).toBeGreaterThan(0);
    expect(stx!.nodes?.length).toBeGreaterThan(0);
    const sakai = ASSEMBLIES.findIndex((item) => item.strain === "Sakai");
    expect(stx!.status?.[sakai]).toBe("mapped");
    expect(stx!.status?.filter((row) => row === "mapped")).toHaveLength(1);
  });

  it("keeps the public E. coli reconcile counts in lockstep with results", () => {
    const full = JSON.parse(readFileSync(join(root, "results/ecoli/reconcile.json"), "utf8")) as {
      status: string;
      totals: Record<string, number>;
      linear_snv_total: number;
    };
    const view = JSON.parse(readFileSync(join(root, "web/public/regions/ecoli.reconcile.json"), "utf8")) as {
      status: string;
      totals: Record<string, number>;
      records: unknown[];
      linear_snv_total: number;
    };
    const human = JSON.parse(readFileSync(join(root, "results/c4/reconcile.json"), "utf8")) as { status: string };
    expect(full.status).toBe("compared");
    expect(view.totals).toEqual(full.totals);
    expect(view.linear_snv_total).toBe(full.linear_snv_total);
    expect(full.linear_snv_total).toBeGreaterThan(0);
    expect(view.records.length).toBeGreaterThan(0);
    expect(Object.values(full.totals).reduce((sum, value) => sum + value, 0)).toBe(view.records.length);
    expect(human.status).toBe("compared");
  });

  it("keeps the gene-name growth curve in lockstep with the 18-strain pangenome", () => {
    const pangenome = JSON.parse(readFileSync(join(root, "results/ecoli/pangenome.json"), "utf8")) as {
      core: number;
      named_gene_count: number;
      strains: unknown[];
    };
    const growth = JSON.parse(readFileSync(join(root, "results/ecoli/growth.json"), "utf8")) as {
      series: { k: number; core_mean: number; pan_mean: number }[];
    };
    const publicFile = JSON.parse(readFileSync(join(root, "web/public/ecoli_growth.json"), "utf8")) as typeof growth;
    const last = growth.series[growth.series.length - 1];
    expect(publicFile).toEqual(growth);
    expect(last.k).toBe(pangenome.strains.length);
    expect(Math.round(last.core_mean)).toBe(pangenome.core);
    expect(Math.round(last.pan_mean)).toBe(pangenome.named_gene_count);
  });
});
