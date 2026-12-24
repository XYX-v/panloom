import type { Page } from "@playwright/test";

export type RailName = "tasks" | "data" | "layers" | "haps" | "models" | "audit" | "export";

const RAIL_NAME: Record<RailName, RegExp> = {
  tasks: /任务|Tasks/,
  data: /数据|Data/,
  layers: /图层|Layers/,
  haps: /路径|单倍型|Paths|Haplotypes/,
  models: /模型|Models/,
  audit: /对账|Audit/,
  export: /导出|Export/,
};

/** Dismiss the first-visit guide if it is on screen. */
export async function skipGuide(page: Page): Promise<void> {
  const skip = page.locator("[data-guide-skip]");
  if (await skip.count()) await skip.click();
}

/** Open a left-rail section. Default rail is tasks; other panels need this first. */
export async function openRail(page: Page, section: RailName): Promise<void> {
  await skipGuide(page);
  const tab = page
    .getByRole("tablist", { name: /工作台栏|Workbench rail/ })
    .getByRole("tab", { name: RAIL_NAME[section] })
    .and(page.locator(`[data-rail="${section}"]`));
  await tab.waitFor({ state: "visible" });
  if ((await tab.getAttribute("aria-selected")) === "true") return;
  await tab.click();
}
