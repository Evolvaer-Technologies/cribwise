import { checkProfessionalNavigation } from "./professional-navigation.mjs";
import { checkStudio } from "./pulse-smoke.mjs";
// Private, synthetic browser session with intercepted Supabase calls.
import { checkIntentions } from "./intentions-smoke.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

async function checkLauncher(page, control) {
  await control.evaluate(el=>{
    const launch = document.querySelector(".kriby-launch");
    const anchor = Math.min(innerHeight - parseFloat(getComputedStyle(launch).bottom), innerHeight-100);
    window.scrollBy({top:el.getBoundingClientRect().bottom-anchor,behavior:"instant"});
    el.focus({preventScroll:true});
  });
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const box = await page.locator(".kriby-launch").boundingBox();
  const target = await control.boundingBox();
  const nav = await page.locator(".mobile-nav").boundingBox();
  if (nav) assert.ok(box.x >= nav.x+nav.width+6);
  else assert.ok(box.x >= target.x+target.width);
  assert.ok(box.y>=0 && box.y+box.height<=page.viewportSize().height);
  assert.ok(box.x>=target.x+target.width || box.y+box.height<=target.y || target.y+target.height<=box.y,
    JSON.stringify({box,target}));
  await control.click({trial:true});
}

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
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));

  const votes = [{ comparison_id: "comparison", user_id: memberId, selected_option: "A" }];
  const attendance = [{ viewing_id: "next", user_id: memberId, response: "maybe" }];
  const voteWrites = [];
  const comments = ["First idea", "Second idea", "Third idea", "Can we visit?"].map((body, i) => ({
    id: String(i), created_by: memberId, comparison_id: "comparison", body,
    created_at: i === 0 ? "2025-12-29T12:00:00Z" : "2026-01-01T12:00:00Z",
  }));
  let accountRole = "renter";
  let accessError = 0;
  const requests = [];
  const offer = { id: memberId, name: "Fixture Court", area: "Chester", weeks: 44, beds: 2,
    move: "Sep 2027", source: "OpenRent", published: true, listing_url: "https://example.invalid/flat" };
  const professionalGroupRequests = [];
  let failPost = true;
  const discussionDeletes = [];
  let failVoteRefresh = false;
  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.href === "https://example.invalid/cover.png" && req.resourceType()==="image") {
      assert.equal(req.headers().referer, undefined);
      return route.fulfill({path:"public/houses/0.png",contentType:"image/png"});
    }
    if (url.origin !== "http://127.0.0.1:34822") return route.abort();
    const path = url.pathname;
    if (accountRole !== "renter" && /group/i.test(path)) professionalGroupRequests.push(path);
    if (path.endsWith("/get_cribwise_notification_preferences")) {
      return route.fulfill({json:{categories:["listing","evidence"],emailEnabled:false,pushEnabled:false,
        emailFrequency:"weekly",quietStart:null,quietEnd:null,timezone:"UTC",digestTime:"09:00:00",
        financialThresholdPercent:10}});
    }
    if (path.endsWith("/cribwise_listings")) {
      assert.equal(url.searchParams.get("published"), "eq.true");
      const listings = [offer, { ...offer, id: user.id, beds: 3, image_url:"https://example.invalid/cover.png" }, { ...offer, id: "10100000-0000-4000-8000-000000000001" }];
      return route.fulfill({ json: listings });
    }
    if (path.endsWith("/cribwise_request_contributor_verification")) {
      requests.push(req.postDataJSON());
      return route.fulfill({ json: { role: "agent", verificationStatus: "pending", roleRequest: null,
        claims: [{ listingId: memberId, status: "pending", reviewedAt: null }] } });
    }
    if (accessError && path.endsWith("/cribwise_contributor_profile")) {
      return route.fulfill({ status: accessError, json: { message: "Synthetic access failure" } });
    }
    if (path.endsWith("/cribwise_contributor_profile")) return route.fulfill({
      json: { role: accountRole, verificationStatus: accountRole === "landlord" ? "verified" : "unverified", roleRequest: null,
        claims: accountRole === "landlord" ? [
          { listingId: user.id, status: "pending", reviewedAt: null },
          { listingId: memberId, status: "verified", reviewedAt: "2026-01-01T00:00:00Z" },
        ] : accountRole === "agent" && requests.length ? [
          { listingId: memberId, status: "pending", reviewedAt: null },
          { listingId: "30000000-0000-4000-8000-000000000003", status: "revoked", reviewedAt: null },
        ] : [] },
    });
    if (failVoteRefresh && path.endsWith("/cribwise_group_votes") && req.method() === "GET") {
      failVoteRefresh = false;
      return route.fulfill({ status: 403, json: { message: "Synthetic read failure" } });
    }
    if (path.endsWith("/cribwise_group_votes") && req.method() === "POST") {
      const vote = req.postDataJSON();
      voteWrites.push(vote);
      votes[1] = vote;
      return route.fulfill({ status: 201, body: "" });
    }
    if (path.endsWith("/cribwise_group_discussions")) {
      if (req.method() === "POST") {
        if (failPost) {
          failPost = false;
          return route.fulfill({ status: 403, json: { message: "Synthetic post failure" } });
        }
        comments.push({ ...req.postDataJSON(), id: "mine", created_at: "2026-01-01T13:00:00Z" });
        return route.fulfill({ status: 201, body: "" });
      }
      if (req.method() === "DELETE") {
        discussionDeletes.push(Object.fromEntries(url.searchParams));
        comments.pop();
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: comments });
    }
    if (path.endsWith("/cribwise_group_viewing_responses") && req.method() === "POST") {
      attendance[1] = req.postDataJSON();
      return route.fulfill({ status: 201, body: "" });
    }
    const fixtures = {
      cribwise_group_decision_snapshots: [{ id: "past-choice", comparison_id: "previous", accepted_option: "B",
        created_at: "2026-05-20T11:00:00Z", decision_data: { householdDecisionVersion: "v1",
          comparison: { title: "Previous choice", optionB: { displayName: "Hill flat" } } } }],
      cribwise_group_requirements: [{ id: "pets", group_id: "group", created_by: memberId,
        requirement: { field: "pets_allowed", operator: "equals", value: true } }],
      cribwise_group_requirement_votes: [
        { requirement_id: "pets", user_id: memberId, agreed: true },
        { requirement_id: "pets", user_id: "former", agreed: false },
      ],
      cribwise_group_viewings: [
        { id: "past", comparison_id: "comparison", created_by: user.id, starts_at: "2020-01-01T10:00:00Z", notes: "" },
        { id: "next", comparison_id: "comparison", created_by: user.id, starts_at: "2040-02-01T10:00:00Z", notes: "Meet at the entrance" },
      ],
      cribwise_group_viewing_responses: attendance,
      cribwise_group_votes: votes,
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
  for (const role of ["landlord", "agent"]) {
    accountRole = role;
    await page.goto(origin + "/onboarding?step=3");
    await page.getByRole("heading", { name: `Welcome to your ${role} workspace.` }).waitFor();
    assert.match(await page.locator(".professional-hero").innerText(), role === "agent" ? /agent/i : /landlord/i);
    assert.equal(await page.locator('a[href^="/groups"], .setup-create').count(), 0);
    const choices = page.locator(".listing-start");
    for (const width of [320,1280]) {
      await page.setViewportSize({width,height:900});
      await page.emulateMedia({colorScheme:width===320?"dark":"light"});
      await page.evaluate(()=>document.fonts.ready.then(()=>true));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const launcher = await page.locator(".kriby-launch").boundingBox();
      assert.ok(launcher);
      assert.ok(await page.locator(".professional-publishing p").evaluate((notice,box)=>{
        const range=document.createRange();
        range.selectNodeContents(notice);
        return Array.from(range.getClientRects()).every(rect=>
          rect.right<=box.x || rect.bottom<=box.y || rect.top>=box.y+box.height);
      },launcher));
      const audit=await new AxeBuilder({page}).include(".professional-publishing").analyze();
      assert.deepEqual(audit.violations.map(issue=>issue.id),[]);
      if(process.env.KW_DASHBOARD_SCREENSHOTS)
        await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/welcome-"+role+"-"+width+".png",fullPage:true});
    }
    const agencyLink=choices.getByRole("link",{name:/Preview your agency/});
    assert.equal(await agencyLink.count(),role==="agent"?1:0);
    if (role==="agent") {
      await agencyLink.press("Enter");
      await page.locator("#business-profile details[open]").waitFor();
      await page.getByLabel("Agency name").fill("Fictional agency");
      await page.goto(origin+"/onboarding");
    }
    await choices.getByRole("link",{name:role==="agent"?/Find an existing listing/:/Review pending request/}).click();
    await page.locator("#verification-title").waitFor();
    await page.goto(origin+"/onboarding");
    await choices.getByRole("link",{name:/Prepare a draft/}).press("Enter");
    await page.locator(".listing-steps").waitFor();
    await page.goto(origin+"/onboarding");
    await page.getByRole("link", { name: /Continue to workspace/ }).click();
    await page.getByRole("heading", {name:role==="agent" ? "Agent dashboard" : "Landlord dashboard"}).waitFor();
    if (role==="agent") {
      const tools=page.getByRole("navigation",{name:"Property tools"});
      assert.equal(await tools.getByRole("link",{name:/Represented listings/}).count(),0);
      await tools.getByRole("link",{name:/Agency profile/}).click();
      await page.locator("#business-profile details[open]").waitFor();
      assert.equal(await page.getByLabel("Agency name").inputValue(),"");
      await page.goto(origin+"/");
    }
    const verificationLink = page.getByRole("link", { name: role === "landlord" ? /Review request/ : /Find a listing/ });
    await verificationLink.waitFor();
    const panel = page.locator(".professional-overview .claim-panel");
    if (role === "landlord") {
      const portfolio = page.locator(".portfolio:not(.draft-shelf)");
      await portfolio.getByRole("heading", { name: "Claims for your listings" }).waitFor();
      await portfolio.locator("article").first().getByText("Fixture Court").waitFor();
      assert.equal(await portfolio.locator("article").count(), 2);
      const photo = portfolio.locator(".portfolio-cover img");
      await photo.scrollIntoViewIfNeeded();
      await photo.evaluate(el=>el.decode());
      assert.equal(await portfolio.locator(".portfolio-cover svg").count(),1);
      await checkLauncher(page,portfolio.getByLabel("Claim status"));
      await portfolio.getByLabel("Claim status").selectOption("verified");
      assert.equal(await portfolio.locator("a").getAttribute("href"), "/houses/" + memberId);
      await portfolio.getByLabel("Claim status").selectOption("");
      await panel.getByRole("link", { name: /Review request/ }).waitFor();
      assert.equal(await panel.locator('li[data-state="verified"] strong').innerText(), "1");
      assert.equal(await panel.locator('li[data-state="pending"] strong').innerText(), "1");
      await panel.locator("summary").press("Enter");
      await panel.getByText(/authority is unavailable/).waitFor();
      await panel.locator("summary").press("Enter");
    } else {
      assert.equal(await page.locator(".portfolio").count(), 0);
      await panel.getByRole("link", { name: /Find a listing/ }).waitFor();
      assert.equal(await panel.locator(".claim-ring circle[data-state]").count(), 0);
    }
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('a[href^="/groups"]').count(), 0);
      if (width !== 390) {
        await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
        if (process.env.KW_DASHBOARD_SCREENSHOTS) {
          await page.locator(".workspace-title h1").click();
          await page.evaluate(()=>document.fonts.ready.then(()=>true));
          await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/"+role+"-"+width+".png"});
          if (role==="landlord") {
            await page.locator(".portfolio").evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
            await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/portfolio-"+width+".png"});
          }
        }
        const report = await new AxeBuilder({ page }).include(".professional").analyze();
        assert.deepEqual(report.violations.map(v => [v.id, v.nodes.map(n => n.target)]), []);
      }
    }
    if (process.env.KW_ROLE_SCREENSHOT && role === "landlord") {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.locator(".workspace-title h1").click();
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: process.env.KW_ROLE_SCREENSHOT });
    }
    await verificationLink.click();
    await page.locator("#verification-title").waitFor();
    const settings = page.getByRole("region",{name:"Professional settings"});
    await settings.getByText("Listing claims").waitFor();
    assert.equal(await settings.getByRole("link",{name:/Notification preferences/}).getAttribute("href"),"/notifications#delivery-settings");
    await settings.getByText("Edit preview").click();
    await settings.getByLabel(role==="agent"?"Agency name":"Trading name").fill("Example Homes");
    await settings.getByLabel("Service area").fill("Manchester");
    await settings.getByText("Example Homes",{exact:true}).waitFor();
    for (const width of [320,1280]) {
      await page.setViewportSize({width,height:1040});
      await page.emulateMedia({colorScheme:width===320?"dark":"light"});
      await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const audit=await new AxeBuilder({page}).include(".pro-settings").analyze();
      assert.deepEqual(audit.violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])]),[]);
      if (process.env.KW_DASHBOARD_SCREENSHOTS)
        await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/settings-"+role+"-"+width+".png"});
    }
    await settings.getByRole("button",{name:"Clear preview"}).click();
    assert.equal(await settings.getByText("Example Homes",{exact:true}).count(),0);
    await settings.getByRole("button",{name:"Edit display name"}).click();
    await page.getByLabel("Display name").waitFor();
    assert.equal(await page.getByLabel("Profile label").count(),0);
    await page.keyboard.press("Escape");
    const flow = page.locator(".verify-flow");
    if (role === "agent") {
      await page.setViewportSize({ width: 320, height: 780 });
      await flow.getByRole("button", { name: "Find a published listing" }).click();
      const search = flow.getByRole("searchbox");
      await search.fill("no such home");
      await flow.getByText(/No matches/).waitFor();
      await search.fill("chester");
      assert.equal(await flow.locator(".verify-option").count(), 2);
      await flow.locator(".verify-option").filter({ hasText: "2 bed" }).getByRole("button").click();
      await flow.getByLabel("Evidence URL").fill("https://example.invalid/agency");
      await flow.getByRole("button", { name: /Review request/ }).click();
      await flow.getByText(/Confirm this is the exact listing/).waitFor();
      if (process.env.KW_VERIFICATION_SCREENSHOT) {
        await flow.scrollIntoViewIfNeeded();
        await flow.screenshot({ path: process.env.KW_VERIFICATION_SCREENSHOT });
      }
      assert.equal(requests.length, 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const report = await new AxeBuilder({ page }).include(".verify-flow").analyze();
      assert.deepEqual(report.violations.map(v => [v.id, v.nodes.map(n => n.target)]), []);
      await flow.getByRole("button", { name: "Request verification" }).click();
      await flow.getByText(/awaiting review/).waitFor();
      assert.deepEqual(requests, [{ p_listing_id: memberId, p_evidence: "https://example.invalid/agency",
        p_legal_name: null, p_registration_number: null, p_document: null }]);
    }
    assert.equal(await flow.getByRole("button").count(), 0);
    assert.equal(await page.locator('a[href^="/groups"], .profile-grid').count(), 0);
    await page.goto(origin + "/groups?invite=" + user.id);
    await page.waitForURL(origin + "/");
    await page.locator(".workspace-title").waitFor();
    if (role === "agent") {
      const cards = page.locator(".portfolio");
      await page.getByRole("link",{name:/Represented listings/}).press("Enter");
      await page.waitForURL(origin+"/#portfolio-title");
      await cards.getByText("Claims for represented listings").waitFor();
      await cards.getByText(/permission to act for a client/).waitFor();
      await cards.getByText("Listing unavailable").waitFor();
      assert.equal(await cards.locator("article").count(), 2);
      assert.equal(await cards.locator("a").count(), 1);
      await cards.getByRole("searchbox").fill("00000003");
      await cards.getByText("Claim · revoked").waitFor();
      assert.equal(await cards.locator("a").count(), 0);
    }
    await page.goto(origin + "/compare");
    await page.locator(".compare-hero").first().waitFor();
    assert.equal(await page.locator("#votes, .household-plan").count(), 0);
    await page.goto(origin + "/community");
    await page.getByRole("textbox", { name: "Your post" }).waitFor();
    assert.equal(await page.locator('.room-switch, a[href^="/groups"]').count(), 0);
    await page.goto(origin + "/community?sample=1");
    await page.locator("#ask").waitFor();
    assert.equal(await page.locator(".room-preview, .room-picker").count(), 0);
    await checkStudio(page,origin,role);
    await checkProfessionalNavigation(page,origin,role);
  }
  await page.emulateMedia({ colorScheme: "dark" });
  // Simulate another tab replacing the active session without reloading this page.
  async function switchAccount(id, role) {
    accountRole = role;
    await page.evaluate(id => {
      const key = "sb-127-auth-token";
      const session = JSON.parse(localStorage.getItem(key));
      session.user.id = id;
      session.access_token = "synthetic-" + id;
      localStorage.setItem(key, JSON.stringify(session));
      const channel = new BroadcastChannel(key);
      channel.postMessage({ event: "SIGNED_IN", session });
      channel.close();
    }, id);
  }
  accountRole = "landlord";
  await page.goto(origin + "/");
  await page.goto(origin + "/professional-analytics");
  const overview = page.getByRole("region",{name:"Enquiries and viewings"});
  await overview.getByText("46%").waitFor();
  for (const width of [320,1280]) for (const colorScheme of ["light","dark"]) {
    await page.setViewportSize({width,height:width===320?1140:920});
    await page.emulateMedia({colorScheme});
    await overview.getByRole("button",{name:"Pulse views"}).click();
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    const palette = await page.locator(".pa-page").evaluate(el=>{
      const css = getComputedStyle(el);
      return ["--paper","--card","--copy","--accent"].map(token=>css.getPropertyValue(token).trim());
    });
    assert.ok(palette.every(Boolean));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const audit = await new AxeBuilder({page}).include(".pa-page").analyze();
    assert.deepEqual(audit.violations.map(issue=>[issue.id,issue.nodes.slice(0,3).map(node=>node.target)]),[]);
    if(process.env.KW_DASHBOARD_SCREENSHOTS)
      await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS + "/analytics-"+width+"-"+colorScheme+".png"});
  }
  await page.goto(origin + "/viewings");
  const inbox = page.locator(".viewing-inbox");
  await inbox.getByText("No viewing requests yet.").waitFor();
  await page.goto(origin + "/messages");
  await inbox.getByRole("button",{name:"Try an example enquiry"}).click();
  await inbox.getByRole("log").getByText(/Example enquiry/).waitFor();
  await inbox.getByRole("button",{name:/Unread.*1/}).waitFor();
  await page.reload();
  await inbox.getByText("No conversations yet.").waitFor();
  await page.goto(origin + "/houses/demo-oak");
  const contact = page.locator(".view-contact");
  await contact.getByRole("button",{name:"Viewings",exact:true}).click();
  await contact.getByRole("combobox").selectOption("renter");
  await contact.getByLabel(/Preferred date/).fill("2099-02-01T10:30");
  await contact.getByRole("button",{name:"Request viewing"}).click();
  await contact.getByRole("combobox").selectOption("professional");
  await contact.getByRole("link",{name:/My viewings/}).click();
  const queues = inbox.getByRole("group",{name:"Viewing queues"});
  await queues.getByRole("button",{name:/1.*Pending/}).click();
  await inbox.getByRole("button",{name:"Confirm",exact:true}).click();
  await queues.getByRole("button",{name:/1.*Confirmed/}).click();
  await inbox.getByRole("button",{name:"Next month"}).click();
  await inbox.getByText("March 2099").waitFor();
  await inbox.getByRole("button",{name:/Next viewing/}).click();
  await inbox.getByRole("button",{name:"1 February 2099",pressed:true}).waitFor();
  for (const width of [320,1280]) for (const colorScheme of ["light","dark"]) {
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({colorScheme});
    assert.equal(await inbox.locator(".view-contact").first().evaluate(el=>getComputedStyle(el).backgroundColor),
      colorScheme==="dark" ? "rgb(38, 41, 60)" : "rgb(255, 255, 255)");
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const results = await new AxeBuilder({page}).include(".viewing-inbox").analyze();
    assert.deepEqual(results.violations.map(issue=>[issue.id,issue.nodes.map(node=>node.target)]),[]);
    if (process.env.KW_DASHBOARD_SCREENSHOTS && colorScheme===(width===320?"dark":"light")) {
      await inbox.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
      await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/viewings-"+width+".png"});
      if (width===320) {
        await contact.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/appointment-320.png"});
      }
    }
    await checkLauncher(page,inbox.getByRole("button",{name:"Next month"}));
  }
  await contact.getByText("Reschedule").click();
  await contact.getByLabel(/Preferred date/).fill("2099-03-05T14:30");
  await contact.getByRole("button",{name:"Suggest new time"}).click();
  await queues.getByRole("button",{name:/1.*Time changes/}).click();
  await inbox.getByRole("button",{name:"1 February 2099"}).waitFor();
  await contact.getByRole("combobox").selectOption("renter");
  await contact.getByRole("button",{name:"Accept new time"}).click();
  await queues.getByRole("button",{name:/0.*Time changes/}).waitFor();
  await queues.getByRole("button",{name:/1.*Confirmed/}).click();
  await inbox.getByRole("button",{name:"5 March 2099"}).waitFor();
  await inbox.getByRole("tab",{name:/Messages/}).click();
  const composer = contact.getByRole("textbox");
  await composer.fill("Could I visit Oak House this week?");
  await contact.getByRole("button",{name:"Send preview"}).click();
  await contact.getByRole("combobox").selectOption("professional");
  const filters = inbox.getByRole("group",{name:"Conversation filters"});
  await filters.getByRole("button",{name:/Unread.*1/}).click();
  await inbox.getByRole("button",{name:/Oak House.*1 unread/}).click();
  await filters.getByRole("button",{name:/Unread.*0/}).waitFor();
  await contact.getByText("Could I visit Oak House this week?").waitFor();
  await filters.getByRole("button",{name:/Needs reply.*1/}).click();
  await composer.fill("Hello!");
  await contact.getByRole("button",{name:"Viewing times"}).click();
  assert.match(await composer.inputValue(),/^Hello!\nWhich days/);
  assert.equal(await contact.getByRole("log").locator("p").count(),1);
  for (const width of [320,1280]) for (const colorScheme of ["light","dark"]) {
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({colorScheme});
    assert.equal(await inbox.locator(".view-contact").first().evaluate(el=>getComputedStyle(el).backgroundColor),
      colorScheme==="dark" ? "rgb(38, 41, 60)" : "rgb(255, 255, 255)");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const audit = await new AxeBuilder({page}).include(".viewing-inbox").analyze();
    assert.deepEqual(audit.violations.map(issue=>[issue.id,issue.nodes.map(node=>node.target)]),[]);
    if (process.env.KW_DASHBOARD_SCREENSHOTS && colorScheme===(width===320?"dark":"light")) {
      await inbox.locator(".view-switch").evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
      await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/enquiries-"+width+".png"});
      if (width===320) {
        await composer.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/reply-320.png"});
      }
    }
  }
  await contact.getByRole("button",{name:"Send preview"}).click();
  await filters.getByRole("button",{name:/Needs reply.*0/}).waitFor();
  await filters.getByRole("button",{name:/Upcoming viewing.*1/}).click();
  await composer.fill("x".repeat(600));
  assert.ok(await contact.getByRole("button",{name:"Viewing times"}).isDisabled());
  await page.goto(origin + "/");
  const portfolio = page.locator(".portfolio:not(.draft-shelf)");
  await portfolio.getByText("Claims for your listings").waitFor();
  await page.getByRole("link",{name:/Prepare listing/}).click();
  const wizard = page.locator(".professional-listing-preview");
  const step = name=>wizard.getByRole("button",{name,exact:true}).click();
  async function checkStep(name) {
    for (const width of [320,1280]) {
      await page.setViewportSize({width,height:860});
      await page.emulateMedia({colorScheme:width===320?"dark":"light"});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.ok(await wizard.locator(".listing-steps button").evaluateAll(steps=>
        steps.every(step=>step.scrollWidth<=step.clientWidth+1)));
      const audit=await new AxeBuilder({page}).include(".professional-listing-preview").analyze();
      assert.deepEqual(audit.violations.map(issue=>[issue.id,issue.nodes.map(node=>node.target)]),[]);
      if (process.env.KW_DASHBOARD_SCREENSHOTS) {
        if (["details","rent","review","tenant"].includes(name)) {
          await wizard.locator(name==="tenant"?".tenant-preview":name==="review"?".draft-checks":".listing-options").first()
            .evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().top-100,behavior:"instant"}));
        } else await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
        await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/listing-"+name+"-"+width+".png"});
      }
    }
  }
  await wizard.waitFor();
  await checkStep("type");
  await wizard.getByRole("button",{name:/Multiple rooms/}).click();
  await step("Next · Details →");
  await page.getByLabel("Listing title").fill("Private draft");
  await wizard.getByText("Amenities and house rules").click();
  await wizard.getByRole("button",{name:/Garden/}).click();
  await wizard.getByLabel("Pets").selectOption("By agreement");
  await checkStep("details");
  assert.equal(await page.getByRole("main").count(),1);
  await step("Rent");
  await page.getByLabel("Room 1 monthly rent").fill("722.50");
  const firstTerms = wizard.locator(".listing-options").first();
  await firstTerms.locator("summary").click();
  await firstTerms.getByLabel("Furnishing").selectOption("Furnished");
  await firstTerms.getByLabel("Available from").fill("2028-09-01");
  await firstTerms.getByLabel("Minimum tenancy").fill("44");
  await firstTerms.getByLabel("Refundable deposit").fill("0");
  await firstTerms.getByRole("combobox",{name:"Bills",exact:true}).selectOption("Partly included");
  await firstTerms.getByLabel("Estimated extra bills").fill("57.90");
  await checkStep("rent");
  await step("Photos");
  const picker = wizard.locator('input[type=file]');
  await picker.setInputFiles({name:"broken.png",mimeType:"image/png",buffer:Buffer.from("broken")});
  await wizard.getByRole("alert").waitFor();
  await picker.setInputFiles(["public/houses/0.png","public/houses/1.png"]);
  await wizard.getByText("Make cover").waitFor();
  await checkStep("photos");
  await step("Make cover");
  await wizard.getByRole("button",{name:"Remove photo 2"}).click();
  await step("Review");
  await wizard.getByText("£722.50 / month").waitFor();
  await wizard.getByText("Rent missing").waitFor();
  await wizard.getByRole("button",{name:"View photo 1"}).waitFor();
  await wizard.getByText("£57.90").waitFor();
  await wizard.getByText("£0.00").waitFor();
  await wizard.getByText("44 weeks").waitFor();
  await wizard.getByText("Garden",{exact:true}).waitFor();
  await checkStep("review");
  await step("Tenant preview");
  const tenant = wizard.getByRole("article",{name:"Private tenant preview"});
  await tenant.getByText("£722.50 / month").waitFor();
  await tenant.getByText("£57.90").waitFor();
  await checkStep("tenant");
  await tenant.getByLabel("Choose a room").selectOption("1");
  await tenant.getByText("Rent unavailable").waitFor();
  assert.equal(await tenant.getByText("£57.90").count(),0);
  await step("Draft review");
  await page.getByRole("button",{name:/Keep draft/}).click();
  await page.getByRole("link",{name:/Back to dashboard/}).click();
  const drafts = page.locator(".draft-shelf");
  await drafts.getByLabel("Draft progress").selectOption("Rent");
  await drafts.getByText("Check Room 2 · rent").waitFor();
  for (const width of [320,1280]) {
    await page.setViewportSize({width,height:860});
    await page.emulateMedia({colorScheme:width===320?"dark":"light"});
    await drafts.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const audit = await new AxeBuilder({page}).include(".draft-shelf").analyze();
    assert.deepEqual(audit.violations.map(issue=>issue.id),[]);
    if (process.env.KW_DASHBOARD_SCREENSHOTS)
      await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/drafts-"+width+".png"});
  }
  await drafts.getByText("Private draft",{exact:true}).waitFor();
  assert.equal(await portfolio.getByText("Private draft").count(),0);
  await drafts.getByText(/Resume draft/).click();
  await step("Photos");
  assert.equal(await wizard.locator(".photo-tile").count(),0);
  await step("Rent");
  assert.equal(await page.getByLabel("Room 1 monthly rent").inputValue(),"722.50");
  await firstTerms.locator("summary").click();
  assert.equal(await firstTerms.getByLabel("Available from").inputValue(),"2028-09-01");
  assert.equal(await firstTerms.getByLabel("Estimated extra bills").inputValue(),"57.90");
  await step("Details");
  await wizard.getByText("Amenities and house rules").click();
  assert.equal(await wizard.getByLabel("Pets").inputValue(),"By agreement");
  await page.getByLabel("Listing title").fill("Updated draft");
  await page.getByRole("button",{name:"Update draft"}).click();
  await page.getByRole("link",{name:/Back to dashboard/}).click();
  await drafts.getByText("Updated draft").waitFor();
  const scan = await new AxeBuilder({page}).include(".draft-shelf").analyze();
  assert.deepEqual(scan.violations.map(v=>v.id),[]);
  assert.equal(await drafts.locator("article").count(),1);
  await drafts.getByText("Discard").click();
  await drafts.getByText("Keep draft").click();
  await portfolio.getByRole("searchbox").fill("private filter");
  await switchAccount(memberId, "agent");
  await portfolio.getByText("Claims for represented listings").waitFor();
  assert.equal(await drafts.count(),0);
  assert.equal(await portfolio.getByRole("searchbox").inputValue(), "");
  assert.equal(await portfolio.getByText("Claim · verified").count(), 0);
  await switchAccount(user.id, "renter");
  await portfolio.waitFor({ state: "detached" });
  await page.locator('.mobile-nav a[href="/compare"]').waitFor({ state: "attached" });
  for (const [status, text] of [[401, "Your session has expired"], [403, "You don’t have access"]]) {
    accessError = status;
    await page.goto(origin + "/");
    await page.getByText(text).waitFor();
    assert.equal(await page.locator(".professional").count(), 0);
  }
  accessError = 0;
  accountRole = "unknown";
  await page.goto(origin + "/groups?private=1");
  await page.getByText(/couldn’t load your account role/).waitFor();
  assert.equal(await page.locator(".portfolio").count(), 0);
  assert.deepEqual(professionalGroupRequests, []);
  accountRole = "renter";
  await page.goto(origin + "/");
  await page.locator('.mobile-nav a[href="/compare"]').waitFor({ state: "attached" });
  assert.equal(await page.locator(".professional, .portfolio").count(), 0);
  await page.goto(origin + "/onboarding");
  await page.getByRole("link", { name: /^Discover Find homes/ }).waitFor();
  assert.equal(await page.locator(".portfolio").count(), 0);
  console.log("Professional onboarding, navigation, profile, invitations and renter fallback checks passed.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/groups?private=1#private-budget");
  const search = page.getByRole("searchbox", { name: "Find a group" });
  await search.fill("second");
  assert.equal(await page.getByRole("button", { name: "Test household" }).count(), 0);
  await search.clear();
  await page.getByText("Join with a link").click();
  const invitation = page.getByLabel("Invitation link", { exact: true });
  for (const invalid of ["https://example.invalid/groups?invite=" + user.id, origin + "/groups?invite=bad"]) {
    await invitation.fill(invalid);
    await page.getByRole("button", { name: "Join group", exact: true }).click();
    await page.getByText("Paste a complete group invitation from this site.").waitFor();
    assert.equal(page.url(), origin + "/groups?private=1#private-budget");
  }
  await invitation.clear();
  await page.getByText("Join with a link").click();
  const create = page.getByRole("button", { name: "New private group" });
  await create.click();
  await page.getByLabel("Group name").fill("Flat 12");
  await page.locator(".group-name-preview").getByText("Flat 12").waitFor();
  assert.equal(await page.getByRole("button", { name: "Create group" }).isEnabled(), true);
  await create.click();
  await page.getByRole("button", { name: "Test household" }).click();
  const weekly = page.getByLabel(/Private maximum weekly/);
  await weekly.fill("128.03");
  await page.locator(".group-activity").getByText("1 comparison").waitFor();
  assert.equal(await page.locator(".group-activity").count(), 1);
  await page.getByText("Move-in and tenancy", { exact: true }).click();
  await page.getByLabel(/Private upfront/).fill("0");
  await page.getByText("Destinations · Only you").click();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const name of ["Homes","Members","Priorities","Votes","Viewings","Budget"]) {
      await page.getByRole("tab", { name, exact:true }).click();
      await page.getByRole("tabpanel", { name, exact:true }).waitFor();
      if (name === "Budget") {
        await page.locator(".limit-preview").getByText("£0.00").waitFor();
        await page.locator(".limit-preview").getByText("£128.03").waitFor();
        await page.locator(".report-ring").getByText("0/2", { exact: true }).waitFor();
        await page.getByLabel("Total weekly expense (£)").fill("240");
        await page.getByRole("radio", { name: /Weighted/ }).check();
        await page.getByLabel("You weight").fill("2");
        await page.getByLabel("Household member 2 weight").fill("1");
        await page.locator(".allocation-preview").getByText("£160.00").waitFor();
        await page.getByRole("radio", { name: /Equal Split evenly/ }).check();
        await page.locator(".allocation-preview").getByText("£120.00").first().waitFor();
      }
      if (name === "Priorities") {
        const card = page.locator(".requirement-card");
        await card.getByText("Waiting for replies").waitFor();
        assert.deepEqual(await card.locator(".agreement-key span").allTextContents(), ["1 agree", "0 disagree", "1 pending"]);
        await page.getByText("New proposal", { exact: true }).click();
        const preferences = page.locator("details").filter({ has: page.getByText("Your preferences for this group", { exact: true }) }).last();
        if (!await preferences.evaluate(element => element.open)) await preferences.locator("summary").first().click();
        const scale = preferences.locator(".priority-scale");
        if (!await scale.isVisible()) await preferences.getByText("Nice to have", { exact: true }).click();
        await scale.getByRole("button", { name: "Importance 5 of 5" }).click();
        await scale.getByText("Top priority · 5/5").waitFor();
      }
      if (name === "Homes") {
        await page.getByText("A costs £5 less in rent per week").waitFor();
        assert.equal(await page.getByText("Bills unknown").count(), 2);
        await page.getByRole("button", { name: "Which suits our budget?" }).click();
        await page.getByRole("button", { name: /Next · Add two/ }).click();
        await page.getByRole("button", { name: /Edit question/ }).click();
        await page.getByLabel("Question", { exact: true }).clear();
      }
      if (name === "Votes") {
        const ballot = page.getByRole("group", { name: "Your vote for Two homes" });
        const record = page.getByRole("button", { name: "Record agreed decision snapshot" });
        if (width === 320) {
          await page.getByText("Option A leads", { exact: true }).waitFor();
          assert.equal(await record.count(), 0);
          assert.deepEqual(await page.locator(".ballot-counts span").allTextContents(), ["A · 1", "B · 0", "1 pending"]);
          await ballot.getByText("£125/wk").waitFor();
          failVoteRefresh = true;
          await ballot.getByRole("button", { name: "Vote for B · Oak flat" }).click();
          const retry = page.getByRole("button", { name: "Retry loading votes" });
          await retry.waitFor();
          assert.equal(await ballot.count(), 0);
          assert.equal(await record.count(), 0);
          await retry.click();
          await page.getByText("Tied", { exact: true }).waitFor();
          assert.deepEqual(await page.locator(".ballot-counts span").allTextContents(), ["A · 1", "B · 1", "0 pending"]);
          assert.equal(await record.count(), 0);
          await ballot.getByRole("button", { name: "Vote for A · Garden house" }).click();
          await page.getByText("Unanimous · Option A").waitFor();
          assert.deepEqual(voteWrites, ["B", "A"].map(selected_option => ({
            comparison_id: "comparison", group_id: "group", user_id: user.id, selected_option,
          })));
        }
        await record.waitFor();
        if (width === 320) await page.getByText("Add feedback · Private").click();
        await page.getByRole("button", { name: "Better than expected" }).click();
        await page.getByRole("button", { name: "4 out of 5" }).click();
        await page.getByRole("button", { name: "Save privately" }).waitFor();
        await page.getByText("Everyone chose Garden house").waitFor();
        if (width === 320) {
          const chat = page.getByRole("region", { name: "Discussion for Two homes" });
          const field = chat.getByLabel("Add to this discussion");
          const send = chat.getByRole("button", { name: "Post message" });
          const remove = chat.getByRole("button", { name: "Remove message" });
          assert.equal(await remove.count(), 0);
          assert.equal(await chat.locator(".discussion-day").count(), 1);
          await chat.getByRole("button", { name: "Show 1 earlier" }).click();
          assert.equal(await chat.locator(".discussion-day").count(), 2);
          await chat.getByText("First idea").waitFor();
          const sendBox = await send.boundingBox();
          const kribyBox = await page.locator(".kriby-launch").boundingBox();
          assert.ok(sendBox.x + sendBox.width < kribyBox.x);
          await field.fill("   ");
          assert.equal(await send.isDisabled(), true);
          await field.clear();
          await chat.getByText("Are bills included?").click();
          assert.equal(await field.inputValue(), "Are bills included?");
          await field.press("End");
          await field.press("Enter");
          await field.pressSequentially("Thanks!");
          await send.click();
          await chat.getByRole("alert").waitFor();
          assert.equal(await field.inputValue(), "Are bills included?\nThanks!");
          await field.press("Control+Enter");
          await remove.waitFor();
          assert.equal(await field.inputValue(), "");
          assert.equal(comments.at(-1).created_by, user.id);
          assert.equal(comments.at(-1).comparison_id, "comparison");
          assert.equal(comments.at(-1).group_id, "group");
          await remove.click();
          await chat.getByText("Cancel").click();
          assert.equal(discussionDeletes.length, 0);
          await remove.click();
          await chat.getByRole("button", { name: "Yes, remove" }).click();
          await chat.getByText("Are bills included? Thanks!").waitFor({ state: "detached" });
          assert.deepEqual(discussionDeletes, [{ id: "eq.mine", created_by: "eq." + user.id,
            comparison_id: "eq.comparison", group_id: "eq.group" }]);
        }
        assert.equal(await ballot.getByRole("button", { name: "Vote for A · Garden house" }).getAttribute("aria-pressed"), "true");
      }
      if (name === "Viewings") {
        const schedule = page.getByRole("region", { name: "Viewing schedule" });
        const first = schedule.getByRole("article").first();
        await first.getByText("Upcoming").waitFor();
        if (width === 320) {
          await first.getByText("1 of 2 replied").waitFor();
          await first.getByRole("button", { name: /Attending/ }).click();
          await first.getByText("2 of 2 replied").waitFor();
          assert.deepEqual(attendance[1], { viewing_id: "next", group_id: "group", user_id: user.id, response: "attending" });
          await first.getByText(/Viewing checklist/).click();
          await first.getByLabel(/Confirm rent/).check();
          await first.getByRole("button", { name: "Remaining · 5" }).click();
          assert.equal(await first.getByRole("checkbox").count(), 5);
          await first.getByRole("button", { name: "Remaining · 5" }).click();
          assert.equal(await first.getByLabel(/Confirm rent/).isChecked(), true);
          await schedule.getByRole("button", { name: "+ Propose a viewing" }).click();
          await schedule.getByLabel("Proposed date and time").waitFor();
        }
        await first.getByText("Viewing checklist · 1/6").waitFor();
        await schedule.getByRole("article").last().getByText("Viewing checklist · 0/6").waitFor();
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
  await page.getByText("Join with a link").click();
  await invitation.fill(origin + "/groups?invite=" + user.id + "&extra=ignored");
  const accepted = page.waitForRequest(request =>
    request.url().endsWith("/rpc/accept_cribwise_group_invite") && request.method() === "POST");
  await page.getByRole("button", { name: "Join group", exact: true }).click();
  assert.deepEqual((await accepted).postDataJSON(), { p_token: user.id });
  await page.getByText("You joined the group.").waitFor();
  assert.equal(page.url(), origin + "/groups?private=1");
  await page.goto(origin + "/groups");
  const demo = page.getByRole("region", { name: "Example vote as Sam" });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await demo.getByRole("button", { name: "Next example home" }).click();
    await demo.getByText("Oak House").waitFor();
    await demo.getByText("Try voting as Sam").click();
    await page.getByRole("button", { name: "Remove Sam’s vote for Oak House" }).waitFor();
    const sam = page.locator("#members li").filter({ hasText: "Sam" });
    await sam.getByText("£17 over").waitFor();
    assert.equal(await sam.locator(".member-spend").getAttribute("data-over"), "true");
    assert.equal(await sam.getByRole("link").getAttribute("href"), "#group-home-0");
    await page.locator("#members").getByText("Everyone voted").waitFor();
    const feed = page.locator("#activity");
    const votesOnly = feed.getByRole("button", { name: /^Votes \d+$/ });
    assert.equal(await votesOnly.locator("span").textContent(), "2");
    await votesOnly.click();
    assert.equal(await feed.locator("[data-event=vote]").count(), 2);
    await feed.getByText("Your demo vote", { exact: false }).waitFor();
    for (const [label, href] of [["Comments", "#group-home-0"], ["Homes", "#group-home-2"], ["Invites", "#members"]]) {
      await feed.getByRole("button", { name: new RegExp("^" + label + " [0-9]+$") }).click();
      assert.equal(await feed.getByRole("link").getAttribute("href"), href);
    }
    await feed.getByRole("button", { name: /^All \d+$/ }).click();
    const costs = page.getByRole("group", { name: "Compare costs per person" });
    const oak = page.locator("#group-home-0");
    await oak.getByText("+£818 · full contract").waitFor();
    await costs.getByRole("button", { name: "Weekly" }).click();
    await oak.getByText("+£7 · per week").waitFor();
    await page.locator("#group-home-2").getByText("Lowest weekly cost").waitFor();
    assert.equal(await oak.getAttribute("data-selected"), "true");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await costs.getByRole("button", { name: "Contract" }).click();
    await page.locator("#group-home-1").getByText("Lowest contract total").waitFor();
    await demo.getByText("Undo Sam’s vote").click();
    await sam.getByText("Not voted yet").waitFor();
    assert.equal(await votesOnly.locator("span").textContent(), "1");
    assert.equal(await feed.getByRole("listitem").count(), 4);
    assert.equal(await sam.locator(".member-spend").count(), 0);
    await page.getByRole("button", { name: "Vote for Oak House as Sam" }).waitFor();
    await demo.getByRole("button", { name: "Previous example home" }).click();
    await demo.getByText("The Mill").waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  const planner = page.locator(".household-plan");
  await planner.locator(":scope > summary").click();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await planner.getByText("Your share · 25.0%").waitFor();
    await planner.getByRole("button", { name: "My share" }).click();
    assert.equal(await planner.locator(".split-card").count(), 1);
    await planner.getByRole("button", { name: "Everyone" }).click();
    assert.equal(await planner.locator(".split-card").count(), 4);
    assert.ok(await planner.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  }
  await planner.locator(":scope > summary").click();
  await page.goto(origin + "/groups#chat");
  const panel = page.getByRole("region", { name: "Housemate chat" });
  const draft = panel.getByLabel("Housemate message", { exact: true });
  await panel.getByRole("button", { name: "Compare bills?" }).click();
  assert.equal(await draft.inputValue(), "Compare bills?");
  assert.equal(await panel.getByRole("log").getByText("Compare bills?").count(), 0);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await draft.press("Escape");
    await panel.getByText("Draft", { exact: true }).waitFor();
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await panel.getByRole("button", { name: "Housemate chat" }).click();
    assert.equal(await draft.inputValue(), "Compare bills?");
    const box = await panel.boundingBox();
    const kriby = await page.locator(".kriby-launch").boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height < kriby.y, "Chat clears Kriby at " + width);
    if (width < 761) {
      const nav = await page.locator(".mobile-nav").boundingBox();
      assert.ok(box.y + box.height < nav.y);
    }
  }
  await draft.press("Enter");
  await panel.getByRole("log").getByText("Compare bills?").waitFor();
  assert.equal(await draft.inputValue(), "");
  await page.goto(origin+"/pulse-studio");
  await page.getByText(/requires a landlord or agent/).waitFor();
  await checkIntentions(page, origin);
  await page.goto(origin + "/community");
  const discover = page.locator(".live-feed .discover-link");
  await discover.waitFor();
  for (const colorScheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      assert.equal(await discover.locator(".discover-label").isVisible(), width === 1280);
      const scan = await new AxeBuilder({ page }).include(".discover-link").withRules(["color-contrast"]).analyze();
      assert.deepEqual(scan.violations.map(v => v.nodes.map(n => n.failureSummary)), []);
    }
  }
  console.log("Signed-in Community Discover contrast passed on mobile and desktop in both themes.");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server,"exit");
  }
}
