import { expect, test } from "@playwright/test";

test.describe("ui review 2026-12-16", () => {
  test("first-visit guide opens and can be skipped", async ({ page }) => {
    await page.goto("/?guide=1");
    const card = page.locator("[data-surface=guide]");
    await expect(card).toBeVisible();
    await expect(card).toContainText("工作台导览");
    await expect(card.getByRole("button", { name: "跳过" })).toBeVisible();
    await card.getByRole("button", { name: "跳过" }).click();
    await expect(card).toHaveCount(0);
  });

  test("guide next walks a control then skip", async ({ page }) => {
    await page.goto("/?guide=1");
    const card = page.locator("[data-surface=guide]");
    await expect(card).toBeVisible();
    await page.locator("[data-guide-next]").click();
    await expect(card).toContainText("顶栏外壳");
    await page.locator("[data-guide-skip]").click();
    await expect(card).toHaveCount(0);
  });

  test("guide waits for a click then holds on the change", async ({ page }) => {
    await page.goto("/?guide=1");
    const card = page.locator("[data-surface=guide]");
    await expect(card).toBeVisible();
    await page.locator("[data-guide-next]").click();
    await expect(card).toContainText("顶栏外壳");
    await page.locator("[data-guide-next]").click();
    await expect(card).toHaveAttribute("data-guide-wait", "1");
    await expect(page.locator("[data-guide-next]")).toBeEnabled();
    await expect(page.locator("[data-guide-next]")).toHaveText("下一步");
    await page.locator("[data-guide-next]").click();
    await expect(card).toHaveAttribute("data-guide-look", "1");
    await expect(card).toContainText("看这个菜单");
    await expect(page.locator("[data-surface=float-menu]")).toBeVisible();
    await page.locator("canvas.graph-canvas").click({ position: { x: 40, y: 40 }, force: true });
    await expect(card).toContainText("看这个菜单");
    await expect(page.locator("[data-surface=float-menu]")).toBeVisible();
    await page.locator("[data-guide-next]").click();
    await expect(card).not.toContainText("看这个菜单");
    await expect(page.locator("[data-surface=float-menu]")).toHaveCount(0);
    const hole = await page.locator(".guide__hole").boundingBox();
    const search = await page.locator("[data-surface=search]").boundingBox();
    expect(hole && search && hole.height < 80 && hole.y <= search.y + 8 && hole.y + hole.height >= search.y + search.height - 8).toBeTruthy();
  });

  test("help can replay the guide", async ({ page }) => {
    await page.goto("/");
    await page.locator(".bench__help-btn").click();
    await expect(page.locator("[data-surface=help]")).toBeVisible();
    await page.locator("[data-guide-replay]").click();
    await expect(page.locator("[data-surface=guide]")).toBeVisible();
    await page.locator("[data-guide-skip]").click();
  });

  test("fork starter selects a node on the current graph", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "选一个分叉节点" }).click();
    const bench = page.locator("[data-bench=workbench]");
    await expect(bench).toHaveAttribute("data-level", "node");
    const selected = await bench.getAttribute("data-selected");
    expect(selected).toBeTruthy();
    expect(selected).not.toBe("s349695");
    await expect(page.locator("[data-surface=search]")).not.toHaveValue("s349695");
  });

  test("zoom levels change the window", async ({ page }) => {
    await page.goto("/");
    const bench = page.locator("[data-bench=workbench]");
    await expect.poll(async () => bench.getAttribute("data-window")).not.toBe("");
    const tools = page.locator("[data-surface=graph-tools]");
    await tools.getByRole("radio", { name: "总览", exact: true }).click();
    await expect(bench).toHaveAttribute("data-level", "overview");
    const overview = await bench.getAttribute("data-window");
    await tools.getByRole("radio", { name: "链", exact: true }).click();
    await expect(bench).toHaveAttribute("data-level", "chain");
    await expect.poll(async () => bench.getAttribute("data-window")).not.toBe(overview);
  });

  test("title follows the region and human M2 is not shown on E. coli", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/C4/);
    await expect(page.locator(".bench__m2")).toContainText("遮蔽");
    await expect(page.locator(".bench__m2")).toContainText("合池");
    await page.goto("/?region=ecoli");
    await expect(page).toHaveTitle(/E\. coli/);
    await expect(page.locator(".bench__m2")).toHaveCount(0);
  });

  test("human regions do not request a missing m1 file", async ({ page }) => {
    const missed: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("regions/c4.m1.json")) missed.push(request.url());
    });
    await page.goto("/");
    await expect.poll(async () => page.locator("canvas.graph-canvas").getAttribute("data-ready")).toBe("1");
    expect(missed).toEqual([]);
  });

  test("compare uses haplotypes that have observed alleles", async ({ page }) => {
    await page.goto("/");
    await page.locator("[data-surface=open-compare]").click();
    const bench = page.locator("[data-bench=workbench]");
    await expect(bench).toHaveAttribute("data-hap", "HG002#1");
    const hap2 = await bench.getAttribute("data-hap2");
    expect(hap2).toBeTruthy();
    expect(hap2).not.toMatch(/^thread_/);
  });

  test("a narrow window can open the inspector", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.locator(".bench__top").getByRole("button", { name: "更多" }).click();
    await page.getByRole("menuitem", { name: "详情" }).click();
    const inspector = page.locator("[data-surface=inspector]");
    await expect(inspector).toBeVisible();
    const box = await inspector.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(40);
  });

  test("C4 matrix cells carry decision labels", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-surface=matrix-cell][data-decision='I']").first()).toBeVisible();
    const grid = page.locator(".gridwrap");
    await grid.evaluate((el) => {
      el.scrollLeft = 54 * 32;
    });
    const absent = page.locator("[data-surface=matrix-cell][data-decision='A']").first();
    await expect(absent).toBeVisible();
    await absent.click();
    await expect(page.locator("[data-surface=inspector-decision]")).toBeVisible();
    await expect(page.locator("[data-surface=inspector-decision]")).toContainText("不是临床结论");
  });

  test("C4 hard-site filter and status use packet counts", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-surface=status-decision]")).toContainText("437,686");
    await page.locator("[data-surface=decision-filter][data-filter=hard]").click();
    await expect(page.locator(".gridwrap")).toHaveAttribute("data-filter", "hard");
  });

  test("C4 results panel shows the decision packets", async ({ page }) => {
    await page.goto("/?panel=results");
    const card = page.locator("[data-surface=decision]");
    await expect(card).toBeVisible();
    await expect(card).toContainText("可补");
    await expect(card).toContainText("437,686");
    await expect(card).toContainText("不是临床结论");
    await expect(card).toContainText("0.495");
    await expect(card).toContainText("20261218");
    await expect(card).toContainText("k=200");
    await expect(card).toContainText("0.90/0.80");
    await expect(card).toContainText("次排序");
    await expect(card).toContainText("人群分层");
    for (const summary of await card.locator("details.wb-decision__notes summary").all()) await summary.click();
    await expect(page.locator("[data-surface=decision-hap-rank]")).toBeVisible();
    await expect(page.locator("[data-surface=decision-pop-rank]")).toBeVisible();
    await expect(page.locator("[data-surface=decision-sensitivity]")).toBeVisible();
    const table = page.locator("[data-surface=decision-compare]");
    await expect(table).toBeVisible();
    await expect(table.locator("[data-window=c4]")).toHaveAttribute("data-current", "1");
    await expect(table.locator("[data-window=amy1]")).toBeVisible();
    await expect(table.locator("[data-window=cfh]")).toBeVisible();
  });

  test("AMY1 results panel uses that window's packet counts", async ({ page }) => {
    await page.goto("/?region=amy1&panel=results");
    const card = page.locator("[data-surface=decision]");
    await expect(card).toBeVisible();
    await expect(card).toContainText("可补");
    await expect(card).toContainText("1,103,016");
    await expect(card).toContainText("468,379");
    await expect(card).toContainText("不是临床结论");
    await expect(page.locator("[data-surface=status-decision]")).toContainText("AMY1");
    await expect(page.locator("[data-surface=status-decision]")).toContainText("1,103,016");
    const table = page.locator("[data-surface=decision-compare]");
    await expect(table.locator("[data-window=amy1]")).toHaveAttribute("data-current", "1");
    await expect(table).toContainText("29.6%");
  });

  test("the compare table switches the decision region", async ({ page }) => {
    await page.goto("/?panel=results");
    await page.locator("[data-surface=decision-compare] [data-window=amy1] button").click();
    await expect(page).toHaveURL(/region=amy1/);
    await expect(page.locator("[data-surface=decision-compare] [data-window=amy1]")).toHaveAttribute("data-current", "1");
    await expect(page.locator("[data-surface=status-decision]")).toContainText("AMY1");
  });

  test("LPA matrix cells carry that window's decision labels", async ({ page }) => {
    await page.goto("/?region=lpa");
    const imputable = page.locator("[data-surface=matrix-cell][data-decision='I']").first();
    await expect(imputable).toBeVisible();
    await imputable.click();
    await expect(page.locator("[data-surface=inspector-decision]")).toBeVisible();
    await expect(page.locator("[data-surface=inspector-decision]")).toContainText("不是临床结论");
  });

  test("an unknown search shows an empty state", async ({ page }) => {
    await page.goto("/");
    await page.locator("[data-surface=search]").fill("zzzz-no-such-node");
    await expect(page.locator("[data-surface=search-empty]")).toBeVisible();
  });
});
