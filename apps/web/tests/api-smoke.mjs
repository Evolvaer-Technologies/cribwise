// Isolated Next build, local Supabase stub, no customer credentials or remote calls.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { promisify } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { chromium } from "@playwright/test";

const key = "kw_test_" + randomBytes(32).toString("hex");
const hash = createHash("sha256").update(key).digest("hex");
const metrics = [];
const fixture = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const args = JSON.parse(body || "{}");
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/rest/v1/rpc/admit_cribwise_sandbox" && args.p_digest === hash)
    return res.end('"ok"');
  if (req.url === "/rest/v1/rpc/record_cribwise_api_health") {
    metrics.push(args);
    return res.end("null");
  }
  res.writeHead(404).end();
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");
const origin = "http://127.0.0.1:34821";
const server = spawn(process.execPath, ["tests/browser-server.mjs","--api-smoke"], {
  env: { ...process.env, KW_FIXTURE_PORT: String(fixture.address().port) }, stdio: ["ignore","pipe","inherit"],
});
let ready = false;
server.stdout.on("data", chunk => {
  process.stdout.write(chunk);
  if (/ready in/i.test(chunk.toString())) ready = true;
});
let browser;
try {
  for (let i=0; i<600 && !ready && server.exitCode===null; i++) await pause(200);
  assert.ok(ready, "Production server did not start");
  await promisify(execFile)(process.execPath, ["public/kribwise-example.mjs"], {
    env: { KW_ORIGIN: origin, KW_SANDBOX_KEY: key }, timeout: 20000,
  });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/*", route => route.request().url().startsWith(origin + "/")
    ? route.continue() : route.abort());
  await page.goto(origin + "/developers");
  await page.getByRole("heading", { name: "Intelligence API" }).waitFor({ timeout: 5000 });
  await page.getByText("Make your first request", { exact: true }).focus();
  await page.keyboard.press("Enter");
  assert.ok(await page.locator("details").first().evaluate(el => el.open));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(metrics.length, 6);
  assert.ok(metrics.every(m => m.p_status === 200 && m.p_sandbox));
  console.log("Six synthetic requests succeeded. Portal keyboard and mobile layout checks passed.");
  for (const concurrency of process.argv.includes("--load") ? [1, 8, 24] : []) {
    const durations = [];
    let throttled = 0;
    const start = performance.now();
    await Promise.all(Array.from({length: concurrency}, async () => {
      for (let n = 0; n < 15; n++) {
        const began = performance.now();
        const response = await fetch(origin + "/api/sandbox/v1/rents?limit=1", {
          headers: { Authorization: "Bearer " + key, "Idempotency-Key": randomUUID() },
          signal: AbortSignal.timeout(5000), redirect: "error",
        });
        if (response.status === 429 && concurrency === 24) {
          await response.text();
          throttled++;
          continue;
        }
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("x-kribwise-sandbox"), "true");
        assert.equal((await response.json()).data.length, 1);
        durations.push(performance.now() - began);
      }
    }));
    assert.ok(durations.length > 0);
    durations.sort((a,b)=>a-b);
    const percentile = p => Math.ceil(durations[Math.ceil(p * durations.length) - 1]);
    console.log(JSON.stringify({ accepted: durations.length, throttled, concurrency, p50Ms: percentile(.5),
      p95Ms: percentile(.95), p99Ms: percentile(.99), rps: Math.round(durations.length * 1000/(performance.now()-start)) }));
  }
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  fixture.close();
}
