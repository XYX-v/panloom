import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { walksToViewGraph, type PackedWalks } from "./walks";
import {
  clusterHapRows,
  columnsCoveredByNode,
  geneTintsByCoord,
  hammingSampled,
  nodeCoveringPos,
  posFromColumnId,
  sampleColumnIndices,
} from "./join";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const PALETTE = ["#1d3f66", "#e5a50a", "#b13507"];

describe("pos ↔ node join", () => {
  const nodes = [
    { id: "100", length: 10, so: 31980000 },
    { id: "101", length: 5, so: 31980010 },
    { id: "102", length: 8, so: 31980015 },
    { id: "200", length: 4, so: null },
  ];

  it("selects the covering GBZ node, not an SV sNNNN id", () => {
    expect(nodeCoveringPos(nodes, 31980000)?.id).toBe("100");
    expect(nodeCoveringPos(nodes, 31980009)?.id).toBe("100");
    expect(nodeCoveringPos(nodes, 31980010)?.id).toBe("101");
    expect(nodeCoveringPos(nodes, 31980014)?.id).toBe("101");
    expect(nodeCoveringPos(nodes, 31980015)?.id).toBe("102");
    expect(nodeCoveringPos(nodes, 31979999)).toBeNull();
    expect(nodeCoveringPos(nodes, 31980023)).toBeNull();
  });

  it("prefers the shorter covering node when ranges nest", () => {
    const nested = [
      { id: "10", length: 100, so: 50 },
      { id: "11", length: 4, so: 60 },
    ];
    expect(nodeCoveringPos(nested, 61)?.id).toBe("11");
  });

  it("lists matrix columns whose pos falls in [so, so+length)", () => {
    const sites = [{ pos: 31980000 }, { pos: 31980009 }, { pos: 31980010 }, { pos: 31980020 }];
    expect(columnsCoveredByNode(sites, nodes[0])).toEqual([0, 1]);
    expect(columnsCoveredByNode(sites, nodes[1])).toEqual([2]);
    expect(columnsCoveredByNode(sites, nodes[3])).toEqual([]);
  });

  it("reads site pos from s:pos or a bubble id", () => {
    const sites = [{ pos: 31980027, bubble_ids: ["b:s349695"] }];
    expect(posFromColumnId("s:31980027")).toBe(31980027);
    expect(posFromColumnId("b:s349695", sites)).toBe(31980027);
    expect(posFromColumnId("nope", sites)).toBeNull();
  });

  it("joins a C4 GBZ backbone node to a real site pos", () => {
    const packed = JSON.parse(readFileSync(join(root, "web/public/regions/c4.walks.json"), "utf8")) as PackedWalks;
    const view = walksToViewGraph(packed);
    const backbone = view.nodes.filter((node) => node.backbone && node.so != null);
    expect(backbone.length).toBeGreaterThan(0);
    expect(Math.min(...backbone.map((node) => node.so!))).toBe(packed.start);
    const hit = nodeCoveringPos(view.nodes, 31980027);
    expect(hit).toBeTruthy();
    expect(hit!.id).toMatch(/^\d+$/);
    expect(hit!.so).not.toBeNull();
    expect(31980027).toBeGreaterThanOrEqual(hit!.so!);
    expect(31980027).toBeLessThan(hit!.so! + hit!.length);
  });
});

describe("gene tint by coordinates on GBZ ids", () => {
  it("paints GBZ nodes by pos overlap, not gene.backbone SV ids", () => {
    const nodes = [
      { id: "163285711", length: 40, so: 100 },
      { id: "163285712", length: 10, so: 140 },
      { id: "163285713", length: 20, so: 200 },
      { id: "s329760", length: 40, so: null },
    ];
    const genes = [
      { symbol: "C4A", start: 105, end: 145, backbone: ["s329760"] },
      { symbol: "CYP", start: 900, end: 910, backbone: ["s329760"] },
    ];
    const tints = geneTintsByCoord(nodes, genes, PALETTE);
    expect(tints["163285711"]).toBe(PALETTE[0]);
    expect(tints["163285712"]).toBe(PALETTE[0]);
    expect(tints["163285713"]).toBeUndefined();
    expect(tints.s329760).toBeUndefined();
  });
});

describe("cluster order deterministic", () => {
  it("samples up to 64 evenly spaced columns", () => {
    expect(sampleColumnIndices(10, 64)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(sampleColumnIndices(100, 64)).toHaveLength(64);
    expect(sampleColumnIndices(100, 64)[0]).toBe(0);
    expect(sampleColumnIndices(100, 64)).toEqual(sampleColumnIndices(100, 64));
  });

  it("sorts haplotypes by sampled Hamming vs the current hap, then id", () => {
    const rows = [
      { id: "HG002#2", observed: "xxxxx00000" },
      { id: "HG002#1", observed: "0000000000" },
      { id: "CHM13#1", observed: "xxxxx00000" },
      { id: "HG005#1", observed: "00000xxxxx" },
    ];
    const order = clusterHapRows(rows, "0000000000", 64).map((row) => row.id);
    expect(order).toEqual(["HG002#1", "CHM13#1", "HG002#2", "HG005#1"]);
    expect(clusterHapRows(rows, "0000000000", 64).map((row) => row.id)).toEqual(order);
    expect(hammingSampled("00000xxxxx", "0000000000", sampleColumnIndices(10))).toBe(5);
  });
});
