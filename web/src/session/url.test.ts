import { describe, expect, it } from "vitest";
import { applySessionToSearch, sessionDefaults, usingGbzOf } from "./url";

describe("session URL", () => {
  it("writes core keys and omits default GBZ occupancy colour", () => {
    const { next, changed } = applySessionToSearch(sessionDefaults(), new URLSearchParams());
    expect(changed).toBe(true);
    expect(next.get("region")).toBe("c4");
    expect(next.get("method")).toBe("attention_v2");
    expect(next.get("graph")).toBeNull();
    expect(next.get("color")).toBeNull();
    expect(next.get("ref")).toBeNull();
    expect(next.get("layout")).toBeNull();
    expect(next.get("inspect")).toBe("node");
  });

  it("keeps graph=sv when the SV schematic is the session graph", () => {
    const state = { ...sessionDefaults(), graph: "sv" as const };
    const { next } = applySessionToSearch(state, new URLSearchParams());
    expect(next.get("graph")).toBe("sv");
    expect(usingGbzOf("c4", "sv")).toBe(false);
  });

  it("writes hap and CHM13 ref only when set", () => {
    const state = { ...sessionDefaults(), hap: "HG002#1", ref: "CHM13" as const };
    const { next } = applySessionToSearch(state, new URLSearchParams());
    expect(next.get("hap")).toBe("HG002#1");
    expect(next.get("ref")).toBe("CHM13");
  });

  it("is a no-op when the search already matches", () => {
    const first = applySessionToSearch(sessionDefaults(), new URLSearchParams());
    const second = applySessionToSearch(sessionDefaults(), first.next);
    expect(second.changed).toBe(false);
  });
});
