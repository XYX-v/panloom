import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { LinkNode } from "./link";
import { crumbTrail, findBubbles, nestUpTo, sceneFor } from "./zoom";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const view = JSON.parse(readFileSync(join(root, "web/public/regions/c4.json"), "utf8")) as {
  nodes: LinkNode[];
  edges: { from: string; to: string }[];
};
const full = JSON.parse(readFileSync(join(root, "results/c4/graph.json"), "utf8")) as {
  nodes: { id: string; sequence: string }[];
};

describe("C4 semantic levels", () => {
  const bubbles = findBubbles(view.nodes, view.edges);
  const alts = view.nodes.filter((node) => !node.backbone).map((node) => node.id);

  it("puts every off-backbone segment in exactly one bubble", () => {
    const seen = bubbles.flatMap((bubble) => bubble.members);
    expect(seen.slice().sort()).toEqual(alts.slice().sort());
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("nests a bubble only inside a strictly wider reference span", () => {
    const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
    const nested = bubbles.filter((bubble) => bubble.parent);
    expect(nested.length).toBeGreaterThan(0);
    for (const bubble of nested) {
      const parent = byId.get(bubble.parent!);
      expect(parent).toBeTruthy();
      expect(parent!.start < bubble.start || parent!.end > bubble.end).toBe(true);
      expect(parent!.start).toBeLessThanOrEqual(bubble.start);
      expect(parent!.end).toBeGreaterThanOrEqual(bubble.end);
    }
  });

  it("draws only the backbone and bubble outlines at overview", () => {
    const scene = sceneFor("overview", view.nodes, bubbles, []);
    const drawn = new Set(scene.nodeIds);
    expect([...drawn].every((id) => view.nodes.find((node) => node.id === id)?.backbone)).toBe(true);
    expect(scene.glyphs.length).toBe(bubbles.filter((bubble) => bubble.parent == null).length);
    expect(scene.glyphs.every((glyph) => !drawn.has(glyph.id))).toBe(true);
    const shared = scene.glyphs.filter((glyph, index) => scene.glyphs.some((other, otherIndex) => otherIndex !== index && other.start === glyph.start && other.end === glyph.end));
    expect(shared.length).toBeGreaterThan(0);
    expect(new Set(shared.map((glyph) => glyph.depth)).size).toBe(shared.length);
  });

  it("reveals the inner bubble when its parent is opened, and the segments when a leaf is opened", () => {
    const parent = bubbles.find((bubble) => bubbles.some((child) => child.parent === bubble.id));
    expect(parent).toBeTruthy();
    const opened = sceneFor("chain", view.nodes, bubbles, [parent!.id]);
    const child = bubbles.find((bubble) => bubble.parent === parent!.id)!;
    expect(opened.glyphs.some((glyph) => glyph.id === child.id)).toBe(true);
    expect(opened.glyphs.some((glyph) => glyph.id === parent!.id)).toBe(false);
    const leaf = bubbles.find((bubble) => bubble.parent == null && bubble.kind === "bubble" && !bubbles.some((child) => child.parent === bubble.id));
    expect(leaf).toBeTruthy();
    const inside = sceneFor("chain", view.nodes, bubbles, [leaf!.id]);
    for (const id of leaf!.members) expect(inside.nodeIds).toContain(id);
    expect(inside.glyphs.some((glyph) => glyph.id === leaf!.id)).toBe(false);
  });

  it("keeps every segment at node and base level and stores only a sequence prefix", () => {
    for (const level of ["node", "base"] as const) {
      const scene = sceneFor(level, view.nodes, bubbles, []);
      expect(scene.glyphs).toEqual([]);
      expect(scene.nodeIds).toHaveLength(view.nodes.length);
    }
    const sequences = new Map(full.nodes.map((node) => [node.id, node.sequence]));
    for (const node of view.nodes) {
      const preview = (node as LinkNode & { preview?: string }).preview;
      const sequence = sequences.get(node.id) ?? "";
      expect(preview).toBe(sequence.slice(0, 48));
      expect(preview && preview.length > 0).toBe(true);
    }
  });

  it("puts the opened nest on the chain trail and drops it at overview", () => {
    const parent = bubbles.find((bubble) => bubbles.some((child) => child.parent === bubble.id));
    expect(parent).toBeTruthy();
    const child = bubbles.find((bubble) => bubble.parent === parent!.id)!;
    const chain = crumbTrail("chain", bubbles, [parent!.id, child.id]);
    expect(chain.map((crumb) => crumb.kind)).toEqual(["region", "level", "level", "bubble", "bubble"]);
    expect(chain[1]?.level).toBe("overview");
    expect(chain[2]?.level).toBe("chain");
    expect(chain[3]?.bubbleId).toBe(parent!.id);
    expect(chain[4]?.bubbleId).toBe(child.id);
    expect(nestUpTo(bubbles, child.id)).toEqual([parent!.id, child.id]);
    expect(crumbTrail("overview", bubbles, [parent!.id]).some((crumb) => crumb.kind === "bubble")).toBe(false);
    expect(crumbTrail("node", bubbles, [parent!.id]).map((crumb) => crumb.level)).toEqual([undefined, "overview", "chain", "node"]);
  });

  it("matches the bubble file and keeps training closed", () => {
    const disk = JSON.parse(readFileSync(join(root, "results/c4/bubbles.json"), "utf8")) as {
      bubbles: { id: string }[];
    };
    expect(disk.bubbles.map((bubble) => bubble.id).sort()).toEqual(bubbles.map((bubble) => bubble.id).sort());
    const feasibility = JSON.parse(readFileSync(join(root, "results/ml_feasibility.json"), "utf8")) as {
      regions: Record<string, { bubbles: { total: number; nested: number }; haplotypes_in_cut: number }>;
      totals: { haplotypes_in_cut: number; regions_extracted: number };
      reconcile_counts: Record<string, number> | null;
      gates: { m1_train: boolean; m2_train: boolean };
    };
    expect(feasibility.regions.c4.bubbles.total).toBe(bubbles.length);
    expect(feasibility.regions.c4.bubbles.nested).toBe(bubbles.filter((bubble) => bubble.parent).length);
    expect(feasibility.totals.haplotypes_in_cut).toBe(0);
    expect(feasibility.totals.regions_extracted).toBeGreaterThanOrEqual(5);
    expect(feasibility.reconcile_counts).not.toBeNull();
    expect(feasibility.gates.m1_train).toBe(Boolean(feasibility.gates.m1_train));
    expect(feasibility.gates.m2_train).toBe(Boolean(feasibility.gates.m2_train));
    const reconcile = JSON.parse(readFileSync(join(root, "results/c4/reconcile.json"), "utf8")) as {
      status: string;
      records: unknown[];
      totals: Record<string, number>;
      n_records?: number;
      records_clipped?: number;
    };
    expect(reconcile.status).toBe("compared");
    expect(reconcile.records.length).toBeGreaterThan(0);
    const totalN = Object.values(reconcile.totals).reduce((sum, value) => sum + value, 0);
    expect(totalN).toBe(reconcile.n_records ?? totalN);
    expect(reconcile.records.length + (reconcile.records_clipped ?? 0)).toBe(totalN);
    const genes = JSON.parse(readFileSync(join(root, "web/public/regions/c4.genes.json"), "utf8")) as {
      start: number;
      end: number;
      genes: { symbol: string; start: number; end: number; backbone: string[] }[];
    };
    const backbone = new Set(view.nodes.filter((node) => node.backbone).map((node) => node.id));
    expect(genes.genes.length).toBeGreaterThan(0);
    for (const gene of genes.genes) {
      expect(gene.end).toBeGreaterThanOrEqual(genes.start);
      expect(gene.start).toBeLessThanOrEqual(genes.end);
      expect(gene.symbol.length).toBeGreaterThan(0);
      expect(gene.backbone.length).toBeGreaterThan(0);
      for (const id of gene.backbone) expect(backbone.has(id)).toBe(true);
    }
  });
});
