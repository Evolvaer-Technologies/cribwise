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
let browser;
try {
  for (let i=0; i<600 && !ready && server.exitCode===null; i++) await pause(200);
  assert.ok(ready, "Next did not start");
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));

  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== "http://127.0.0.1:34822") return route.abort();
    const path = url.pathname;
    const fixtures = {
      cribwise_groups: [{ id: "group", owner_id: user.id, name: "Test household" },
        { id: "second", owner_id: memberId, name: "Second household" }],
      cribwise_group_members: [{ user_id: user.id, role: "owner" }, { user_id: memberId, role: "member" }],
      cribwise_group_comparisons: [{ id: "comparison", title: "Two homes", creator_id: user.id,
        option_a: { displayName: "Garden house", rent: 125 }, option_b: { displayName: "Oak flat", rent: 130 } }],
    };
    return route.fulfill({ json: path.endsWith("/auth/v1/user") ? user : fixtures[path.split("/").at(-1)] ?? [] });
  });
  await page.addInitScript(account => {
    localStorage.setItem("sb-127-auth-token", JSON.stringify({ user: account, access_token: "synthetic",
      refresh_token: "synthetic", expires_at: Math.floor(Date.now()/1000)+3600, token_type: "bearer" }));
  }, user);
  await page.goto(origin + "/groups?private=1#private-budget");
  const search = page.getByRole("searchbox", { name: "Find a group" });
  await search.fill("second");
  assert.equal(await page.getByRole("button", { name: "Test household" }).count(), 0);
  await search.clear();
  const create = page.getByRole("button", { name: "New private group" });
  await create.click();
  await page.getByLabel("Group name").fill("Flat 12");
  assert.equal(await page.getByRole("button", { name: "Create group" }).isEnabled(), true);
  await create.click();
  await page.getByRole("button", { name: "Test household" }).click();
  const weekly = page.getByLabel(/Private maximum weekly/);
  await weekly.fill("128.03");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const name of ["Homes","Members","Priorities","Votes","Viewings","Budget"]) {
      await page.getByRole("tab", { name, exact:true }).click();
      await page.getByRole("tabpanel", { name, exact:true }).waitFor();
      if (name === "Homes") {
        await page.getByText("A costs £5 less in rent per week").waitFor();
        assert.equal(await page.getByText("Bills unknown").count(), 2);
        await page.getByRole("button", { name: "Which suits our budget?" }).click();
        await page.getByRole("button", { name: /Next · Add two/ }).click();
        await page.getByRole("button", { name: /Edit question/ }).click();
        await page.getByLabel("Question", { exact: true }).clear();
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, name + " overflow at " + width + ": " + overflow);
    }
    assert.equal(await weekly.inputValue(), "128.03");
    console.log("Passed all tabs at", width);
  }
  await page.goBack();
  await page.getByRole("tabpanel", { name:"Viewings" }).waitFor();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(origin + "/groups?private=1");
  await page.getByRole("button", { name: "Second household" }).click();
  const active = page.getByRole("region", { name: "Second household" });
  await active.waitFor();
  assert.ok(await active.evaluate(node => node === document.activeElement && node.getBoundingClientRect().top < innerHeight));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server,"exit");
  }
}
