import { validateStagingTests } from "./lib/server/deployment.mjs";
import { defineConfig } from "vitest/config";

// Only explicit live commands can make staging requests. Never load app credentials.
validateStagingTests(process.env);
export default defineConfig({
  envDir: false,
  test: {
    include: ["tests/integration/live-*.test.ts"],
    testTimeout: 30000,
  },
});
