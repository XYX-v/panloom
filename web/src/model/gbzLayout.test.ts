import { describe, expect, it } from "vitest";
import { layoutGbz, pickBackbonePath } from "./gbzLayout";

const nodes = [
  { id: "n1", length: 10 },
  { id: "n2", length: 5 },
  { id: "n3", length: 8 },
  { id: "n4", length: 3 },
  { id: "n5", length: 4 },
];

const edges = [
  { from: "n1", to: "n2" },
  { from: "n2", to: "n3" },
  { from: "n2", to: "n4" },
  { from: "n4", to: "n5" },
];

const paths = [
  { name: "GRCh38#0#chr6:1-23", nodes: ["n1", "n2", "n3"] },
  { name: "thread_0", nodes: ["n1", "n4", "n5"] },
];

describe("gbzLayout", () => {
  it("picks a GRCh38 path before CHM13 or the longest thread", () => {
    expect(pickBackbonePath(paths)?.name).toBe("GRCh38#0#chr6:1-23");
    expect(
      pickBackbonePath([
        { name: "thread_0", nodes: ["n1", "n2", "n3", "n4"] },
        { name: "CHM13#0#chr6:1-2", nodes: ["n1"] },
      ])?.name,
    ).toBe("CHM13#0#chr6:1-2");
  });

  it("places a 5-node toy graph by cumulative backbone length and hop y", () => {
    const placed = layoutGbz(nodes, edges, paths, 0);
    const byId = Object.fromEntries(placed.map((node) => [node.id, node]));
    expect(placed).toHaveLength(5);
    expect(byId.n1).toMatchObject({ x: 0, y: 0, backbone: true, so: 0 });
    expect(byId.n2).toMatchObject({ x: 10, y: 0, backbone: true, so: 10 });
    expect(byId.n3).toMatchObject({ x: 15, y: 0, backbone: true, so: 15 });
    expect(byId.n4?.so).not.toBeNull();
    expect(byId.n4?.so).toBe(byId.n4?.x);
    expect(byId.n4?.backbone).toBe(false);
    expect(byId.n5?.so).not.toBeNull();
    expect(byId.n5?.so).toBe(byId.n5?.x);
    expect(byId.n5?.backbone).toBe(false);
    expect(byId.n4?.y).toBe(1);
    expect(byId.n5?.y).toBe(2);
    expect(byId.n4?.x).toBeCloseTo(10, 5);
    expect(byId.n5?.x).toBeCloseTo(10, 5);
  });

  it("can prefer a CHM13 path as the layout backbone", () => {
    const chm = [
      { name: "GRCh38#0#chr6:1-23", nodes: ["n1", "n2", "n3"] },
      { name: "CHM13#0#chr6:1-18", nodes: ["n1", "n4", "n5"] },
    ];
    expect(pickBackbonePath(chm)?.name).toBe("GRCh38#0#chr6:1-23");
    expect(pickBackbonePath(chm, "CHM13")?.name).toBe("CHM13#0#chr6:1-18");
    const placed = layoutGbz(nodes, edges, chm, 0, "CHM13");
    const byId = Object.fromEntries(placed.map((node) => [node.id, node]));
    expect(byId.n1).toMatchObject({ backbone: true, so: 0 });
    expect(byId.n4).toMatchObject({ backbone: true, so: 10 });
    expect(byId.n2?.backbone).toBe(false);
    expect(byId.n2?.so).toBe(byId.n2?.x);
  });
});
