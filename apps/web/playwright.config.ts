import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:34821";
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  snapshotPathTemplate: "{testDir}/visual/{testFilePath}/{arg}-{platform}{ext}",
  reporter: "list",
  use: { baseURL, serviceWorkers: "block", browserName: "chromium" },
  webServer: {
    command: "node tests/browser-server.mjs",
    url: baseURL,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    timeout: 150000,
  },
});
