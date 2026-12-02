import { describe, expect, it } from "vitest";
import { publicUrl } from "./asset";

describe("publicUrl", () => {
  it("keeps local fetches at the site root", () => {
    expect(publicUrl("/regions/c4.json")).toBe("/regions/c4.json");
    expect(publicUrl("models.json")).toBe("/models.json");
  });
});
