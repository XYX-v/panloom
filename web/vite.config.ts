import { copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { serviceWorkerPlugin } from "./pwa/vite-plugin-sw.mjs";

function copyIndexTo404() {
  let root = process.cwd();
  let outDir = "dist";
  return {
    name: "copy-index-to-404",
    apply: "build",
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
    },
    async closeBundle() {
      const dist = resolve(root, outDir);
      const src = resolve(dist, "index.html");
      const copies = ["404.html", "data.html", "look.html", "impute.html", "audit.html", "results.html"];
      try {
        for (const name of copies) await copyFile(src, resolve(dist, name));
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? error.code : "";
        if (code !== "ENOENT") throw error;
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorkerPlugin(), copyIndexTo404()],
  base: process.env.VITE_BASE || "/",
  build: {
    target: "es2022",
    assetsInlineLimit: 2048,
  },
  server: {
    host: "127.0.0.1",
    port: 5191,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 5192,
    strictPort: true,
  },
});
