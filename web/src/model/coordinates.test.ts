import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { REGIONS } from "./catalog";
import type { LinkNode } from "./link";
import { locate, position, windowHalfOpen } from "./coordinates";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("reference coordinates", () => {
  it("stores the public window as 1-based inclusive and overlaps rGFA as half-open", () => {
    expect(windowHalfOpen(31980000, 32050000)).toEqual({ start0: 31979999, end0: 32050000 });
  });

  it("round-trips backbone bases on every extracted window", () => {
    for (const region of REGIONS.filter((item) => item.status === "extracted")) {
      const path = join(root, "web/public/regions", `${region.id}.json`);
      if (!existsSync(path)) continue;
      const view = JSON.parse(readFileSync(path, "utf8")) as {
        start: number;
        end: number;
        nodes: LinkNode[];
      };
      expect(view.start).toBe(region.start);
      expect(view.end).toBe(region.end);
      const first = locate(view.nodes, region.start);
      const last = locate(view.nodes, region.end);
      expect(first).toBeTruthy();
      expect(last).toBeTruthy();
      expect(position(view.nodes, first!.id, first!.offset)).toBe(region.start);
      expect(position(view.nodes, last!.id, last!.offset)).toBe(region.end);
      for (const node of view.nodes.filter((item) => item.backbone && item.so != null)) {
        expect(position(view.nodes, node.id, 0)).toBe(node.so! + 1);
        expect(locate(view.nodes, node.so! + 1)).toEqual({ id: node.id, offset: 0 });
      }
    }
  });
});
