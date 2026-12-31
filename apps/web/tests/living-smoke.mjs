// Private, synthetic browser session with intercepted Supabase calls.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import AxeBuilder from "@axe-core/playwright";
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
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let expense, entry, forecast;
  let purchaseStatus = "pending";
  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== "http://127.0.0.1:34822") return route.abort();
    const path = url.pathname;
    if (path.endsWith("/list_cribwise_commercial_catalog")) return route.fulfill({ json:[{
      contractVersion:"kw1701.1", id:home.id, key:"test_plan", name:"Synthetic plan",
      description:"Browser fixture only",
      prices:["one_time","month"].map((billingInterval, i) => ({
        id:i ? memberId : user.id, amountMinor:1250, currency:"GBP", billingInterval,
        intervalCount:i ? 3 : 1, termsVersion:"test", terms:"Synthetic terms for " + billingInterval,
      })),
    }] });
    if (path.endsWith("/get_cribwise_purchase_status")) return route.fulfill({ json:{
      id:home.id, status:purchaseStatus, amountMinor:1250, currency:"GBP",
    } });
    if (path.endsWith("/list_cribwise_monitor_alerts")) return route.fulfill({ json: [{
      id:home.id, title:"Tenancy ends", category:"financial", summary:"My Home · 2027-06-30",
      deep_link:"/my-home", created_at:"2027-06-01T09:00:00Z", occurred_at:"2027-06-01T09:00:00Z", read_at:null,
    }] });
    if (path.endsWith("/get_cribwise_notification_preferences")) return route.fulfill({ json: {
      categories:["financial"], emailEnabled:false, pushEnabled:false, emailFrequency:"weekly",
      quietStart:null, quietEnd:null, timezone:"UTC", digestTime:"09:00:00", financialThresholdPercent:10,
    } });
    if (expense && path.endsWith("/list_cribwise_home_expenses")) {
      return route.fulfill({ json:[{
        id:home.id, series:home.id, label:"Rent", category:"rent", due:"2027-01-31",
        frequency:"monthly", until:"2027-03-31", amountMinor:10029, observation:null,
        shares:[{ id:memberId, memberId, name:"Sam", amountMinor:10029, accepted:true,
          contributions:[{ id:user.id, amountMinor:3000, recordedAt:"2027-01-15T09:00:00Z" }] }],
      }] });
    }
    if (path.endsWith("/add_cribwise_home_expense")) expense = req.postDataJSON();
    if (path.endsWith("/save_cribwise_home_entry")) entry = req.postDataJSON();
    if (path.endsWith("/save_cribwise_home_forecast")) forecast = req.postDataJSON();
    if (path.endsWith("/cribwise_home_journal")) return route.fulfill({ json:{
      entries:entry ? [{ id:home.id, kind:entry.p_kind, title:entry.p_title, day:entry.p_day,
        notes:entry.p_notes, document:entry.p_document, done:entry.p_done }] : [], documents:[],
    } });
    if (path.endsWith("/cribwise_home_history")) return route.fulfill({ json:{
      available:[], plus:false,
      forecasts:[{ id:home.id, label:"Original budget", predicted:80099, version:"fixture-v1",
        observed_at:"2026-12-15T00:00:00+00:00", low:75000, high:95000 }],
      evaluations:[{ id:user.id, month:"2027-01-01", forecast:home.id, actual:82000 }],
    } });
    if (path.endsWith("/cribwise_contributor_profile")) return route.fulfill({ json: { role: "renter", verificationStatus: "unverified", roleRequest: null } });
    if (path.endsWith("/cribwise_living_choices")) return route.fulfill({ json:{ released:false,research:null,pilot:null } });
    return route.fulfill({ json: path.endsWith("/auth/v1/user") ? user :
      path.endsWith("/list_cribwise_residences") ? [home] : [] });
  });
  await page.addInitScript(account => {
    localStorage.setItem("sb-127-auth-token", JSON.stringify({ user: account, access_token: "synthetic",
      refresh_token: "synthetic", expires_at: Math.floor(Date.now()/1000)+3600, token_type: "bearer" }));
  }, user);
  await page.goto(origin + "/my-home");
  await page.setViewportSize({ width:320, height:740 });
  await page.getByRole("button", { name:"Tenancy", exact:true }).click();
  await page.getByRole("list", { name:"Saved tenancy dates" }).getByText("Open-ended").waitFor();
  await page.getByText("End and renewal dates (optional)", { exact:true }).first().click();
  await page.getByLabel("End date (optional)", { exact:true }).first().waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole("button", { name:"Members", exact:true }).focus();
  await page.keyboard.press("Enter");
  assert.ok(await page.evaluate(() => document.activeElement.closest("details")?.open));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole("button", { name:"Expenses", exact:true }).click();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "My expenses");
  await page.setViewportSize({ width:390, height:844 });
  await page.getByText("Add expense", { exact:true }).focus();
  await page.keyboard.press("Enter");
  await page.getByText("Utilities", { exact:true }).click();
  assert.ok(await page.getByRole("radio", { name:"Utilities" }).isChecked());
  await page.getByRole("radio", { name:"Utilities" }).press("ArrowLeft");
  assert.ok(await page.getByRole("radio", { name:"Rent" }).isChecked());
  assert.equal(await page.getByLabel(/Repeat through/).count(), 0);
  await page.getByLabel("Item", { exact:true }).fill("Rent");
  await page.getByLabel("Amount per occurrence (£)").fill("100.29");
  await page.getByLabel("First due date").fill("2027-01-31");
  await page.getByRole("combobox", { name:"Repeat", exact:true }).selectOption("monthly");
  await page.getByLabel(/Repeat through/).fill("2027-03-31");
  await page.getByRole("button",{ name:"Add to household records" }).click();
  await page.getByText("Home records updated.").waitFor();
  assert.equal(expense.p_amount,10029);
  assert.equal(expense.p_allocations[0].memberId,memberId);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width:320, height:740 });
  await page.getByRole("link", { name:/Rent.*70.29 left/ }).click();
  const bar = page.getByRole("progressbar", { name:"Your share recorded" });
  assert.equal(await bar.getAttribute("aria-valuetext"), "£30.00 of £100.29");
  await page.getByText("Contribution history (1)").click();
  await page.getByText("Correct or delete").click();
  await page.getByLabel("Corrected amount (£)").fill("101");
  await page.getByText("Save correction").click();
  await page.getByText("Maximum correction is £100.29.").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width:390, height:844 });
  await page.getByText("Move-in checklist",{exact:true}).click();
  const checklist = page.locator("details").filter({has:page.getByText("Move-in checklist",{exact:true})});
  await checklist.getByLabel("Title").fill("Read meters");
  await checklist.getByLabel("Date").fill("2027-01-31");
  await checklist.getByRole("button",{ name:"Add entry" }).click();
  await page.getByText("Private records updated.").waitFor();
  assert.equal(entry.p_kind,"move-in");
  await page.setViewportSize({ width:320, height:740 });
  const task = page.getByRole("checkbox", { name:/Read meters/ });
  await task.focus();
  await page.keyboard.press("Space");
  await page.getByText("1 of 1 done").waitFor();
  assert.ok(await task.isChecked());
  assert.equal(entry.p_done,true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width:390, height:844 });
  await page.getByText("True Cost versus recorded expenses").click();
  await page.getByText("Save a forecast for future months").click();
  await page.getByLabel("Forecast name").fill("Example");
  await page.getByLabel("Weekly rent (£)").fill("120");
  await page.getByLabel("Monthly extras (£)").fill("10.29");
  await page.getByLabel("Low extras (£)").fill("5");
  await page.getByLabel("High extras (£)").fill("20");
  await page.getByRole("button",{name:"Save forecast"}).click();
  await page.getByText("Private records updated.").waitFor();
  assert.equal(forecast.p_version,"true-cost-v1");
  assert.equal(forecast.p_prediction,53029);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({ colorScheme:"light" });
  await page.setViewportSize({ width:1280, height:850 });
  await page.getByRole("button", { name:"Documents", exact:true }).click();
  await page.getByText("No private documents uploaded.").waitFor();
  await page.getByText("Deleted after 7 days").waitFor();
  await page.getByText("£19.01 over forecast").waitFor();
  const issues = [];
  for (const [width, colorScheme] of [[320,"dark"], [390,"light"], [768,"dark"], [1280,"light"]]) {
    await page.setViewportSize({ width, height:800 });
    await page.emulateMedia({ colorScheme });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow at " + width);
    if (width === 320 || width === 1280) {
      const { violations } = await new AxeBuilder({ page }).analyze();
      issues.push(...violations.map(v => [width, v.id, v.nodes.map(n => n.target)]));
    }
  }
  assert.deepEqual(issues, []);
  await page.goto(origin + "/notifications");
  await page.getByRole("button", { name:"1 unread" }).click();
  await page.getByLabel("Filter by category").selectOption("financial");
  const update = page.getByRole("link", { name:"Open update" });
  assert.equal(await update.getAttribute("href"), "/my-home");
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height:800 });
    await page.emulateMedia({ colorScheme:width === 320 ? "dark" : "light" });
    if (width === 320) {
      const read = await page.getByRole("button",{ name:"Mark as read", exact:true }).boundingBox();
      const kriby = await page.locator(".kriby-launch").boundingBox();
      assert.ok(read.y + read.height < kriby.y);
    }
    const preferences = page.getByText("Delivery and alert preferences", { exact:true });
    await page.getByRole("button", { name:"Settings", exact:true }).click();
    assert.ok(await preferences.evaluate(el => el === document.activeElement));
    await page.getByText("Alert categories (1)").click();
    const email = page.getByLabel("Send email notifications");
    await email.check();
    await page.getByLabel("Email frequency").selectOption("daily");
    await page.getByLabel("Digest delivery time").waitFor();
    await page.getByRole("button", { name:"Discard", exact:true }).click();
    assert.ok(!await email.isChecked());
    const scan = await new AxeBuilder({page}).include("#delivery-settings").analyze();
    assert.deepEqual(scan.violations.map(v => [v.id,v.nodes.map(n => n.target)]), []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await preferences.click();
  }
  await update.click();
  await page.waitForURL(origin + "/my-home");
  await page.goto(origin + "/pricing");
  const compare = page.getByRole("navigation", { name:"Compare prices" });
  await compare.waitFor();
  for (const width of [320,1280]) {
    await page.setViewportSize({ width, height:800 });
    await page.emulateMedia({ colorScheme:width === 320 ? "dark" : "light" });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const scan = await new AxeBuilder({ page }).include(".plans-content").analyze();
    assert.deepEqual(scan.violations.map(v => [v.id,v.nodes.map(n => n.target)]), []);
  }
  await compare.getByRole("link", { name:/every 3 months/ }).click();
  const offer = page.locator("#offer-" + memberId);
  assert.ok(await offer.evaluate(el => document.activeElement === el));
  const checkout = offer.getByRole("button");
  assert.ok(await checkout.isDisabled());
  await offer.getByRole("checkbox").check();
  assert.ok(await checkout.isEnabled());
  await page.goto(origin + "/pricing/return?purchase=" + home.id);
  await page.getByText(/Waiting for payment confirmation/).waitFor();
  purchaseStatus = "refunded";
  await page.getByRole("button", { name:"Check again" }).click();
  await page.getByText("This payment has been refunded.").waitFor();
  assert.equal(await page.getByRole("main").count(),1);
  assert.deepEqual(errors,[]);
  console.log("My Home passed mobile keyboard, exact pence, desktop, private vault and notification checks.");
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server,"exit");
  }
}
