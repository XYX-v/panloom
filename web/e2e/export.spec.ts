import { expect, test } from "@playwright/test";
import { openRail } from "./helpers";

test("export-session exists and graph=sv still has about 35 nodes", async ({ page }) => {
  await page.goto("/");
  await openRail(page, "export");
  await expect(page.locator("[data-surface=export-session]").first()).toBeVisible();
  await page.goto("/?graph=sv");
  const bench = page.locator("[data-bench=workbench]");
  const canvas = page.locator("canvas.graph-canvas");
  await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
  await expect(bench).toHaveAttribute("data-graph-source", "sv");
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count"))).toBeGreaterThan(20);
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count"))).toBeLessThan(80);
});

test("export-session triggers a download", async ({ page }) => {
  await page.goto("/");
  await openRail(page, "export");
  await expect(page.locator("[data-surface=export-session]").first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.locator("[data-surface=export-session]").first().click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/panloom-|reproduce\.sh/);
});

test("api/regions.json C4 gbz.node_count is at least 1000", async ({ request }) => {
  const response = await request.get("/api/regions.json");
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as {
    regions: { id: string; gbz?: { node_count: number } }[];
  };
  const c4 = body.regions.find((item) => item.id === "c4");
  expect(c4?.gbz?.node_count ?? 0).toBeGreaterThanOrEqual(1000);
});
