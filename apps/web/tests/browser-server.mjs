// Build a clean copy so Next cannot load web/.env.local or reuse its compiled public settings.
import { cpSync, mkdtempSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const cwd = mkdtempSync("../../.kw-browser-");
const env = {
  KRIBWISE_ENV: "ci",
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NEXT_TELEMETRY_DISABLED: "1",
  // Incomplete configuration exercises the unavailable feed without issuing any REST request.
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-only",
  OPENAI_API_KEY: "",
  KRIBWISE_HOMES_PASSPORT: "1",
  KRIBWISE_HOMES_DIRECTORY: JSON.stringify([{
    propertyId: "00000000-0000-4000-8000-000000000401",
    label: "Synthetic archive", address: "32 Fixture Road", postcode: "ZZ1 1ZZ",
  }]),
  NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW: "fixture",
  NEXT_PUBLIC_PROPERTY_WATCHING_PREVIEW: "fixture",
  NEXT_PUBLIC_PULSE_DISCOVERY: "fixture",
  NEXT_PUBLIC_VIEWINGS_PREVIEW: "fixture",
  NEXT_PUBLIC_PROFESSIONAL_ANALYTICS: "fixture",
};
if (process.env.KW_FINANCE_SMOKE === "1") env.NEXT_PUBLIC_TRUE_COST_ENABLED = "true";
if (process.argv.includes("--area-smoke")) Object.assign(env, {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + Number(process.env.KW_FIXTURE_PORT),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-only",
  KRIBWISE_AREA_GUIDES: "true",
});
if (process.argv.includes("--api-smoke")) Object.assign(env, {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + Number(process.env.KW_FIXTURE_PORT),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-only",
  KRIBWISE_API_RPC_TOKEN: "test-only-server",
  KRIBWISE_API_SANDBOX_ENABLED: "true",
  KRIBWISE_EXTERNAL_API_ENABLED: "true",
});
if (process.argv.includes("--living-smoke")) Object.assign(env, {
  NEXT_PUBLIC_LIVING_ENABLED: "true",
  NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED: "true",
  NEXT_PUBLIC_PULSE_STUDIO: "fixture",
  NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW: "fixture",
  NEXT_PUBLIC_INTENT_PREVIEW: "fixture",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:34822",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-only",
});
const bundleOnly = process.argv.includes("--bundle-only");
const markers = {
  KRIBWISE_API_RPC_TOKEN: "kw2403-fake-api-canary",
  KRIBWISE_PARTNER_RPC_TOKEN: "kw2403-fake-partner-canary",
  KRIBWISE_PAYMENT_RPC_TOKEN: "kw2403-fake-payment-canary",
  OPENAI_API_KEY: "kw103-fake-openai-canary",
  SUPABASE_SERVICE_ROLE_KEY: "kw103-fake-service-canary",
  SUPABASE_SECRET_KEY: "kw103-fake-secret-canary",
  DATABASE_URL: "kw103-fake-db-canary",
  KRIBWISE_AI_HASH_KEY: "kw105-fake-hash-canary",
  KRIBWISE_AI_REDIS_TOKEN: "kw105-fake-ledger-canary",
  KRIBWISE_IMPORT_REDIS_TOKEN: "kw104-fake-quota-canary",
};
if (bundleOnly)
  Object.assign(env, markers, {
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "kw103-public-control",
  });

function checkClientFiles() {
  const root = cwd + "/.next/static/";
  const files = readdirSync(root, { recursive: true }).filter((file) => /\.(js|map)$/.test(file));
  let positiveControl = false;
  for (const file of files) {
    const text = readFileSync(root + file, "utf8");
    positiveControl ||= text.includes(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    if (
      Object.values(markers).some((value) => text.includes(value)) ||
      /sb_secret_[A-Za-z0-9_-]{15,}|sk-(?:proj-)?[A-Za-z0-9_-]{30,}/.test(text)
    ) {
      throw new Error("Possible secret in browser asset " + file);
    }
    for (const jwt of text.matchAll(/eyJ[\w-]+\.([\w-]+)\.[\w-]+/g)) {
      if (Buffer.from(jwt[1], "base64url").toString().includes("service_role")) {
        throw new Error("Privileged JWT in browser asset " + file);
      }
    }
  }
  if (!positiveControl) throw new Error("Missing publishable control in client assets");
  console.log("Checked", files.length, "browser assets. Public control present, no privileged markers.");
}
let stopping = false;
let child;
process.on("SIGTERM", () => {
  stopping = true;
  child?.kill();
});
async function run(...args) {
  child = spawn(process.execPath, [next, ...args], { cwd, env, stdio: "inherit" });
  const [status] = await once(child, "exit");
  if (!stopping && status !== 0) throw new Error("Next exited with " + status);
}
try {
  for (const item of ["app", "lib", "public", "next.config.mjs", "instrumentation.ts", "package.json", "tsconfig.json", "postcss.config.mjs"]) {
    cpSync(item, cwd + "/" + item, { recursive: true });
  }
  await run("build");
  if (bundleOnly) checkClientFiles();
  else if (!stopping) await run("start", "--hostname", "127.0.0.1", "--port", "34821");
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
