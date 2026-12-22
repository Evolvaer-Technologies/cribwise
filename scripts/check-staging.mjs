// Read-only smoke check. Never use the application's default project as staging.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { validateStagingTests } from "../apps/web/lib/server/deployment.mjs";
import assert from "node:assert/strict";

const read = path => parseEnv(readFileSync(new URL(path, import.meta.url), "utf8"));
const current = read("../apps/web/.env.local").NEXT_PUBLIC_SUPABASE_URL;
const stage = read("../.env.staging.local");
const url = stage.NEXT_PUBLIC_SUPABASE_URL;
const key = stage.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
validateStagingTests({
  KW_LIVE_SUPABASE_URL: url,
  KW_LIVE_SUPABASE_PUBLISHABLE_KEY: key,
  KRIBWISE_TARGETS: process.env.KRIBWISE_TARGETS ?? stage.KRIBWISE_TARGETS,
});
if (!current || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url ?? "") ||
    new URL(current).hostname === new URL(url).hostname ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? "")) {
  throw Error("Expected a distinct staging project URL and publishable key.");
}
const response = await fetch(url + "/rest/v1/cribwise_listings?select=id,rent,bills,weeks&order=priority.desc&limit=3", {
  headers: { apikey: key }, redirect: "error", signal: AbortSignal.timeout(10000)
});
if (!response.ok) throw Error("Staging catalogue returned HTTP " + response.status);
const rows = await response.json();
assert(rows.length === 2 && rows[0].id === "10100000-0000-4000-8000-000000000001" &&
  rows[1].id === "10100000-0000-4000-8000-000000000002" &&
  rows.every((row,i) => (row.rent + row.bills) * row.weeks === [7242,6424][i]),
  "Expected only the two published staging fixtures in priority order.");
console.log("Anonymous staging catalogue matches KW-101.");
