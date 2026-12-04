import { expect, test } from "@playwright/test";

test.describe("shell", () => {
  test("renders hero, three tasks and science chapters without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(String(error)));

    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toContainText("泛基因组图");
    await expect(page.getByRole("link", { name: "开始试用" })).toBeVisible();
    await expect(page.getByRole("link", { name: "跳过，直接看结果" })).toBeVisible();
    for (const id of ["#task-graph", "#task-impute", "#task-audit", "#results-m2", "#api"]) {
      await expect(page.locator(id)).toHaveCount(1);
    }
    await expect(page.getByRole("navigation", { name: "试用任务" })).toContainText("看图");
    await expect(page.getByRole("navigation", { name: "试用任务" })).toContainText("做补全");
    await expect(page.getByRole("navigation", { name: "试用任务" })).toContainText("看审计");
    expect(errors).toEqual([]);
  });

  test("start trial and skip jump to the right anchors", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "开始试用" }).click();
    await expect(page).toHaveURL(/#task-graph/);
    await page.getByRole("link", { name: "跳过，直接看结果" }).click();
    await expect(page).toHaveURL(/#results-m2/);
  });

  test("task B switches methods and updates the result line", async ({ page }) => {
    await page.goto("/");
    await page.locator("#task-impute").scrollIntoViewIfNeeded();
    await expect(page.locator("#task-impute .result")).toContainText("注意力 v2");
    await page.getByRole("radio", { name: "最近邻" }).click();
    await expect(page.locator("#task-impute .result")).toContainText("最近邻");
    await page.getByRole("button", { name: "CSV" }).click();
  });

  test("task C toggling frequency changes the AUROC readout", async ({ page }) => {
    await page.goto("/");
    await page.locator("#task-audit").scrollIntoViewIfNeeded();
    const score = page.locator("#task-audit .score strong");
    await expect(score).not.toHaveText("—");
    const withFreq = await score.textContent();
    await page.getByRole("checkbox").click();
    await expect(score).not.toHaveText(withFreq ?? "");
  });

  test("language toggle switches the document language", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "切换为英文" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Weaving pangenome");
    await expect(page.getByRole("link", { name: "Let’s do it" })).toBeVisible();
  });

  test("theme toggle flips the colour scheme", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "切换明暗主题" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("serves the static OpenAPI and demo JSON", async ({ request }) => {
    const openapi = await request.get("/api/openapi.yaml");
    expect(openapi.ok()).toBeTruthy();
    expect(await openapi.text()).toContain("PanLoom static read-only API");
    const m2 = await request.get("/api/models/m2.json");
    expect(m2.ok()).toBeTruthy();
    const body = (await m2.json()) as { deployed_on_figure: string; pooled: { attention_v2: number; nn: number } };
    expect(body.deployed_on_figure).toBe("attention_v2");
    expect(body.pooled.attention_v2).toBeGreaterThan(body.pooled.nn);
  });

  test("ships a valid web app manifest", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBeTruthy();
    const response = await request.get(href as string);
    expect(response.ok()).toBeTruthy();
    const manifest = (await response.json()) as {
      name: string;
      icons: { sizes: string; purpose?: string }[];
      display: string;
      start_url: string;
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBeTruthy();
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  test("serves the shell offline once the worker has cached it", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 30_000,
    });
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const keys = await caches.keys();
            if (!keys.length) return -1;
            const cache = await caches.open(keys[0]);
            const entries = await cache.keys();
            const hasShell = entries.some((request) => new URL(request.url).pathname.endsWith("/index.html"));
            return hasShell ? entries.length : -1;
          }),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(50);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("泛基因组图");
    await expect(page.locator("#task-graph")).toHaveCount(1);
    await context.setOffline(false);
  });
});

test("desktop and mobile screenshots", async ({ page }) => {
  test.skip(!process.env.SCREENSHOT, "set SCREENSHOT=1 to write docs/screens");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.screenshot({ path: "../docs/screens/desktop-hero.png", fullPage: false });
  await page.locator("#task-impute").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "../docs/screens/desktop-task-b.png", fullPage: false });
  await page.locator("#task-audit").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "../docs/screens/desktop-task-c.png", fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.screenshot({ path: "../docs/screens/mobile-hero.png", fullPage: false });
});
