import { describe, expect, it } from "vitest";
import { easeZoom, fitView, lerpView, ZOOM_MS } from "./viewMotion";

describe("canvas view motion", () => {
  it("uses Auspice zoom duration", () => {
    expect(ZOOM_MS).toBe(250);
  });

  it("eases cubic-bezier(0, 0, 0.25, 1)", () => {
    expect(easeZoom(0)).toBe(0);
    expect(easeZoom(1)).toBe(1);
    expect(easeZoom(0.5)).toBeGreaterThan(0.7);
    expect(easeZoom(0.25)).toBeGreaterThan(easeZoom(0.1));
  });

  it("lerps pan and scale", () => {
    const mid = lerpView(
      { panX: 0, panY: 0, scaleX: 1, scaleY: 8 },
      { panX: 10, panY: 20, scaleX: 3, scaleY: 16 },
      0.5,
    );
    expect(mid.panX).toBe(5);
    expect(mid.panY).toBe(10);
    expect(mid.scaleX).toBe(2);
    expect(mid.scaleY).toBe(12);
  });

  it("fits a window into the parent size", () => {
    const view = fitView(0, 1000, 3, 1048, 148);
    expect(view.scaleX).toBeCloseTo(1);
    expect(view.panX).toBeCloseTo(24);
    expect(view.panY).toBe(16);
    expect(view.scaleY).toBeCloseTo(104 / 4.2, 5);
  });

  it("spreads lanes to fill a tall canvas", () => {
    const view = fitView(0, 1000, 3, 1048, 520);
    expect(view.scaleY).toBeGreaterThan(80);
    expect(view.panY).toBe(16);
  });
});
