import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

/** The app itself. Data is large and mostly never opened, so it is not fetched up front. */
const SHELL_EXT = /\.(?:js|css|html|svg|png|webp|woff2|webmanifest)$/;

/** What the first screen (C4) reads, so it still opens offline. Anything else is cached when first used. */
const FIRST_VIEW_DATA = new Set([
  "regions/c4.genes.json",
  "regions/c4.walks.json",
  "regions/c4.hierarchy.json",
  "regions/c4.reconcile.json",
  "regions/c4.m2.json",
  "regions/c4.alleles.json",
  "regions/c4.sites.json",
  "decision/compare.json",
  "decision/c4/c4.summary.json",
  "decision/c4/c4.typing_panel.json",
  "decision/c4/c4.loo.json",
  "decision/c4/c4.samples.json",
  "decision/c4/c4.genes.json",
  "decision/c4/c4.cells.json",
  "models.json",
  "human_m2_attention_v2.json",
  "human_m2_hybrid.json",
  "ecoli_coverage.json",
  "ecoli_mash.json",
  "api/failures.json",
  "api/regions.json",
  "api/demo/completion.json",
  "api/models/m1.json",
  "api/models/m2.json",
]);

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

/**
 * Emits dist/sw.js after the bundle is written: precaches the app and the first
 * view's data, with a cache name derived from the content of every built file, so
 * a new deploy retires the old cache on activate. No runtime dependencies, no extra build step.
 */
export function serviceWorkerPlugin() {
  let root = process.cwd();
  let outDir = "dist";
  let base = "/";

  return {
    name: "panloom-service-worker",
    apply: "build",
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
      base = config.base.endsWith("/") ? config.base : `${config.base}/`;
    },
    async closeBundle() {
      const dist = resolve(root, outDir);
      const template = await readFile(new URL("./sw.template.js", import.meta.url), "utf8");

      const files = (await walk(dist))
        .map((file) => relative(dist, file).split(sep).join("/"))
        .filter((file) => file !== "sw.js")
        .sort();

      // Data files keep their names between deploys, so the hash has to cover their bytes.
      const digest = createHash("sha256");
      for (const file of files) digest.update(file).update(await readFile(join(dist, file)));
      const hash = digest.digest("hex").slice(0, 12);
      const precache = files.filter((file) => SHELL_EXT.test(file) || FIRST_VIEW_DATA.has(file)).map((file) => `${base}${file}`);

      const source = template
        .replace("__CACHE__", `panloom-${hash}`)
        .replace("__BASE__", base)
        .replace("__PRECACHE__", JSON.stringify(precache, null, 2));

      await writeFile(join(dist, "sw.js"), source, "utf8");
      // eslint-disable-next-line no-console
      console.log(`[panloom-sw] ${precache.length} files precached as panloom-${hash}`);
    },
  };
}
