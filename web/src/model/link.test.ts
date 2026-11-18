import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { backboneColumns, linkNode, type LinkNode } from "./link";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("C4 selection stays on one node", () => {
  const graph = JSON.parse(readFileSync(join(root, "web/public/regions/c4.json"), "utf8")) as {
    path_count: number;
    nodes: LinkNode[];
  };

  it("gives every reference segment the same column on the matrix and the same interval on the track", () => {
    expect(graph.path_count).toBe(0);
    const columns = backboneColumns(graph.nodes);
    expect(columns.length).toBeGreaterThan(0);
    columns.forEach((node, index) => {
      const link = linkNode(graph.nodes, node.id);
      expect(link).toMatchObject({
        id: node.id,
        backbone: true,
        matrixColumn: index,
        trackStart: node.so,
        trackEnd: (node.so ?? 0) + node.length,
      });
    });
    for (let index = 1; index < columns.length; index += 1) {
      expect(columns[index - 1].so! + columns[index - 1].length).toBe(columns[index].so);
    }
  });

  it("does not invent a matrix cell or a track interval for a segment off the reference", () => {
    const alt = graph.nodes.find((node) => !node.backbone);
    expect(alt).toBeTruthy();
    expect(linkNode(graph.nodes, alt!.id)).toMatchObject({
      id: alt!.id,
      backbone: false,
      matrixColumn: null,
      trackStart: null,
      trackEnd: null,
    });
    expect(linkNode(graph.nodes, "missing")).toBeNull();
  });
});
