import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://127.0.0.1:5192";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE ?? 4) });
const reqs = [];
page.on("response", async (r) => {
  const len = Number(r.headers()["content-length"] ?? 0);
  reqs.push([r.url().replace(base, ""), len, r.status()]);
});
await page.addInitScript(() => {
  window.__lt = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ entryTypes: ["longtask"] });
});
const t0 = Date.now();
await page.goto(`${base}/look?r=${process.env.R ?? "c4"}`);
await page.waitForSelector("[data-surface=matrix-cell]", { timeout: 90000 });
console.log("matrix visible after", Date.now() - t0, "ms (4x throttle)");
await page.waitForTimeout(2500);
const lt = await page.evaluate(() => window.__lt);
console.log("long tasks:", lt.length, "total", lt.reduce((s, x) => s + x[1], 0), "ms; worst", Math.max(...lt.map((x) => x[1])));
console.log(lt.map((x) => `${x[0]}@${x[1]}`).join(" "));
reqs.sort((a, b) => b[1] - a[1]);
console.log(reqs.slice(0, 10).map((r) => `${(r[1] / 1024).toFixed(0)}KB ${r[0]}`).join("\n"));
await browser.close();
