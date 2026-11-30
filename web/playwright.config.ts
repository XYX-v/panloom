import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5192",
    browserName: "chromium",
    viewport: { width: 1280, height: 800 },
    locale: "zh-CN",
  },
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 5192 --strictPort",
    url: "http://127.0.0.1:5192",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
