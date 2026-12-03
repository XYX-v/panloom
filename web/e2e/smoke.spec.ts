import { expect, test } from "@playwright/test";

test.describe("shell", () => {
  test("renders the eight chapters without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(String(error)));

    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toContainText("泛基因组图");
    for (const numeral of ["02", "03", "04", "05", "06", "07", "08"]) {
      await expect(page.locator(`#ch-${numeral}`)).toHaveCount(1);
    }
    expect(errors).toEqual([]);
  });

  test("language toggle switches the document language", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "切换为英文" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Weaving pangenome");
  });

  test("theme toggle flips the colour scheme", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "切换明暗主题" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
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
});
