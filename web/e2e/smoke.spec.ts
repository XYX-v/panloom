import { expect, test } from "@playwright/test";

test.describe("shell", () => {
  test("cover is a single screen without the five-item site nav", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(String(error)));

    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toContainText("泛基因组图");
    await expect(page.locator(".hero").getByRole("link", { name: "开始试用" })).toBeVisible();
    await expect(page.locator(".hero").getByRole("link", { name: "跳过，直接看结果" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    for (const name of ["看图", "做补全", "看审计", "结果", "数据"]) {
      await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
    }
    await expect(page.locator("#task-graph")).toHaveCount(0);
    await expect(page.locator("#task-impute")).toHaveCount(0);
    await expect(page.locator("#task-audit")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("start trial and skip change the URL to real routes", async ({ page }) => {
    await page.goto("/");
    await page.locator(".hero").getByRole("link", { name: "开始试用" }).click();
    await expect(page).toHaveURL(/\/look(\?|$)/);
    await expect(page.getByText("任务 1 / 3")).toBeVisible();
    await expect(page.getByRole("link", { name: "跳过，直接看结果" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await page.getByRole("link", { name: "跳过，直接看结果" }).click();
    await expect(page).toHaveURL(/\/results(\?|$)/);
  });

  test("site nav is only on results, data, and after the trial ends", async ({ page }) => {
    await page.goto("/look");
    await expect(page.getByRole("navigation", { name: "站点" })).toHaveCount(0);
    await expect(page.getByText("任务 1 / 3")).toBeVisible();

    await page.goto("/results");
    const nav = page.getByRole("navigation", { name: "站点" });
    await expect(nav).toBeVisible();
    await expect(nav).toContainText("看图");
    await expect(nav).toContainText("做补全");
    await expect(nav).toContainText("看审计");
    await expect(nav).toContainText("结果");
    await expect(nav).toContainText("数据");
    await expect(nav.getByRole("link", { name: "结果" })).toHaveAttribute("aria-current", "page");

    await page.goto("/data");
    await expect(page.getByRole("navigation", { name: "站点" }).getByRole("link", { name: "数据" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await page.goto("/");
    await page.locator(".hero").getByRole("link", { name: "跳过，直接看结果" }).click();
    await expect(page).toHaveURL(/\/results(\?|$)/);
    await page.getByRole("navigation", { name: "站点" }).getByRole("link", { name: "看图" }).click();
    await expect(page).toHaveURL(/\/look(\?|$)/);
    await expect(page.getByRole("navigation", { name: "站点" })).toBeVisible();
    await expect(page.getByText("任务 1 / 3")).toHaveCount(0);
  });

  test("refreshing a task route keeps the explorer", async ({ page, request }) => {
    const response = await page.goto("/impute");
    expect(response?.ok()).toBeTruthy();
    await expect(page.locator("#task-impute .explorer__controls")).toBeVisible();
    await expect(page.getByText("任务 2 / 3")).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/impute(\?|$)/);
    await expect(page.locator("#task-impute .explorer__controls")).toBeVisible();
    const shell = await request.get("/404.html");
    expect(shell.ok()).toBeTruthy();
    expect(await shell.text()).toContain('id="root"');
  });

  test("task A region control is an explorer select", async ({ page }) => {
    await page.goto("/look");
    const select = page.locator("#task-graph select");
    await expect(select).toBeVisible();
    await select.selectOption("amy1");
    await expect(page).toHaveURL(/region=amy1/);
  });

  test("task B switches methods and updates the result line", async ({ page }) => {
    await page.goto("/impute");
    await expect(page.locator("#task-impute .result")).toContainText("注意力 v2");
    await page.locator("#task-impute").getByRole("radio", { name: "最近邻" }).click();
    await expect(page.locator("#task-impute .result")).toContainText("最近邻");
    await expect(page.locator("#task-impute .result")).toContainText("仍低于最近邻");
    await page.getByRole("button", { name: "CSV" }).click();
  });

  test("task C switching axis changes the comparison chart", async ({ page }) => {
    await page.goto("/audit");
    const svg = page.locator("#task-audit svg.bars");
    await expect(svg).toBeVisible();
    await expect(svg).toContainText("含频率");
    await page.locator("#task-audit").getByRole("radio", { name: "indel / SNV" }).click();
    await expect(svg).toContainText("indel GBDT");
    await expect(page.locator("#task-audit .result")).toContainText("自召回");
  });

  test("results explorer switches figures", async ({ page }) => {
    await page.goto("/results");
    await expect(page.locator("#results .result")).toContainText("稀有");
    await page.locator("#results").getByRole("button", { name: "M1 HG002 自召回" }).click();
    await expect(page.locator("#results .result")).toContainText("自召回");
  });

  test("data explorer previews JSON and lists endpoints", async ({ page }) => {
    await page.goto("/data");
    await expect(page.locator("#data .json-preview")).toContainText("regions");
    await page.locator("#data").getByRole("button", { name: "models/m2.json" }).click();
    await expect(page.locator("#data .json-preview")).toContainText("attention_v2");
  });

  test("language toggle switches the document language", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "切换为英文" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("pangenome graph");
    await expect(page.locator(".hero").getByRole("link", { name: "Let’s do it" })).toBeVisible();
    await expect(page).toHaveURL(/lang=en/);
  });

  test("theme toggle flips the colour scheme", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "切换明暗主题" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page).toHaveURL(/theme=dark/);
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
    await expect(page.locator(".hero").getByRole("link", { name: "开始试用" })).toBeVisible();
    await context.setOffline(false);
  });
});

test("desktop and mobile screenshots", async ({ page }) => {
  test.skip(!process.env.SCREENSHOT, "set SCREENSHOT=1 to write docs/screens");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.screenshot({ path: "../docs/screens/desktop-hero.png", fullPage: false });
  await page.goto("/look");
  await page.screenshot({ path: "../docs/screens/desktop-task-a.png", fullPage: false });
  await page.goto("/impute");
  await page.screenshot({ path: "../docs/screens/desktop-task-b.png", fullPage: false });
  await page.goto("/audit");
  await page.screenshot({ path: "../docs/screens/desktop-task-c.png", fullPage: false });
  await page.goto("/results");
  await page.screenshot({ path: "../docs/screens/desktop-results.png", fullPage: false });
  await page.goto("/data");
  await page.screenshot({ path: "../docs/screens/desktop-data.png", fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.screenshot({ path: "../docs/screens/mobile-hero.png", fullPage: false });
  await page.goto("/look");
  await page.screenshot({ path: "../docs/screens/mobile-task-a.png", fullPage: false });
});
