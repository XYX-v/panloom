import { expect, test } from "@playwright/test";
import { openRail } from "./helpers";

test("C4 GBZ click a matrix column selects a numeric GBZ node", async ({ page }) => {
  await page.goto("/");
  const bench = page.locator("[data-bench=workbench]");
  const canvas = page.locator("canvas.graph-canvas");
  await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
  await expect(bench).toHaveAttribute("data-graph-source", "gbz");
  await expect(bench).toHaveAttribute("data-join", "pos");
  const col = page.locator("[data-surface=matrix-col]").first();
  await expect(col).toBeVisible();
  await col.click();
  await expect
    .poll(async () => bench.getAttribute("data-selected"), { timeout: 15_000 })
    .toMatch(/^\d+$/);
});

test("MHC-II GBZ opens with >=1000 nodes and a thread walk loads", async ({ page }) => {
  await page.goto("/?region=mhc-ii");
  const bench = page.locator("[data-bench=workbench]");
  const canvas = page.locator("canvas.graph-canvas");
  await expect.poll(async () => canvas.getAttribute("data-ready"), { timeout: 60_000 }).toBe("1");
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count")), { timeout: 60_000 }).toBeGreaterThanOrEqual(1000);
  await openRail(page, "haps");
  await expect(page.locator("[data-surface=thread-picker]")).toBeVisible();
  await page.locator("[data-surface=thread-row][data-thread=thread_0]").click();
  await expect(bench).toHaveAttribute("data-thread", "thread_0");
  await expect.poll(async () => Number(await bench.getAttribute("data-pathcount")), { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
  await expect(canvas).toHaveAttribute("data-path-source", "walks");
});

for (const region of ["amy1", "kir"] as const) {
  test(`${region} GBZ deferred sidecar thread walk loads`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/?region=${region}`);
    const bench = page.locator("[data-bench=workbench]");
    const canvas = page.locator("canvas.graph-canvas");
    await expect.poll(async () => canvas.getAttribute("data-ready"), { timeout: 90_000 }).toBe("1");
    await expect.poll(async () => Number(await bench.getAttribute("data-node-count")), { timeout: 90_000 }).toBeGreaterThanOrEqual(1000);
    await expect(page.locator("[data-surface=status]")).toContainText("SAMPLE not mapped");
    await openRail(page, "haps");
    await expect(page.locator("[data-surface=thread-picker]")).toBeVisible();
    await page.locator("[data-surface=thread-row][data-thread=thread_0]").click();
    await expect(bench).toHaveAttribute("data-thread", "thread_0");
    await expect.poll(async () => Number(await bench.getAttribute("data-pathcount")), { timeout: 90_000 }).toBeGreaterThanOrEqual(1);
    await expect(canvas).toHaveAttribute("data-path-source", "walks");
  });
}

test("AMY1 and KIR publish deferred walk sidecars", async ({ request }) => {
  for (const id of ["amy1", "kir"] as const) {
    const index = await request.get(`/regions/${id}.walks.json`);
    expect(index.ok()).toBeTruthy();
    const body = (await index.json()) as {
      walks: string;
      path_walks: number;
      named_sample_paths: number;
      sample_map: string;
    };
    expect(body.walks).toBe("deferred");
    expect(body.path_walks).toBeGreaterThan(0);
    expect(body.named_sample_paths).toBe(0);
    expect(body.sample_map).toBe("not_obtained");
    const paths = await request.get(`/regions/${id}.walks.paths.json`);
    expect(paths.ok()).toBeTruthy();
    const packed = (await paths.json()) as { path_walks: number; region_id: string };
    expect(packed.region_id).toBe(id);
    expect(packed.path_walks).toBe(body.path_walks);
  }
});

test("C4 default GBZ window, thread walk, and SV schematic toggle", async ({ page }) => {
  await page.goto("/");
  const bench = page.locator("[data-bench=workbench]");
  const canvas = page.locator("canvas.graph-canvas");
  await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
  await expect(bench).toHaveAttribute("data-graph-source", "gbz");
  await expect(canvas).toHaveAttribute("data-graph-source", "gbz");
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count"))).toBeGreaterThanOrEqual(1000);
  await expect.poll(async () => Number(await canvas.getAttribute("data-node-count"))).toBeGreaterThanOrEqual(1000);
  await expect(page.locator("[data-surface=status]")).toContainText("SAMPLE not mapped");
  await openRail(page, "haps");
  await expect(page.locator("[data-surface=thread-picker]")).toBeVisible();
  await page.locator("[data-surface=thread-row][data-thread=thread_0]").click();
  await expect(bench).toHaveAttribute("data-thread", "thread_0");
  await expect.poll(async () => Number(await bench.getAttribute("data-pathcount"))).toBeGreaterThanOrEqual(1);
  await expect(canvas).toHaveAttribute("data-path-source", "walks");

  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-surface=command-palette]")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/?graph=sv");
  await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
  await expect(bench).toHaveAttribute("data-graph-source", "sv");
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count"))).toBeGreaterThan(20);
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count"))).toBeLessThan(80);
  await expect(page.locator("[data-surface=status]")).toContainText("path_count 0");
});

test("failures tab is clickable and joins by pos", async ({ page }) => {
  await page.goto("/");
  const bench = page.locator("[data-bench=workbench]");
  const canvas = page.locator("canvas.graph-canvas");
  await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
  await page.getByRole("tab", { name: /失败/ }).click();
  const panel = page.locator("[data-surface=failures]");
  await expect(panel).toBeVisible();
  await expect.poll(async () => {
    const n = Number(await panel.getAttribute("data-n"));
    const rows = await page.locator("[data-surface=failure-row]").count();
    return Math.max(n, rows);
  }).toBeGreaterThanOrEqual(30);
  await expect(panel).toContainText(/n=\d+/);
  const row = page.locator("[data-surface=failure-row]").first();
  await expect(row).toBeVisible();
  await row.click();
  await expect.poll(async () => bench.getAttribute("data-selected") ?? "").not.toBe("");
});

test("five reconcile categories filter the bottom tab", async ({ page }) => {
  await page.goto("/");
  const bench = page.locator("[data-bench=workbench]");
  await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
  await openRail(page, "audit");
  for (const cat of ["match", "graph_only", "linear_only", "allele_mismatch", "incomparable"]) {
    await expect(page.locator(`[data-surface=reconcile-cat][data-cat=${cat}]`)).toBeVisible();
  }
  await page.locator("[data-surface=reconcile-cat][data-cat=allele_mismatch]").click();
  await expect(bench).toHaveAttribute("data-reconcile", "allele_mismatch");
  await expect(page.locator("[data-surface=reconcile-sites]")).toBeVisible();
  await page.locator("[data-surface=reconcile-cat][data-cat=incomparable]").click();
  await expect(bench).toHaveAttribute("data-reconcile", "incomparable");
  await expect(page.locator("[data-surface=reconcile-sites]")).toBeVisible();
});

test("gene track is visible and the status bar is not clinical", async ({ page }) => {
  await page.goto("/");
  await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
  await expect(page.locator("[data-surface=gene-track]")).toBeVisible();
  const status = page.locator("[data-surface=status]");
  await expect(status).toBeVisible();
  await expect(status).toContainText(/不能用于临床|not for clinical use/);
  await expect(status).toContainText("v1.12.1");
  await expect(status).toContainText("MIT");
  await expect(status).toContainText("SAMPLE not mapped");
});

test("imputed matrix marks predicted cells", async ({ page }) => {
  await page.goto("/?panel=impute&graph=sv");
  const bench = page.locator("[data-bench=workbench]");
  await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
  await openRail(page, "models");
  await page.getByRole("radio", { name: "含补全" }).click();
  await expect(bench).toHaveAttribute("data-view", "imputed");
  await expect(page.locator('[data-predicted="1"]').first()).toBeVisible();
  await expect(page.locator("[data-surface=matrix-cell][data-kind=obs]").first()).not.toHaveAttribute("data-predicted", "1");
});
