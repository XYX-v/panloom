import { describe, expect, it } from "vitest";
import { bubbleForNode, bubbleMembers, DEMO_MS, DEMO_REGION, DEMO_STEPS, demoFocusId } from "./demo";

describe("demo play", () => {
  it("walks overview → chain → node on C4 at 1500ms", () => {
    expect(DEMO_REGION).toBe("c4");
    expect(DEMO_MS).toBe(1500);
    expect(DEMO_STEPS.map((step) => step.level)).toEqual(["overview", "chain", "node"]);
    expect(DEMO_STEPS.every((step) => step.region === "c4")).toBe(true);
  });

  it("maps a matrix bubble id onto graph node members", () => {
    expect(bubbleMembers("b:s349695")).toEqual(["s349695"]);
    expect(bubbleMembers("b:s352179.s352180")).toEqual(["s352179", "s352180"]);
    expect(bubbleForNode(["b:s349695", "b:s353635"], "s353635")).toBe("b:s353635");
    expect(demoFocusId(["s329760", "s349695"])).toBe("s349695");
  });
});
