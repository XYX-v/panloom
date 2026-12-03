import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { expectNoWalks, openC4, REPO_ROOT } from "./helpers";

test.describe("F4 linkage rows", () => {
  test.beforeEach(async ({ page }) => {
    await openC4(page);
  });

  test("图上选气泡", async ({ page }) => {
    await page.locator('[data-surface="locus-tab"][data-tab="bubbles"]').click();
    const bubble = page.locator("[data-surface=bubble]").first();
    await expect(bubble).toBeVisible();
    await bubble.click();
    await expect(bubble).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-surface="track"][aria-pressed="true"]').first()).toBeVisible();
    await expect(page.locator('[data-surface="matrix"][aria-pressed="true"]').first()).toBeVisible();
  });

  test("矩阵选单倍型", async ({ page }) => {
    await page.locator('[data-surface="locus-tab"][data-tab="matrix"]').click();
    const hap = page.locator("[data-surface=matrix-hap]").first();
    await expect(hap).toBeVisible();
    await hap.click();
    await expect(hap).toHaveAttribute("aria-pressed", "true");
    await page.locator('[data-surface="locus-tab"][data-tab="compare"]').click();
    await expect(page.locator("[data-surface=compare-add]")).toBeEnabled();
    await expectNoWalks(page);
  });

  test("轨道点位置", async ({ page }) => {
    const track = page.locator("[data-surface=track]").first();
    const node = await track.getAttribute("data-node");
    expect(node).toBeTruthy();
    await track.click();
    await expect(track).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(`[data-surface="matrix"][data-node="${node}"]`)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".lead-copy")).toContainText(node!);
  });

  test("表过滤", async ({ page }) => {
    await page.locator('[data-surface="locus-tab"][data-tab="bubbles"]').click();
    const filter = page.locator("[data-surface=bubble-filter]");
    await filter.fill("zzz-not-a-gene");
    await expect(page.locator('[data-surface="bubble"][data-dim="true"]').first()).toBeVisible();
    await expect(page.locator('[data-surface="bubble"][data-dim="false"]')).toHaveCount(0);
    await filter.fill("C4A");
    await expect(page.locator('[data-surface="bubble"][data-dim="false"]').first()).toBeVisible();
  });

  test("切换参考路径", async ({ page }) => {
    await expectNoWalks(page);
    await expect(page.locator("[data-surface=no-walks]")).toContainText("0");
  });

  test("展开/折叠嵌套气泡", async ({ page }) => {
    await page.getByRole("button", { name: "链" }).click();
    await page.locator("[data-surface=bubble]").first().click();
    await expect(page.locator('[data-surface="crumbs"] [data-crumb^="b:"]')).toHaveCount(1);
    await page.locator("[data-surface=collapse]").click();
    await expect(page.locator('[data-surface="crumbs"] [data-crumb^="b:"]')).toHaveCount(0);
  });

  test("GBZ 占用栏不涂到 SV 图上", async ({ page }) => {
    await expectNoWalks(page);
    await page.locator('[data-surface="locus-tab"][data-tab="occupancy"]').click();
    await expect(page.locator("[data-surface=occupancy-bar]")).toBeVisible();
    await expect(page.locator("[data-surface=gbz-occupancy-panel]")).toBeVisible();
    await expect(page.locator("[data-surface=gbz-samples-missing], [data-surface=gbz-samples-roster], [data-surface=gbz-samples]").first()).toBeVisible();
    await expect(page.locator("[data-surface=giab-highconf]")).toContainText("69,489");
    await expect(page.locator("[data-surface=no-walks]")).toHaveAttribute("data-path-count", "0");
  });

  test("频率着色是 wave 等位不是走法", async ({ page }) => {
    await page.locator("#color-mode").selectOption("frequency");
    await expect(page.locator(".legend")).toContainText("wave");
    await expectNoWalks(page);
  });

  test("对账类别点选", async ({ page }) => {
    await page.locator('[data-surface="locus-tab"][data-tab="reconcile"]').click();
    await page.locator('[data-surface="reconcile"][data-category="graph_only"]').click();
    await expect(page.locator("[data-surface=reconcile-site]").first()).toBeVisible();
    await expect(page.locator("[data-surface=eval-rates]")).toBeVisible();
    await expect(page.locator("[data-surface=eval-match-zero]")).toHaveCount(0);
  });

  test("模型栏写出覆盖度 Mash 和注意力分数", async ({ page }) => {
    const attention = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "web/public/human_m2_attention.json"), "utf8"),
    ) as { attention: number };
    await page.locator('[data-surface="locus-tab"][data-tab="models"]').click();
    await expect(page.locator("[data-surface=human-attention]")).toContainText(attention.attention.toFixed(3));
    await expect(page.locator("[data-surface=ecoli-coverage]")).toContainText("0.920");
    await expect(page.locator("[data-surface=ecoli-mash]")).toContainText("0.883");
    const hybridPath = path.join(REPO_ROOT, "web/public/human_m2_hybrid.json");
    if (fs.existsSync(hybridPath)) {
      const hybrid = JSON.parse(fs.readFileSync(hybridPath, "utf8")) as { hybrid: number };
      await expect(page.locator("[data-surface=human-m2-hybrid]")).toContainText(hybrid.hybrid.toFixed(3));
    }
    const v2Path = path.join(REPO_ROOT, "web/public/human_m2_attention_v2.json");
    if (fs.existsSync(v2Path)) {
      const v2 = JSON.parse(fs.readFileSync(v2Path, "utf8")) as { attention_v2: number };
      await expect(page.locator("[data-surface=human-m2-attention-v2]")).toContainText(v2.attention_v2.toFixed(3));
    }
  });
});
