// Published guide fixture exists only inside this isolated local test.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as pause } from "node:timers/promises";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const fixture = createServer((req, res) => {
  if (req.url !== "/rest/v1/rpc/cribwise_area_guides") return res.writeHead(404).end();
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify([{
    slug:"test-area", area:"Test District", listings:12, weekly_minor:15001,
    editorial:"Synthetic review text for testing. ".repeat(9),
    reviewed_at:"2026-01-17", earliest:"2026-01-01", latest:"2026-01-15",
    attribution:["Fixture A", "Fixture B"],
  }]));
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");
const origin = "http://127.0.0.1:34821";
const server = spawn(process.execPath, ["tests/browser-server.mjs", "--area-smoke"], {
  env:{ ...process.env, KW_FIXTURE_PORT:String(fixture.address().port) },
  stdio:["ignore","pipe","inherit"],
});
let ready = false;
server.stdout.on("data", chunk => {
  process.stdout.write(chunk);
  if (/ready in/i.test(chunk.toString())) ready = true;
});
let browser;
try {
  for (let i = 0; i < 600 && !ready && server.exitCode === null; i++) await pause(200);
  assert.ok(ready);
  browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.route("**/*", route => route.request().url().startsWith(origin + "/")
    ? route.continue() : route.abort());
  for (const [width, colorScheme] of [[320,"dark"], [1280,"light"]]) {
    await page.setViewportSize({width, height:800});
    await page.emulateMedia({colorScheme});
    await page.goto(origin + "/areas/test-area");
    await page.getByText("£150.01", {exact:true}).waitFor();
    await page.getByRole("button", {name:"Monthly", exact:true}).press("Enter");
    await page.getByText("£650.04", {exact:true}).waitFor();
    await page.getByText(/Estimated per month/).waitFor();
    await page.getByText("Fixture B").waitFor();
    assert.equal(await page.locator(".guide-evidence time").count(), 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const {violations} = await new AxeBuilder({ page }).include(".area-guide").analyze();
    assert.deepEqual(violations.map(v => [v.id, v.nodes.map(n => n.target)]), []);
    await page.getByRole("button", {name:"Weekly", exact:true}).click();
    await page.getByText("£150.01", {exact:true}).waitFor();
  }
  assert.equal((await page.goto(origin + "/areas/no-guide")).status(), 404);
  console.log("Guide conversion, sources, accessibility, responsive layout and unknown route passed.");
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server,"exit");
  }
  fixture.close();
}
