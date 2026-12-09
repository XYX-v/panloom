import { describe, expect, it } from "vitest";
import { defaultGraphKind, graphAsset, isZoomLevel } from "./prefs";

describe("graphAsset", () => {
  it("defaults C4 to the packed GBZ walks slice", () => {
    expect(defaultGraphKind("c4")).toBe("gbz");
    expect(graphAsset("c4")).toBe("regions/c4.walks.json");
    expect(graphAsset("c4", "gbz")).toBe("regions/c4.walks.json");
    expect(graphAsset("c4", "sv")).toBe("regions/c4.json");
  });

  it("keeps E. coli on the GAF graph", () => {
    expect(graphAsset("ecoli")).toBe("regions/ecoli.graph.json");
    expect(graphAsset("ecoli", "gbz")).toBe("regions/ecoli.graph.json");
  });
});

describe("zoom levels", () => {
  it("accepts overview, chain, bubble, and node", () => {
    expect(isZoomLevel("overview")).toBe(true);
    expect(isZoomLevel("chain")).toBe(true);
    expect(isZoomLevel("bubble")).toBe(true);
    expect(isZoomLevel("node")).toBe(true);
    expect(isZoomLevel("base")).toBe(false);
  });
});
