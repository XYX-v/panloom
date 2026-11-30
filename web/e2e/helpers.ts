import { expect, type Page } from "@playwright/test";

declare global {
  interface Window {
    __panloomDraws?: number[];
    __panloomFirstPaint?: number;
  }
}
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, "../..");

export async function openC4(page: Page) {
  await page.goto("/?region=c4&lang=zh&motion=0");
  const dismiss = page.getByRole("button", { name: "知道了" });
  if (await dismiss.isVisible()) await dismiss.click();
  await page.locator('[data-surface="graph"][data-ready="1"]').waitFor();
}

export function writeResult(name: string, payload: unknown) {
  const dest = path.join(REPO_ROOT, "results", name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

export function machineConfig() {
  const cpu = os.cpus()[0];
  return {
    os: `${os.type()} ${os.release()}`,
    platform: os.platform(),
    arch: os.arch(),
    cpu: cpu?.model ?? null,
    cpu_count: os.cpus().length,
    memory_bytes: os.totalmem(),
    node: process.version,
  };
}

export async function expectNoWalks(page: Page) {
  const walks = page.locator("[data-surface=no-walks]");
  await expect(walks).toHaveAttribute("data-path-count", "0");
  await expect(page.locator("[data-surface=path-switch]")).toHaveCount(0);
}