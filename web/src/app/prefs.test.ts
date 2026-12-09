import { describe, expect, it } from "vitest";
import { defaultGraphKind, graphAsset } from "./prefs";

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
