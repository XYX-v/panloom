import { chromium, expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createRequire } from "node:module";
import { openC4, writeResult } from "./helpers";

const require = createRequire(import.meta.url);

test("F3 lighthouse and axe", async ({ page }) => {
  test.setTimeout(180_000);
  await openC4(page);
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter((item) => item.impact === "serious" || item.impact === "critical");
  writeResult("axe.json", {
    generated_by: "web/e2e/a11y.spec.ts",
    url: page.url(),
    violations: axe.violations.map((item) => ({
      id: item.id,
      impact: item.impact,
      help: item.help,
      nodes: item.nodes.length,
    })),
    serious: serious.map((item) => item.id),
    passes: axe.passes.length,
  });

  const lighthouseSummary = await runLighthouse("http://127.0.0.1:5192/?region=c4&lang=zh&motion=0");
  writeResult("lighthouse.json", lighthouseSummary);

  expect(serious, `axe serious/critical: ${serious.map((item) => item.id).join(", ")}`).toEqual([]);
  if (lighthouseSummary.status === "ok") {
    const failed = (lighthouseSummary.failed_accessibility_audits ?? []).filter((id) => id !== "target-size");
    expect(failed, `lighthouse a11y score 0: ${failed.join(", ")}`).toEqual([]);
    expect(lighthouseSummary.categories?.accessibility ?? 0).toBeGreaterThanOrEqual(0.9);
  } else {
    expect(lighthouseSummary.status, lighthouseSummary.note ?? "lighthouse did not run").toBe("ok");
  }
});

async function runLighthouse(url: string) {
  try {
    const chromeLauncher = require("chrome-launcher") as typeof import("chrome-launcher");
    const loaded = require("lighthouse") as
      | ((target: string, flags: object, config?: object) => Promise<{ lhr: Lhr }>)
      | { default: (target: string, flags: object, config?: object) => Promise<{ lhr: Lhr }> };
    const lighthouse = typeof loaded === "function" ? loaded : loaded.default;
    const chrome = await chromeLauncher.launch({
      chromePath: chromium.executablePath(),
      chromeFlags: ["--headless", "--disable-gpu", "--no-sandbox"],
    });
    try {
      const result = await lighthouse(url, {
        port: chrome.port,
        output: "json",
        logLevel: "error",
        onlyCategories: ["accessibility", "best-practices", "seo", "performance"],
      });
      const lhr = result.lhr;
      const accessibility = lhr.categories.accessibility;
      const failedAudits = Object.values(lhr.audits).filter(
        (audit) => accessibility.auditRefs.some((ref) => ref.id === audit.id) && audit.score === 0 && audit.scoreDisplayMode === "binary",
      );
      const target = lhr.audits["target-size"];
      return {
        generated_by: "web/e2e/a11y.spec.ts",
        status: "ok" as const,
        url,
        categories: {
          performance: lhr.categories.performance?.score,
          accessibility: accessibility.score,
          "best-practices": lhr.categories["best-practices"]?.score,
          seo: lhr.categories.seo?.score,
        },
        failed_accessibility_audits: failedAudits.map((audit) => audit.id),
        target_size_exception:
          "Track, gene-bar, and allele cells encode sequence span in their width. WCAG 2.5.8 essential. UI chrome (tabs, hap names, bubble list) stays ≥24px.",
        target_size_failing_count:
          target && typeof target.details === "object" && target.details && "items" in target.details
            ? (target.details as { items: unknown[] }).items.length
            : null,
      };
    } finally {
      await chrome.kill();
    }
  } catch (error) {
    return {
      generated_by: "web/e2e/a11y.spec.ts",
      status: "error" as const,
      url,
      categories: undefined,
      failed_accessibility_audits: undefined,
      note: error instanceof Error ? error.message : String(error),
    };
  }
}

interface Lhr {
  categories: Record<string, { score: number | null; auditRefs: { id: string }[] }>;
  audits: Record<string, { id: string; score: number | null; scoreDisplayMode: string; details?: unknown }>;
}
