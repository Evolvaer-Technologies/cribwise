import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  envDir: false,
  resolve: {
    alias: {
      "server-only": "next/dist/compiled/server-only/empty.js",
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    exclude: ["tests/integration/live-*.test.ts"],
    environment: "node",
    setupFiles: ["tests/setup.ts"],
    env: { NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", OPENAI_API_KEY: "" },
    coverage: {
      provider: "v8",
      include: ["app/**/*.{ts,tsx}", "lib/**/*.ts"],
      reporter: ["text-summary", "html", "json-summary"],
    },
  },
});
