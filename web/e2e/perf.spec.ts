import { expect, test } from "@playwright/test";
import { machineConfig, openC4, writeResult } from "./helpers";

test("F2 first paint and zoom fps", async ({ page }) => {
  await openC4(page);
  const firstPaintMs = await page.evaluate(() => window.__panloomFirstPaint ?? null);
  expect(firstPaintMs).not.toBeNull();
  const zoom = await page.evaluate(async () => {
    const canvas = document.querySelector("[data-surface=graph]") as HTMLCanvasElement | null;
    if (!canvas) return { fps: 0, frames: 0, elapsed: 0, mean_draw_ms: 0 };
    window.__panloomDraws = [];
    const start = performance.now();
    let frames = 0;
    await new Promise<void>((resolve) => {
      const tick = () => {
        canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: frames % 2 ? 90 : -90, bubbles: true, cancelable: true }));
        frames += 1;
        if (frames < 45) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    const elapsed = performance.now() - start;
    const draws = window.__panloomDraws ?? [];
    const meanDraw = draws.length ? draws.reduce((sum, item) => sum + item, 0) / draws.length : elapsed / frames;
    return {
      fps: (frames / elapsed) * 1000,
      frames,
      elapsed,
      mean_draw_ms: meanDraw,
    };
  });
  const payload = {
    generated_by: "web/e2e/perf.spec.ts",
    url: "http://127.0.0.1:5192/?region=c4",
    region: "c4",
    first_paint_ms: firstPaintMs,
    first_paint_budget_ms: 3000,
    zoom_fps: zoom.fps,
    zoom_fps_budget: 30,
    zoom_frames: zoom.frames,
    zoom_elapsed_ms: zoom.elapsed,
    mean_draw_ms: zoom.mean_draw_ms,
    machine: machineConfig(),
  };
  writeResult("perf.json", payload);
  expect(firstPaintMs!).toBeLessThanOrEqual(3000);
  expect(zoom.fps).toBeGreaterThanOrEqual(30);
});
