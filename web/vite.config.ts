import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { serviceWorkerPlugin } from "./pwa/vite-plugin-sw.mjs";

export default defineConfig({
  plugins: [react(), serviceWorkerPlugin()],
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
