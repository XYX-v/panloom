import { expect, test } from "@playwright/test";
import { openC4 } from "./helpers";

const REGIONS = ["c4", "mhc-ii", "amy1", "lpa", "kir", "ecoli"];

test.describe("region smoke", () => {
  for (const region of REGIONS) {
    test(`${region} loads without console errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });
      if (region === "c4") {
        await openC4(page);
      } else {
        await page.goto(`/?region=${region}&lang=zh&motion=0`);
        const dismiss = page.getByRole("button", { name: "知道了" });
        if (await dismiss.isVisible()) await dismiss.click();
      }
      const graph = page.locator('[data-surface="graph"]').first();
      await expect(graph).toBeVisible({ timeout: 60_000 });
      await expect(graph).toHaveAttribute("data-ready", "1", { timeout: 60_000 });
      await expect(page.locator(".bed-caption")).toHaveCount(0);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
});
