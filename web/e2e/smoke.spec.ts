import { expect, test } from "@playwright/test";

test.describe("workbench", () => {
  test("home is a fullscreen workbench, not an article cover", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(String(error)));

    await page.goto("/");
    await expect(page.locator("[data-bench=workbench]")).toBeVisible();
    await expect(page.locator(".bench__side")).toBeVisible();
    await expect(page.locator(".bench__main")).toBeVisible();
    await expect(page.locator(".bench__bottom")).toBeVisible();
    await expect(page.getByRole("button", { name: "PLAY", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "RESET", exact: true })).toBeVisible();
    await expect(page.locator(".hero")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "开始试用" })).toHaveCount(0);
    const canvas = page.locator("canvas.graph-canvas");
    await expect(canvas).toBeVisible();
    await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-graph-source", "gbz");
    await expect.poll(async () => Number(await page.locator("[data-bench=workbench]").getAttribute("data-node-count"))).toBeGreaterThanOrEqual(1000);
    expect(errors.filter((item) => !item.includes("favicon"))).toEqual([]);
  });

  test("left column exposes region, colour, zoom, methods, audit, download", async ({ page }) => {
    await page.goto("/");
    const side = page.locator(".bench__side");
    await expect(side.getByRole("combobox")).toBeVisible();
    await side.getByRole("combobox").selectOption("amy1");
    await expect(page).toHaveURL(/region=amy1/);
    await expect(side.getByRole("radio", { name: "主干" })).toBeVisible();
    await expect(side.getByRole("radio", { name: "总览" })).toBeVisible();
    await expect(side.getByRole("radio", { name: "注意力 v2" })).toBeVisible();
    await expect(side.getByRole("radio", { name: "队列频率" })).toBeVisible();
    await expect(side.getByRole("button", { name: "PNG" })).toBeVisible();
    await expect(side.getByRole("button", { name: "CSV" })).toBeVisible();
  });

  test("PLAY walks overview to chain and RESET returns", async ({ page }) => {
    await page.goto("/");
    await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-level", "overview");
    await page.getByRole("button", { name: "PLAY" }).click();
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-playing", "1");
    await expect
      .poll(async () => page.locator("[data-bench=workbench]").getAttribute("data-level"), { timeout: 4000 })
      .toBe("chain");
    await page.getByRole("button", { name: "RESET", exact: true }).click();
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-playing", "0");
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-level", "overview");
  });

  test("graph and matrix stay linked on a column click", async ({ page }) => {
    await page.goto("/?panel=impute&graph=sv");
    await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
    const col = page.locator("[data-surface=matrix-col]").first();
    await expect(col).toBeVisible();
    const bubble = await col.getAttribute("data-bubble");
    await col.click();
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-bubble", bubble ?? "");
    await expect(page.locator("[data-bench=workbench]")).not.toHaveAttribute("data-selected", "");
  });

  test("C4 case: click node, two haplotype paths, impute cell, view toggle, export", async ({ page }) => {
    await page.goto("/?graph=sv");
    const bench = page.locator("[data-bench=workbench]");
    const canvas = page.locator("canvas.graph-canvas");
    await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
    await expect(bench).toHaveAttribute("data-graph-source", "sv");
    await page.getByRole("button", { name: "案例" }).click();
    await expect(page.locator("[data-surface=task-bar]")).toBeVisible();
    await expect(page.locator("[data-surface=task-now]")).toContainText("现在请：点图上的一个分叉");
    const tools = page.locator("[data-surface=graph-tools]");
    await expect(tools).toBeVisible();

    await expect.poll(async () => canvas.getAttribute("data-sample-id")).toBeTruthy();
    const sampleId = (await canvas.getAttribute("data-sample-id")) ?? "";
    const sampleX = Number(await canvas.getAttribute("data-sample-x"));
    const sampleY = Number(await canvas.getAttribute("data-sample-y"));
    const toolBox = await tools.boundingBox();
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    expect(toolBox).toBeTruthy();
    expect((toolBox?.y ?? 0) + (toolBox?.height ?? 0)).toBeLessThanOrEqual((box?.y ?? 0) + 1);
    await page.mouse.click((box?.x ?? 0) + sampleX, (box?.y ?? 0) + sampleY);
    await expect(bench).toHaveAttribute("data-selected", sampleId);
    await expect(page.locator(".bench__detail h2")).toHaveText(sampleId);
    await expect(bench).not.toHaveAttribute("data-bubble", "");
    await expect(page.locator("[data-surface=track-bubble].is-on, [data-surface=matrix-col][aria-pressed=true]").first()).toBeVisible();
    await expect(page.locator("[data-step=fork]")).toHaveClass(/is-done/);

    await expect.poll(async () => Number(await bench.getAttribute("data-hap-total"))).toBeGreaterThanOrEqual(100);
    await expect
      .poll(async () => {
        const sites = Number(await bench.getAttribute("data-site-total"));
        const cols = await page.locator("[data-surface=matrix-col]").count();
        return Math.max(sites, cols);
      })
      .toBeGreaterThanOrEqual(100);
    await page.locator("[data-surface=hap-chip][data-chip=HG002]").click();
    const haps = page.locator("[data-surface=matrix-hap]");
    await expect(haps.first()).toBeVisible();
    await expect.poll(async () => haps.count()).toBeGreaterThan(1);
    await haps.nth(0).click();
    await expect(bench).toHaveAttribute("data-hap", "HG002#1");
    await expect.poll(async () => bench.getAttribute("data-paths")).toContain("HG002#1");
    await expect.poll(async () => Number(await bench.getAttribute("data-pathcount"))).toBeGreaterThan(0);
    await haps.nth(1).click();
    await expect(bench).toHaveAttribute("data-hap2", "HG002#2");
    await expect.poll(async () => bench.getAttribute("data-paths")).toContain("HG002#2");
    await expect(page.locator("[data-step=compare]")).toHaveClass(/is-done/);

    await page.getByRole("radio", { name: "含补全" }).click();
    await expect(bench).toHaveAttribute("data-view", "imputed");
    const pred = page.locator("[data-surface=matrix-cell][data-kind=pred]").first();
    await expect(pred).toBeVisible();
    const before = await page.locator("[data-surface=matrix-cell]").allTextContents();
    await pred.click();
    await expect(bench).not.toHaveAttribute("data-filled", "0");
    await expect(page.locator("[data-step=impute]")).toHaveClass(/is-done/);
    await page.getByRole("radio", { name: "仅观测" }).click();
    await expect(bench).toHaveAttribute("data-view", "observed");
    await page.getByRole("radio", { name: "众数" }).click();
    await page.getByRole("radio", { name: "含补全" }).click();
    const after = await page.locator("[data-surface=matrix-cell]").allTextContents();
    expect(after.join("")).not.toBe(before.join(""));

    await page.locator("[data-surface=reconcile-cat][data-cat=graph_only]").click();
    await expect(bench).toHaveAttribute("data-reconcile", "graph_only");
    await expect(page.locator("[data-surface=reconcile-site]").first()).toBeVisible();
    await page.locator("[data-surface=reconcile-site]").first().click();
    await expect(bench).not.toHaveAttribute("data-selected", "");
    await expect(page.locator("[data-step=reconcile]")).toHaveClass(/is-done/);

    await page.locator("[data-surface=export-csv]").click();
    await expect(page.locator("[data-step=export]")).toHaveClass(/is-done/);
  });

  test("search, 464 hap matrix, hover tip, tubes, node table, and view URL", async ({ page }) => {
    await page.goto("/?graph=sv");
    const bench = page.locator("[data-bench=workbench]");
    const canvas = page.locator("canvas.graph-canvas");
    await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
    await expect.poll(async () => Number(await bench.getAttribute("data-hap-total"))).toBeGreaterThanOrEqual(100);
    await expect
      .poll(async () => {
        const sites = Number(await bench.getAttribute("data-site-total"));
        const cols = await page.locator("[data-surface=matrix-col]").count();
        return Math.max(sites, cols);
      })
      .toBeGreaterThanOrEqual(100);

    await page.locator("[data-surface=search]").fill("s349695");
    await page.locator("[data-surface=search]").press("Enter");
    await expect(bench).toHaveAttribute("data-selected", "s349695");

    await page.locator("[data-surface=hap-filter]").fill("HG002");
    const haps = page.locator("[data-surface=matrix-hap]");
    await expect.poll(async () => haps.count()).toBeGreaterThan(1);
    await haps.nth(0).click();
    await haps.nth(1).click();
    await expect(bench).toHaveAttribute("data-hap", "HG002#1");
    await expect(bench).toHaveAttribute("data-hap2", "HG002#2");
    await expect(page).toHaveURL(/hap=/);

    await expect.poll(async () => canvas.getAttribute("data-sample-id")).toBeTruthy();
    const sampleX = Number(await canvas.getAttribute("data-sample-x"));
    const sampleY = Number(await canvas.getAttribute("data-sample-y"));
    await canvas.hover({ position: { x: sampleX, y: sampleY } });
    await expect(page.locator("[data-surface=graph-tip]")).toBeVisible();

    await page.getByRole("radio", { name: "管道" }).click();
    await expect(bench).toHaveAttribute("data-layout", "tubes");

    await page.getByRole("radio", { name: "节点表" }).click();
    await page.locator("[data-surface=node-row]").first().click();
    await expect(bench).not.toHaveAttribute("data-selected", "");
  });

  test("deep links land on the workbench with the matching left-column state", async ({ page }) => {
    await page.goto("/look");
    await expect(page).toHaveURL(/\/(\?|$)/);
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-panel", "look");

    await page.goto("/impute");
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-panel", "impute");
    await expect(page).toHaveURL(/panel=impute/);

    await page.goto("/audit");
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-panel", "audit");

    await page.goto("/results");
    await expect(page.locator("[data-bench=workbench]")).toHaveAttribute("data-panel", "results");
  });

  test("data page still previews JSON and lists endpoints", async ({ page }) => {
    await page.goto("/data");
    await expect(page.locator("#data .json-preview")).toContainText("regions");
    await page.locator("#data").getByRole("button", { name: "models/m2.json" }).click();
    await expect(page.locator("#data .json-preview")).toContainText("attention_v2");
    await expect(page.getByRole("navigation", { name: "站点" }).getByRole("link", { name: "数据" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("language and theme toggles stay on the workbench", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "切换为英文" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("button", { name: "PLAY" })).toBeVisible();
    await expect(page).toHaveURL(/lang=en/);
    await page.getByRole("button", { name: "Toggle colour theme" }).click();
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
    await expect(page.locator("[data-bench=workbench]")).toBeVisible();
    await expect(page.getByRole("button", { name: "PLAY" })).toBeVisible();
    await context.setOffline(false);
  });
});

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
  await expect(page.locator("[data-surface=thread-picker]")).toBeVisible();
  await page.locator("[data-surface=thread-row][data-thread=thread_0]").click();
  await expect(bench).toHaveAttribute("data-thread", "thread_0");
  await expect.poll(async () => Number(await bench.getAttribute("data-pathcount")), { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
  await expect(canvas).toHaveAttribute("data-path-source", "walks");
});

test("export-session exists and graph=sv still has about 35 nodes", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-surface=export-session]")).toBeVisible();
  await page.goto("/?graph=sv");
  const bench = page.locator("[data-bench=workbench]");
  const canvas = page.locator("canvas.graph-canvas");
  await expect.poll(async () => canvas.getAttribute("data-ready")).toBe("1");
  await expect(bench).toHaveAttribute("data-graph-source", "sv");
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count"))).toBeGreaterThan(20);
  await expect.poll(async () => Number(await bench.getAttribute("data-node-count"))).toBeLessThan(80);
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
  await page.getByRole("radio", { name: "失败" }).click();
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
  await expect(status).toContainText("v1.9.0");
  await expect(status).toContainText("MIT");
  await expect(status).toContainText("SAMPLE not mapped");
});

test("imputed matrix marks predicted cells", async ({ page }) => {
  await page.goto("/?panel=impute&graph=sv");
  const bench = page.locator("[data-bench=workbench]");
  await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
  await page.getByRole("radio", { name: "含补全" }).click();
  await expect(bench).toHaveAttribute("data-view", "imputed");
  await expect(page.locator('[data-predicted="1"]').first()).toBeVisible();
  await expect(page.locator("[data-surface=matrix-cell][data-kind=obs]").first()).not.toHaveAttribute("data-predicted", "1");
});

test("export-session triggers a download", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-surface=export-session]")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.locator("[data-surface=export-session]").click();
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

test.describe("axe", () => {
  test.use({ serviceWorkers: "block" });
  test("workbench has no axe critical violations", async ({ page }) => {
    let AxeBuilder: (typeof import("@axe-core/playwright"))["default"] | null = null;
    try {
      AxeBuilder = (await import("@axe-core/playwright")).default;
    } catch {
      test.skip(true, "@axe-core/playwright not installed");
      return;
    }
    await page.goto("/");
    await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
    await expect.poll(async () => Number(await page.locator("[data-bench=workbench]").getAttribute("data-node-count"))).toBeGreaterThanOrEqual(1000);
    await expect(page).toHaveURL(/region=c4/);
    await page.waitForTimeout(500);
    const results = await new AxeBuilder({ page }).include("[data-bench=workbench]").setLegacyMode(true).analyze();
    expect(results.violations.filter((item) => item.impact === "critical")).toEqual([]);
  });
});

test("desktop and mobile workbench screenshots", async ({ page }) => {
  test.skip(!process.env.SCREENSHOT, "set SCREENSHOT=1 to write docs/screens");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
  await expect.poll(async () => Number(await page.locator("[data-bench=workbench]").getAttribute("data-node-count"))).toBeGreaterThanOrEqual(1000);
  await page.screenshot({ path: "../docs/screens/desktop-bench.png", fullPage: false });
  await page.getByRole("button", { name: "PLAY" }).click();
  await page.waitForTimeout(1620);
  await page.screenshot({ path: "../docs/screens/desktop-play.png", fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
  await page.screenshot({ path: "../docs/screens/mobile-bench.png", fullPage: false });
});
