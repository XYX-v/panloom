import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

const PRECACHE_EXT = /\.(?:js|css|html|svg|png|webp|woff2|json|webmanifest|ya?ml)$/;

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
 * Emits dist/sw.js after the bundle is written: precaches every build artifact
 * with a cache name derived from their content hash, so a new deploy retires
 * the old cache on activate. No runtime dependencies, no extra build step.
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
        .filter((file) => PRECACHE_EXT.test(file) && file !== "sw.js")
        .sort();

      const hash = createHash("sha256").update(files.join("|")).digest("hex").slice(0, 12);
      const precache = files.map((file) => `${base}${file}`);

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
