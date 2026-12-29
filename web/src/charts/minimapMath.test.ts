import { describe, expect, it } from "vitest";
import {
  bpFromX,
  clampRange,
  clampScale,
  MAX_SCALE,
  MIN_SCALE,
  panXToCenter,
  placeTip,
  pointInRect,
  viewportFromView,
  viewportRect,
  xFromBp,
} from "./minimapMath";

describe("clampScale", () => {
  it("clamps to the canvas scale band", () => {
    expect(clampScale(0)).toBe(MIN_SCALE);
    expect(clampScale(99)).toBe(MAX_SCALE);
    expect(clampScale(1.5)).toBe(1.5);
    expect(clampScale(Number.NaN)).toBe(MIN_SCALE);
  });
});

describe("clampRange", () => {
  it("keeps a window inside the region without shrinking it", () => {
    expect(clampRange(0, 100, 0, 1000)).toEqual({ start: 0, end: 100 });
    expect(clampRange(-50, 50, 0, 1000)).toEqual({ start: 0, end: 100 });
    expect(clampRange(980, 1100, 0, 1000)).toEqual({ start: 880, end: 1000 });
  });

  it("shrinks a window that is wider than the region", () => {
    expect(clampRange(-10, 5000, 100, 200)).toEqual({ start: 100, end: 200 });
  });

  it("treats non-finite values as the region start", () => {
    expect(clampRange(Number.NaN, Number.NaN, 10, 20)).toEqual({ start: 10, end: 20 });
  });
});

describe("minimap coordinates", () => {
  it("round-trips bp through x", () => {
    const width = 208;
    const bp = 32_010_000;
    const x = xFromBp(bp, 32_000_000, 32_100_000, width);
    expect(bpFromX(x, 32_000_000, 32_100_000, width)).toBeCloseTo(bp, 6);
  });

  it("clamps x to the region ends", () => {
    expect(bpFromX(-20, 0, 1000, 100)).toBe(0);
    expect(bpFromX(999, 0, 1000, 100)).toBe(1000);
  });

  it("builds a viewport rectangle at least 8px wide", () => {
    const rect = viewportRect(10, 12, 0, 1000, 200, 32);
    expect(rect.w).toBeGreaterThanOrEqual(8);
    expect(rect.y).toBe(2);
    expect(rect.h).toBe(28);
    expect(pointInRect(rect.x + 1, 8, rect)).toBe(true);
    expect(pointInRect(0, 8, rect)).toBe(false);
  });
});

describe("viewport from pan/scale", () => {
  it("inverts panXToCenter", () => {
    const pan = panXToCenter(500, 2, 400);
    const view = viewportFromView(pan, 2, 400);
    expect((view.start + view.end) / 2).toBeCloseTo(500);
    expect(view.end - view.start).toBeCloseTo(200);
  });
});

describe("placeTip", () => {
  it("sits to the right of the box when there is room", () => {
    const pos = placeTip({ x: 10, y: 20, w: 40, h: 18 }, 120, 60, 800, 400);
    expect(pos.left).toBe(58);
    expect(pos.top).toBe(20);
  });

  it("flips left when the right side would overflow", () => {
    const pos = placeTip({ x: 700, y: 20, w: 40, h: 18 }, 120, 60, 800, 400);
    expect(pos.left).toBe(700 - 120 - 8);
  });

  it("does not cover the hovered box", () => {
    const box = { x: 100, y: 100, w: 80, h: 18 };
    const pos = placeTip(box, 200, 80, 220, 140);
    const overlaps = pos.left < box.x + box.w && pos.left + 200 > box.x && pos.top < box.y + box.h && pos.top + 80 > box.y;
    expect(overlaps).toBe(false);
  });

  it("keeps a tall tip inside the view", () => {
    const box = { x: 40, y: 220, w: 48, h: 18 };
    const pos = placeTip(box, 260, 170, 740, 336);
    expect(pos.top).toBeGreaterThanOrEqual(8);
    expect(pos.top + 170).toBeLessThanOrEqual(336 - 8);
    expect(pos.left).toBeGreaterThanOrEqual(8);
    expect(pos.left + 260).toBeLessThanOrEqual(740 - 8);
  });
});
