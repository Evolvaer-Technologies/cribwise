// Private, synthetic browser session with intercepted Supabase calls.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import { chromium } from "@playwright/test";

const origin = "http://127.0.0.1:34821";
const server = spawn(process.execPath, ["tests/browser-server.mjs", "--living-smoke"], {
  stdio: ["ignore", "pipe", "inherit"],
});
let ready = false;
server.stdout.on("data", chunk => {
  process.stdout.write(chunk);
  if (/ready in/i.test(chunk.toString())) ready = true;
});
const user = { id: "30000000-0000-4000-8000-000000000001", email: "test@example.invalid",
  user_metadata: {}, app_metadata: {}, aud: "authenticated", role: "authenticated" };
const memberId = "30000000-0000-4000-8000-000000000002";
const home = { id: "30000000-0000-4000-8000-000000000003", name: "Example home", currency: "GBP",
  role: "owner", tenancy: { start: "2027-01-01", end: null, renewal: null },
  memberId, members: [{ id: memberId, name: "Sam" }] };
let browser;
try {
  for (let i=0; i<600 && !ready && server.exitCode===null; i++) await pause(200);
  assert.ok(ready, "Next did not start");
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let expense;
  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== "http://127.0.0.1:34822") return route.abort();
    const path = url.pathname;
    if (path.endsWith("/add_cribwise_home_expense")) expense = req.postDataJSON();
    return route.fulfill({ json: path.endsWith("/auth/v1/user") ? user :
      path.endsWith("/list_cribwise_residences") ? [home] : [] });
  });
  await page.addInitScript(account => {
    localStorage.setItem("sb-127-auth-token", JSON.stringify({ user: account, access_token: "synthetic",
      refresh_token: "synthetic", expires_at: Math.floor(Date.now()/1000)+3600, token_type: "bearer" }));
  }, user);
  await page.goto(origin + "/my-home");
  await page.getByText("Add expense", { exact:true }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Item", { exact:true }).fill("Rent");
  await page.getByLabel("Amount per occurrence (£)").fill("100.29");
  await page.getByLabel("First due date").fill("2027-01-31");
  await page.getByRole("button",{ name:"Add to household records" }).click();
  await page.getByText("Home records updated.").waitFor();
  assert.equal(expense.p_amount,10029);
  assert.equal(expense.p_allocations[0].memberId,memberId);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({ colorScheme:"light" });
  await page.setViewportSize({ width:1280, height:850 });
  await page.getByText("Private document vault", { exact:true }).click();
  await page.getByText("No private documents uploaded.").waitFor();
  assert.deepEqual(errors,[]);
  console.log("My Home passed mobile keyboard, exact pence, desktop and private vault checks.");
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server,"exit");
  }
}
