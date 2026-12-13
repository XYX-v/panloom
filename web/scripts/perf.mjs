// Perf probe: node scripts/perf.mjs [url]  (needs `vite preview` on 5192)
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://127.0.0.1:5192";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(process.env.VW ?? 1920), height: Number(process.env.VH ?? 1080) }, deviceScaleFactor: Number(process.env.DPR ?? 1), locale: "zh-CN" });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE ?? 4) });

await page.addInitScript(() => {
  window.__lt = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ entryTypes: ["longtask"] });
  window.__frames = [];
  let last = performance.now();
  const loop = () => {
    const n = performance.now();
    window.__frames.push(n - last);
    last = n;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});

await page.goto(`${base}/look?r=c4`);
await page.waitForSelector("[data-surface=matrix-cell]", { timeout: 60000 });
await page.waitForTimeout(1500);

async function traceSummary(fn) {
  const events = [];
  cdp.on("Tracing.dataCollected", (e) => events.push(...e.value));
  await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline", transferMode: "ReportEvents" });
  await fn();
  const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
  await cdp.send("Tracing.end");
  await done;
  const sum = new Map();
  for (const e of events) {
    if (e.ph !== "X" || !e.dur) continue;
    if (!/^(Layout|UpdateLayoutTree|Paint|PrePaint|Layerize|Commit|FunctionCall|EventDispatch|RunTask|HitTest|UpdateLayer|CompositeLayers|ScheduleStyleRecalculation|RecalculateStyles|TimerFire|FireAnimationFrame|XHRReadyStateChange)$/.test(e.name)) continue;
    sum.set(e.name, (sum.get(e.name) ?? 0) + e.dur);
  }
  return [...sum.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${Math.round(v / 1000)}ms`).join("  ");
}

async function phase(name, fn) {
  if (process.env.TRACE && name === process.env.TRACE) {
    console.log("\n-- trace", name, await traceSummary(fn));
    return;
  }
  await page.evaluate(() => {
    window.__lt = [];
    window.__frames = [];
  });
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.start");
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  const { profile } = await cdp.send("Profiler.stop");
  const stats = await page.evaluate(() => {
    const f = window.__frames.slice(1).sort((a, b) => a - b);
    const lt = window.__lt;
    return {
      frames: f.length,
      p50: Math.round(f[Math.floor(f.length * 0.5)] ?? 0),
      p95: Math.round(f[Math.floor(f.length * 0.95)] ?? 0),
      worst: Math.round(f[f.length - 1] ?? 0),
      longtasks: lt.length,
      longMs: lt.reduce((s, x) => s + x[1], 0),
    };
  });
  // self time by function
  const self = new Map();
  const dt = profile.timeDeltas;
  profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (dt[i] ?? 0)));
  const byFn = new Map();
  for (const n of profile.nodes) {
    const t = self.get(n.id);
    if (!t) continue;
    const k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`;
    byFn.set(k, (byFn.get(k) ?? 0) + t);
  }
  if (process.env.PROF && name.includes(process.env.PROF)) {
    // inclusive time per function (needs an unminified build)
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const parent = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    const incl = new Map();
    for (const [id, t] of self) {
      const seen = new Set();
      for (let cur = id; cur != null; cur = parent.get(cur)) {
        const n = byId.get(cur);
        const k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`;
        if (seen.has(k)) continue;
        seen.add(k);
        incl.set(k, (incl.get(k) ?? 0) + t);
      }
    }
    console.log("   -- inclusive:");
    [...incl.entries()]
      .filter(([k]) => !/^\((root|program|idle)\)/.test(k) && !k.includes("react-dom"))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 28)
      .forEach(([k, v]) => console.log(`      ${(v / 1000).toFixed(0).padStart(6)}ms  ${k}`));
  }
  if (process.env.PROF && name.includes(process.env.PROF)) {
    // inclusive time per function (needs an unminified build)
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const parent = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    const incl = new Map();
    for (const [id, t] of self) {
      const seen = new Set();
      for (let cur = id; cur != null; cur = parent.get(cur)) {
        const n = byId.get(cur);
        const k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`;
        if (seen.has(k)) continue;
        seen.add(k);
        incl.set(k, (incl.get(k) ?? 0) + t);
      }
    }
    console.log("   -- inclusive:");
    [...incl.entries()]
      .filter(([k]) => !/^\((root|program|idle)\)/.test(k) && !k.includes("react-dom"))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 28)
      .forEach(([k, v]) => console.log(`      ${(v / 1000).toFixed(0).padStart(6)}ms  ${k}`));
  }
  const top = [...byFn.entries()].filter(([k]) => !k.startsWith("(idle)")).sort((a, b) => b[1] - a[1]).slice(0, 8);
  console.log(`\n== ${name}: ${ms}ms`, JSON.stringify(stats));
  for (const [k, v] of top) console.log(`   ${(v / 1000).toFixed(0).padStart(6)}ms  ${k}`);
}

const canvases = await page.$$("canvas");
let big = null;
let area = 0;
for (const c of canvases) {
  const b = await c.boundingBox();
  if (b && b.width * b.height > area) {
    area = b.width * b.height;
    big = b;
  }
}
const cx = big.x + big.width / 2;
const cy = big.y + big.height / 2;

await phase("hover graph", async () => {
  for (let i = 0; i < 120; i++) {
    await page.mouse.move(big.x + 100 + i * 8, big.y + 80 + (i % 40) * 6);
    await page.waitForTimeout(8);
  }
});
await phase("drag pan", async () => {
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 0; i < 120; i++) {
    await page.mouse.move(cx + i * 4, cy + (i % 8));
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
});
await phase("wheel zoom", async () => {
  await page.mouse.move(cx, cy);
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, i < 20 ? -120 : 120);
    await page.waitForTimeout(16);
  }
});
await phase("click node select", async () => {
  for (let i = 0; i < 6; i++) {
    await page.mouse.click(big.x + 200 + i * 120, big.y + 90);
    await page.waitForTimeout(120);
  }
});
const cells = await page.$$("[data-surface=matrix-cell]");
await phase("hover matrix cells", async () => {
  for (let i = 0; i < Math.min(cells.length, 150); i += 1) {
    await cells[i].hover({ force: true }).catch(() => {});
  }
});
await phase("scroll matrix", async () => {
  const wrap = await page.$(".bench__bottom .gridwrap");
  const b = await wrap.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(i < 20 ? 200 : -200, i % 5 === 0 ? 40 : 0);
    await page.waitForTimeout(16);
  }
});
await phase("drag dock splitter", async () => {
  const sp = await page.$("[role=separator][aria-label*='dock' i]");
  if (!sp) return;
  const b = await sp.boundingBox();
  await page.mouse.move(b.x + 40, b.y + 2);
  await page.mouse.down();
  for (let i = 0; i < 40; i++) {
    await page.mouse.move(b.x + 40, b.y + 2 - i * 4);
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
});
for (const name of ["单倍型", "节点", "对账", "失败", "气泡", "分数", "矩阵"]) {
  await phase(`dock tab ${name}`, async () => {
    await page.locator(".bench__bottom [role=tab]", { hasText: name }).first().click();
    await page.waitForTimeout(400);
  });
}
for (const name of ["数据", "图层", "单倍型", "模型", "对账", "导出", "任务"]) {
  await phase(`rail ${name}`, async () => {
    await page.locator("[role=tablist][aria-label*=工作台栏] [role=tab]", { hasText: new RegExp(`^${name}`) }).first().click({ timeout: 3000 }).catch(() => page.getByRole("tab", { name }).first().click());
    await page.waitForTimeout(400);
  });
}
await phase("select hap rows (compare)", async () => {
  const picks = await page.$$("[data-surface=matrix-hap]");
  for (let i = 0; i < 6 && i < picks.length; i++) {
    await picks[i].click();
    await page.waitForTimeout(250);
  }
});
await phase("color modes", async () => {
  await page.getByRole("tab", { name: "图层" }).first().click().catch(() => {});
  for (const n of ["长度", "占用", "基因", "对账", "主干"]) {
    await page.getByRole("radio", { name: new RegExp(n) }).first().click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(250);
  }
});
await phase("zoom levels", async () => {
  for (const n of ["链", "气泡", "节点", "总览"]) {
    await page.getByRole("radio", { name: new RegExp(`^${n}`) }).first().click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(300);
  }
});
await phase("theme + lang toggle", async () => {
  await page.getByRole("button", { name: /切换明暗主题|Toggle colour theme/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /切换为英文|Switch to/ }).click();
  await page.waitForTimeout(500);
});
console.log("\nDOM nodes:", await page.evaluate(() => document.querySelectorAll("*").length));
await browser.close();

