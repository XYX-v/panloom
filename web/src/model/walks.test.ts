import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packedRefNames, pickPackedBackboneName, unpackWalks, walksToViewGraph, type PackedWalks } from "./walks";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const toy: PackedWalks = {
  region_id: "toy",
  start: 100,
  end: 200,
  node_count: 3,
  edge_count: 2,
  path_count: 2,
  named_sample_paths: 0,
  index_width: 16,
  path_enc: "json",
  path_names: ["GRCh38#0#chr6:1-20", "thread_0"],
  path_off: [0, 3, 5],
  path_blob: [0, 1, 2, 0, 2],
  nodes: [
    { id: "n1", length: 10, occupancy: 2 },
    { id: "n2", length: 5, occupancy: 1 },
    { id: "n3", length: 7, occupancy: 2 },
  ],
  edges: [
    [0, 1],
    [1, 2],
  ],
};

describe("walks pack/unpack", () => {
  it("roundtrips a tiny packed fixture", () => {
    const unpacked = unpackWalks(toy);
    expect(unpacked.paths[0]).toEqual({ name: "GRCh38#0#chr6:1-20", nodes: ["n1", "n2", "n3"] });
    expect(unpacked.paths[1]).toEqual({ name: "thread_0", nodes: ["n1", "n3"] });
    const view = walksToViewGraph(toy);
    expect(view.node_count).toBe(3);
    expect(view.nodes[0]?.backbone).toBe(true);
    expect(view.nodes[0]?.x).toBe(100);
    expect(view.nodes[0]?.so).toBe(100);
    expect(view.nodes[1]?.so).toBe(110);
    expect(toy.named_sample_paths).toBe(0);
  });

  it("unpacks C4 packed walks with 1921 nodes and thread_0", () => {
    const packed = JSON.parse(readFileSync(join(root, "web/public/regions/c4.walks.json"), "utf8")) as PackedWalks;
    expect(packed.node_count).toBeGreaterThanOrEqual(1000);
    expect(packed.path_count).toBeGreaterThan(0);
    expect(packed.named_sample_paths).toBe(0);
    expect(packed.walks).toBe("obtained");
    const unpacked = unpackWalks(packed);
    const thread = unpacked.paths.find((path) => path.name === "thread_0");
    expect(thread?.nodes.length).toBeGreaterThan(0);
    expect(unpacked.nodes).toHaveLength(packed.node_count);
    const view = walksToViewGraph(packed);
    expect(view.nodes).toHaveLength(packed.node_count);
    const backbone = view.nodes.filter((node) => node.backbone);
    expect(backbone.length).toBeGreaterThan(0);
    expect(backbone.every((node) => node.so != null)).toBe(true);
    expect(Math.min(...backbone.map((node) => node.so!))).toBe(packed.start);
    expect(view.nodes.every((node) => node.so != null && node.so === node.x)).toBe(true);
    const chm = walksToViewGraph(packed, null, "CHM13");
    const forks = chm.nodes.filter((node) => !node.backbone);
    expect(forks.length).toBeGreaterThan(0);
    expect(forks.every((node) => node.so != null && node.so === node.x && node.backbone === false)).toBe(true);
    expect(view.path_count).toBe(packed.path_count);
  });

  it("names GRCh38 and CHM13 when both exist in packed path_names", () => {
    const both: PackedWalks = {
      ...toy,
      path_names: ["GRCh38#0#chr6:1-20", "CHM13#0#chr6:1-12", "thread_0"],
      path_off: [0, 3, 5, 7],
      path_blob: [0, 1, 2, 0, 2, 0, 1],
      path_count: 3,
    };
    expect(packedRefNames(both.path_names ?? []).both).toBe(true);
    expect(pickPackedBackboneName(both)).toContain("GRCh38");
    expect(pickPackedBackboneName(both, null, "CHM13")).toContain("CHM13");
    const view = walksToViewGraph(both, null, "CHM13");
    expect(view.nodes.find((node) => node.id === "n1")?.backbone).toBe(true);
  });
});
