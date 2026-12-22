import { defineConfig } from "vitest/config";
import { createRequire } from "node:module";

// Match the React instance used by the hoisted test renderer. Metro pins the native instance separately.
const renderer = createRequire(createRequire(import.meta.url).resolve("react-test-renderer"));
export default defineConfig({
  resolve: { alias: [{ find: /^react$/, replacement: renderer.resolve("react") }] },
  test: { include: ["tests/**/*.test.ts*"], clearMocks: true },
});
