import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ context, baseURL }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === baseURL && url.pathname !== "/api/extract" ? route.continue() : route.abort();
  });
});

test("homepage navigation reaches unavailable catalogue", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.locator("#cw-nav").getByRole("link", { name: "Homes", exact: true }).click();
  await expect(page).toHaveURL(/\/houses$/);
  await expect(page.getByText(/Listings are temporarily unavailable/)).toBeVisible();
});

test("guest manual creation and editing keep the same comparison", async ({ page }) => {
  await page.goto("/create");
  const names = page.getByPlaceholder("Accommodation name");
  const advance = () => page.getByRole("button", { name: /Continue to/ }).click();
  await names.nth(0).fill("Oak House");
  await names.nth(1).fill("The Mill");
  await advance();
  for (const [index, rent, weeks] of [
    [0, "142", "51"],
    [1, "128", "44"],
  ] as const) {
    await page.getByLabel("Weekly rent (£)").nth(index).fill(rent);
    await page.getByLabel("Contract length (weeks)").nth(index).fill(weeks);
  }
  await advance();
  await advance();
  await page.getByRole("button", { name: "Create comparison" }).click();
  await expect(page.getByText(/Guest comparison\./)).toBeVisible();
  const detail = page.url();
  await expect(page.getByRole("table").first()).toContainText("£7,242");
  await page.getByText("Edit details", { exact: true }).click();
  await names.first().fill("Updated Oak");
  for (let i = 0; i < 3; i++) await advance();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("table").first()).toContainText("Updated Oak");
  await expect(page.getByRole("heading", { name: "Comparison perspectives" })).toBeVisible();
  const perspectiveGrid = page.locator(".comparison-perspective-grid");
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await perspectiveGrid.evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1);
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await perspectiveGrid.evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length)).toBe(3);
  await page.getByText("Preview report", { exact: true }).click();
  await expect(page.locator(".printable-report")).toContainText("Weekly rent: withheld by default");
  await page.getByText("Simulate hypothetical changes", { exact: true }).click();
  await page.getByLabel("Weekly utilities for Updated Oak").fill("20");
  await page.getByLabel("Household size for Updated Oak").fill("2");
  await expect(page.locator(".scenario-result").first()).toContainText("£81.00/week");
  await page.getByRole("button", { name: "Save current snapshot" }).click();
  await expect(page.getByText("Historical snapshot saved to this private comparison.")).toBeVisible();
  await expect(page.getByText(/Historical ·/)).toBeVisible();
});

test("public example and missing AI use local comparisons", async ({ page }) => {
  await page.goto("/c/demo");
  await expect(page.getByText("Sample comparison", { exact: true }).first()).toBeVisible();
  await page.goto("/compare");
  await expect(page.getByText("The Mill costs the least")).toBeVisible();
  await page.getByText("Ask a follow-up question").click();
  await expect(page.getByText(/calculates answers on your device/)).toBeVisible();
  await page
    .getByRole("group", { name: "Cost period" })
    .first()
    .getByRole("button", { name: "Weekly", exact: true })
    .click();
  await expect(page.getByText("Victoria Court costs the least")).toBeVisible();
});

test("appearance switches computed colours", async ({ page }) => {
  await page.goto("/my-comparisons");
  for (const [name, colour] of [
    ["Dark", "rgb(13, 34, 51)"],
    ["Light", "rgb(244, 250, 249)"],
  ]) {
    await page.getByRole("button", { name: /Appearance, currently/ }).click();
    await page.getByRole("button", { name: new RegExp("^" + name) }).click();
    await expect(page.locator("body")).toHaveCSS("background-color", colour);
  }
});

test("shared navbar logo and theme remain consistent across pages", async ({ page }) => {
  for (const route of ["/", "/houses", "/compare", "/community", "/groups", "/profile"]) {
    await page.goto(route);
    const header = page.locator("body > header");
    await expect(header).toBeVisible();
    await expect(header.getByRole("link", { name: "Kribwise home" }).locator("img")).toBeVisible();
    await expect(header).toHaveCSS("background-color", "rgb(9, 11, 27)");
  }
});

test("mobile quick navigation", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Quick navigation" });
  await nav.getByRole("link", { name: "Community" }).click();
  await expect(page).toHaveURL(/\/community$/);
});

test("password recovery is visible and unavailable auth is explicit", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Forgot password?" })).toBeVisible();
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Account access" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  await page.getByRole("button", { name: "Back to log in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByText(/Authentication is unavailable in this preview/)).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`password recovery shares the account theme in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: colorScheme === "dark" ? 375 : 1280, height: 812 });
    await page.emulateMedia({ colorScheme });
    await page.goto("/login");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    const frame = page.locator(".signup");
    const surface = colorScheme === "dark" ? "rgb(16, 17, 28)" : "rgb(255, 255, 255)";
    await expect(frame).toHaveCSS("background-color", surface);
    await expect(page.getByLabel("Email address")).toHaveCSS("background-color", surface);
    await page.goto("/auth/return?mode=recovery&error=expired");
    await expect(frame).toHaveCSS("background-color", surface);
    await expect(frame.getByRole("link", { name: "Back to log in" })).toHaveAttribute("href", "/login");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
}

test("guest can create a temporary housing profile and use it in comparisons", async ({ page }) => {
  await page.goto("/profile");
  await page.getByRole("heading", { name: "Housing profiles" }).waitFor();
  await page.getByRole("button", { name: "+ Add profile" }).click();
  await page.getByLabel("Profile name").fill("Family shortlist");
  await page.getByRole("combobox", { name: /Household type/ }).selectOption("family");
  await page.getByRole("button", { name: "Add requirement" }).click();
  await page.getByRole("button", { name: "Add preference" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  const profileCard = page.locator(".housing-profile-card").filter({ hasText: "Family shortlist" });
  await expect(profileCard).toContainText("family");
  await profileCard.getByRole("button", { name: "Use profile" }).click();
  await page.goto("/compare");
  await expect(page.getByRole("heading", { name: "Family shortlist" })).toBeVisible();
  await expect(page.getByText(/Requirements: \d+ met/).first()).toBeVisible();
  await expect(page.getByText(/Preference match:/).first()).toBeVisible();
  await expect(page.getByText("Trade-off analysis")).toBeVisible();
  await expect(page.getByText(/Evidence coverage:/).first()).toBeVisible();
  await page.goto("/profile");
  await profileCard.getByRole("button", { name: "Edit" }).click();
  const preferenceBuilder = page.locator(".housing-preference-builder");
  await preferenceBuilder.getByLabel("Preference").selectOption("annual_travel_minutes");
  await preferenceBuilder.getByLabel("Desired value").fill("10000");
  await preferenceBuilder.getByLabel("Direction").selectOption("prefer_less");
  await preferenceBuilder.getByRole("button", { name: "Add preference" }).click();
  await page.getByLabel("Maximum monthly expenditure (£)").fill("1800");
  await page.getByLabel("Preferred areas (comma-separated, optional)").fill("Manchester");
  await page.getByRole("button", { name: "Save profile" }).click();
  await page.goto("/compare");
  await expect(page.getByText(/Monthly cap: unknown/).first()).toBeVisible();
  await page.goto("/houses?sample=1");
  await expect(page.getByPlaceholder("My areas")).toBeVisible();
  await page.goto("/profile");
  await page.getByRole("button", { name: "Allow private activity suggestions" }).click();
  await expect(page.getByText(/Guest activity is not saved or used for suggestions/)).toBeVisible();
  await page.getByRole("button", { name: "Pause recommendations" }).click();
  await page.goto("/compare");
  await expect(page.getByText("Recommendation matching is paused for this profile.")).toBeVisible();
  await page.goto("/houses?sample=1");
  await expect(page.getByPlaceholder("My areas")).toHaveCount(0);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Enable recommendations" }).click();
  await page.goto("/compare");
  const commutePlanner = page.locator(".kw-commute");
  await commutePlanner.locator("summary").click();
  const outboundLeg = commutePlanner.getByRole("group", { name: "Outbound" });
  const returnLeg = commutePlanner.getByRole("group", { name: "Return" });
  await outboundLeg.getByLabel("Travel mode").selectOption("walk");
  await outboundLeg.getByLabel("Door-to-door minutes").fill("15");
  await returnLeg.getByLabel("Travel mode").selectOption("walk");
  await returnLeg.getByLabel("Door-to-door minutes").fill("20");
  await expect(page.locator(".housing-match-summary li").filter({ hasText: "Oak House" }))
    .toContainText("Annual travel time");
  await page.goto("/budget");
  const limit = page.getByRole("slider", { name: "Your housing limit" });
  await limit.focus();
  await limit.press("ArrowRight");
  await page.getByRole("button", { name: "Keep budget" }).click();
  await expect(page.getByText("Budget saved to your selected housing profile.", { exact: true })).toBeVisible();
  await page.goto("/compare");
  await expect(page.getByText(/Weekly budget: £\d+ per person/)).toBeVisible();
  await page.goto("/create");
  const names = page.getByPlaceholder("Accommodation name");
  const advance = () => page.getByRole("button", { name: /Continue to/ }).click();
  await names.nth(0).fill("Saved Oak");
  await names.nth(1).fill("Saved Mill");
  await advance();
  for (const index of [0, 1]) {
    await page.getByLabel("Weekly rent (£)").nth(index).fill(index === 0 ? "150" : "165");
    await page.getByLabel("Contract length (weeks)").nth(index).fill("52");
  }
  await advance();
  await advance();
  await page.getByRole("button", { name: "Create comparison" }).click();
  await expect(page.getByRole("heading", { name: "Suitability and evidence" })).toBeVisible();
  await expect(page.getByText(/Private financial limits: monthly unknown/)).toBeVisible();
});

for (const path of [
  "/",
  "/houses?sample=1",
  "/compare",
  "/community",
  "/groups",
  "/login",
  "/login?mode=signup",
]) {
  test("axe " + path, async ({ page }, testInfo) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const { violations } = await new AxeBuilder({ page }).analyze();
    const findings = violations.flatMap((v) => v.nodes.map((n) => ({ rule: v.id, target: n.target })));
    await testInfo.attach("axe.json", {
      body: JSON.stringify(violations),
      contentType: "application/json",
    });
    console.log(path, JSON.stringify(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])));
    expect(findings).toEqual([]);
  });
}

test("manual entry survives a blocked listing and monthly candidates stay out of weekly rent", async ({
  page,
}) => {
  await page.route("**/api/extract", (route) => {
    const { url } = route.request().postDataJSON();
    if (url.endsWith("/blocked"))
      return route.fulfill({
        status: 502,
        json: {
          code: "provider_unavailable",
          error: "Preview unavailable. Enter details manually.",
        },
      });
    return route.fulfill({
      json: {
        sourceUrl: url,
        verified: false,
        fields: { name: "Imported", area: "Manchester" },
        price: { amount: 1250, period: "monthly", basis: "property" },
      },
    });
  });
  await page.goto("/create");
  const imports = page.getByText("Listing link, area and photos", { exact: true });
  await imports.first().click();
  await imports.nth(1).click();
  const links = page.getByLabel("Paste a listing link");
  const names = page.getByPlaceholder("Accommodation name");
  await links.first().fill("https://fixture.example/blocked");
  await page.getByRole("button", { name: "Extract details" }).first().click();
  await expect(page.getByText(/Preview unavailable/)).toBeVisible();
  await names.first().fill("Manual home");
  await names.nth(1).fill("Existing name");
  await links.nth(1).fill("https://fixture.example/monthly");
  await page.getByRole("button", { name: "Extract details" }).nth(1).click();
  await expect(page.getByText(/£1250 monthly for the whole property.*unverified/)).toBeVisible();
  await expect(names.nth(1)).toHaveValue("Existing name");
  const area = page.getByPlaceholder("Neighbourhood, town or city").nth(1);
  await expect(area).toHaveValue("Manchester");
  await area.fill("Corrected");
  const next = () => page.getByRole("button", { name: /Continue to/ }).click();
  await next();
  await expect(page.getByLabel("Weekly rent (£)").nth(1)).toHaveValue("");
  await page.getByLabel("Weekly rent (£)").first().fill("142");
  await next();
  await next();
  await page.getByRole("button", { name: "Create comparison" }).click();
  await expect(page.getByRole("table").first()).toContainText("Corrected");
  await expect(page.getByRole("table").first()).toContainText("Manual home");
});

test("group navigation distinguishes the example from private groups", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const nav = page.locator("#cw-nav");
  await expect(nav.getByText("Private groups")).toHaveAttribute("href", "/groups?private=1");
  await nav.getByRole("link", { name: "Groups", exact: true }).click();
  await expect(page.getByText("Housemate group")).toBeVisible();
  await page.getByText("My private groups →").click();
  await expect(page).toHaveURL(/groups\?private=1$/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Housemate message")).toHaveCount(0);
  await page.goto("/community");
  await expect(page.getByText(/Posts, votes and replies stay in this tab/)).toBeVisible();
});

test("release smoke checks pass against the isolated build", async ({ baseURL }) => {
  const { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, ["../../scripts/smoke.mjs"], {
    env: { NODE_ENV: "test", KW_SMOKE_ORIGIN: baseURL },
    timeout: 20000,
  });
});

test("mobile menu exposes the primary routes and Escape returns focus", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await menu.focus();
  await page.keyboard.press("Enter");
  const nav = page.locator("#cw-nav");
  await expect(nav).toBeVisible();
  for (const [label, href] of Object.entries({
    Homes: "/houses", Compare: "/compare", Community: "/community", Budget: "/budget",
    "Groups": "/groups", "Private groups": "/groups?private=1", Account: "/profile",
  })) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  }
  await page.keyboard.press("Tab");
  await expect(nav.getByText("Homes")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(nav).toBeHidden();
});

for (const theme of ["light", "dark"] as const) {
  for (const width of [375, 1280]) {
    test(`demo components ${theme} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme === "light" ? "dark" : "light" });
      await page.goto("/style-guide/intelligence");
      await page.getByRole("button", { name: /Appearance, currently/ }).click();
      await page.getByRole("button", { name: new RegExp(theme, "i") }).click();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const demo = page.locator('[data-origin="demo"]');
      await expect(demo.getByText(/Illustrative only/)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const card = demo.getByRole("article").first();
      await expect(card).toContainText("Example · The rent covers water. Electricity is separate.");
      await expect(card).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(38, 41, 60)");
      // Keep fixed mobile navigation outside the component snapshot.
      await card.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
      await expect(card).toHaveScreenshot(`cost-${theme}-${width}.png`, {
        animations: "disabled", maxDiffPixelRatio: 0.015,
      });
    });
  }
}

for (const theme of ["light", "dark"] as const) {
  test(`keyboard, reduced motion and axe on ${theme} components`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/style-guide/intelligence");
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const help = page.locator(".kw-help summary");
    await help.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Money due before moving in/)).toBeVisible();
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 812 });
      const scan = async () => {
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
      };
      await scan();
      for (const [label, title] of [
        ["Review evidence", "Example heating evidence"],
        ["Explain included bills", "included bills"],
      ]) {
        const button = page.getByRole("button", { name: label });
        await button.focus();
        await page.keyboard.press("Enter");
        const drawer = page.getByRole("dialog", { name: title });
        await expect(drawer).toBeVisible();
        await expect(drawer.getByRole("button", { name: "Close" })).toBeFocused();
        await expect(drawer).toHaveCSS("animation-name", "none");
        expect(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        await scan();
        await page.keyboard.press(width === 375 ? "Escape" : "Enter");
        await expect(drawer).toBeHidden();
        await expect(button).toBeFocused();
      }
    }
  });
}

for (const [width, theme] of [
  [375, "dark"],
  [1366, "light"],
] as const) {
  test(`Homes passport at ${width}px in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/houses?sample=1");
    await page.getByRole("link", { name: "Oak House", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Oak House" })).toBeVisible();
    await page.getByRole("button", { name: "Next photo" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByAltText("Illustrative kitchen")).toBeVisible();
    await page.getByText("Property characteristics", { exact: true }).click();
    await expect(page.getByText("Garden advertised", { exact: false })).toBeVisible();
    await page.getByText("Tenancy", { exact: true }).click();
    await expect(page.getByText("51 weeks", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Save home", exact: true }).click();
    await page.getByRole("button", { name: "Add to compare", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const report = await new AxeBuilder({ page }).include(".pp").analyze();
    expect(report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await page.getByRole("link", { name: "Back to Homes" }).click();
    await expect(page.getByRole("navigation", { name: "Recently viewed homes" })).toContainText(
      "Oak House",
    );
    await expect(page.getByRole("button", { name: "Saved (1)" })).toBeVisible();
    await page.getByRole("link", { name: "The Mill", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "The Mill" })).toBeVisible();
    await page.getByRole("button", { name: "Add to compare", exact: true }).click();
    await page.getByRole("link", { name: /Compare 2 homes/ }).click();
    await expect(page).toHaveURL(/compare\?homes=oak,mill&sample=1/);
    await expect(page.getByRole("heading", { level: 1, name: "Your shortlist" })).toBeVisible();
    await expect(page.locator("main")).toContainText("Oak House");
    await expect(page.locator("main")).toContainText("The Mill");
  });
}
test("postcode discovery separates historical intelligence from offers", async ({ page }) => {
  const id = "00000000-0000-4000-8000-000000000401";
  await page.route("**/api/properties/**", (route) =>
    route.fulfill({
      json: {
        section: "passport",
        canonicalId: id,
        identity: {
          id,
          level: "building",
          physicalType: "unknown",
          occupancy: "unknown",
          source: "canonical_record",
          verification: "unverified",
          freshness: "unknown",
          confidence: null,
        },
        offers: [],
        facts: [],
        history: [],
        insights: [],
        missing: ["offers"],
        nextOffset: null,
        moreOffers: false,
        moreInsights: false,
      },
    }),
  );
  await page.goto("/houses?q=zz11zz");
  await page.getByRole("link", { name: "Synthetic archive" }).click();
  await expect(page.getByText("No current rental offer is recorded.")).toBeVisible();
  await expect(page.getByText("Availability unconfirmed")).toBeVisible();
  await expect(page.getByText("Photos unavailable")).toBeVisible();
  await expect(page.getByText("0 of 6 key details reported")).toBeVisible();
  await expect(page.locator(".pp .pp-head")).toContainText("building");
});

for (const [path, weekly] of [["/compare", "284"], ["/budget", "284"], ["/groups", "568"]] as const) {
  test("private weekly contributions on " + path, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(path);
    const planner = page.locator(".kw-contributions");
    await planner.locator("summary").click();
    await expect(planner.getByRole("status")).toContainText("Household total · £" + weekly + ".00");
    await planner.getByLabel("Share rent by").selectOption("income");
    await planner.getByLabel("Monthly income (£)").first().fill("7345.21");
    await expect(planner.getByRole("status")).toContainText("Check each amount");
    expect(await planner.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("7345.21");
    await planner.locator("summary").click();
    await expect(planner.locator("input")).toHaveCount(0);
  });
}

test("private shift-aware commute comparison on mobile", async ({page})=>{
 await page.setViewportSize({width:375,height:812});
 await page.goto("/compare");
 const planner=page.locator(".kw-commute");
 await planner.locator("summary").click();
 await planner.getByLabel("Arrive by").fill("22:17");
 await planner.getByLabel("Leave from").fill("06:23");
 for(const day of ["Tuesday","Wednesday","Thursday","Friday"])await planner.getByRole("checkbox",{name:day}).uncheck();
 const outbound=planner.getByRole("group",{name:"Outbound"});
 const returning=planner.getByRole("group",{name:"Return"});
 await outbound.getByLabel("Travel mode").selectOption("cycle");
 await outbound.getByLabel("Door-to-door minutes").fill("15");
 await returning.getByLabel("Travel mode").selectOption("transit");
 await returning.getByLabel("Door-to-door minutes").fill("30");
 await returning.getByLabel("Transfers").fill("1");
 await returning.getByLabel("Single fare").fill("3.00");
 await expect(planner.getByText(/return next day · unknown/)).toBeVisible();
 await returning.locator("summary").first().click();
 await returning.getByLabel("Monday").fill("06:40");
 await returning.getByLabel("Tuesday").fill("-");
 await expect(planner.getByText("Oak House · unavailable")).toBeVisible();
 await returning.getByLabel("Tuesday").fill("06:40");
 await expect(planner.getByText("Oak House · available")).toBeVisible();
 await expect(planner.getByText(/Monthly £13.00 · Annual £156.00/)).toBeVisible();
 await planner.getByLabel("Editing journeys for").selectOption("1");
 await expect(returning.getByLabel("Travel mode")).toHaveValue("");
 await expect(planner.getByLabel("Arrive by")).toHaveValue("22:17");
 expect(await planner.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
 expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).not.toContain("22:17");
 await planner.locator("summary").first().click();
 await expect(planner.locator("input")).toHaveCount(0);
});

for (const path of ["/houses", "/compare", "/budget", "/groups", "/community"]) {
  test("mobile contextual help opens and returns focus on " + path, async ({page}) => {
    await page.setViewportSize({width:375, height:760});
    await page.goto(path);
    const panel = page.locator(".kw-explain").first();
    await panel.getByText(/^More about/).click();
    const trigger = panel.getByRole("button", {name:/^Explain /});
    await trigger.click();
    const drawer = panel.getByRole("dialog");
    await expect(drawer.getByText("What this uses")).toBeVisible();
    await expect(drawer.getByText("Rate or report this explanation")).toBeVisible();
    expect(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });
}

test("mobile community discovery navigates by district without putting a postcode in the URL", async ({page})=>{
  await page.setViewportSize({width:375,height:760});
  await page.goto("/community");
  await page.getByRole("link",{name:"Discover communities"}).click();
  await page.getByLabel("Find a community").fill("M14 6AB");
  await page.getByRole("link",{name:"M14",exact:true}).click();
  await expect(page).toHaveURL(/\/community\/m14$/);
  await expect(page.getByRole("heading",{name:"M14"})).toBeVisible();
  await page.getByRole("link",{name:"Greater Manchester",exact:true}).click();
  await expect(page.getByRole("link",{name:"Bolton · Town"})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test("mobile Join free keeps the default header and footer out of signup", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const watch = () => {
      if (Array.from(document.querySelectorAll("body > .masthead, body > .footer")).some(el => el.getClientRects().length))
        sessionStorage.setItem("default-layout-visible", "yes");
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Join free" }).first().click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(page.locator("body > .masthead, body > .footer")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("default-layout-visible"))).toBeNull();
  await expect(page.locator("body > .masthead, body > .footer")).toHaveCount(0);
});

test("community feed fits mobile screens and keeps filters and posting usable", async ({ page }) => {
  await page.goto("/community");
  await expect(page.getByRole("article").first()).toBeVisible();
  for (const width of [390, 320, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    if (width < 800) {
      const nav = page.getByRole("navigation", { name: "Quick navigation" });
      const heights = await nav.getByRole("link").evaluateAll(links =>
        links.map(link => link.getBoundingClientRect().height));
      expect(Math.max(...heights)).toBeLessThan(66);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 320, height: 720 });
  const tabs = page.getByRole("navigation", { name: "Community feeds" });
  await tabs.getByRole("button", { name: "Saved" }).click();
  await expect(tabs.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  await tabs.getByRole("button", { name: "Latest" }).click();
  await expect(page.getByRole("button", { name: "Dictate post" })).toBeVisible();
  await expect(page.getByLabel("Audience")).toBeVisible();
  await page.getByLabel("Your post").fill("How quiet is this street?");
  await page.locator(".composer").getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByRole("article").first()).toContainText("How quiet is this street?");
});

test("homepage hero keeps comparison, community and listing import accessible", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator(".rental-hero");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 900, 1360]) {
    await page.setViewportSize({ width, height: 810 });
    const header = page.locator("body > header");
    const brand = await header.getByRole("link", { name: "Kribwise home" }).boundingBox();
    const menu = await header.getByRole("button", { name: "Menu", exact: true }).boundingBox();
    expect(Math.abs(brand!.y + brand!.height / 2 - menu!.y - menu!.height / 2)).toBeLessThan(2);
    await expect(hero.getByRole("link", { name: "Compare homes" })).toHaveAttribute("href", "/create");
    await expect(hero.getByRole("link", { name: "Explore community" })).toHaveAttribute("href", "/community");
    expect(await hero.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await hero.locator("summary").click();
  await hero.getByLabel("Public listing link").fill("invalid");
  await hero.getByRole("button", { name: "Add listing" }).click();
  await expect(hero.getByRole("alert")).toContainText("Paste a public listing link");
  expect(await hero.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("homepage shortcuts and clearly labelled sample questions fit narrow screens", async ({ page }) => {
  await page.goto("/");
  const paths = page.getByRole("region", { name: "Explore Kribwise" });
  const community = page.getByRole("region", { name: "What renters are asking" });
  await expect(community.getByText(/Sample discussion/)).toHaveCount(3);
  await expect(paths.getByRole("link", { name: /Decide together/ })).toHaveAttribute("href", "/groups#shortlist");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    for (const section of [paths, community]) {
      expect(await section.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  }
  await paths.getByRole("link", { name: /Community/ }).click();
  await expect(page).toHaveURL(/#community$/);
  await paths.getByRole("link", { name: /Compare homes/ }).click();
  await expect(page).toHaveURL(/#budget$/);
});

test("homepage Community preview opens public sample replies by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/#community");
  const section = page.getByRole("region", { name: "What renters are asking" });
  const threads = section.locator("details");
  await expect(threads).toHaveCount(3);
  await expect(section.getByRole("link", { name: "View sample thread" })).toHaveAttribute("href", "/community?sample=1#question-1");
  await threads.nth(1).locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(threads.first().locator("p")).toBeHidden();
  await expect(threads.nth(1).locator("p")).toBeVisible();
  await expect(section.getByRole("link", { name: "View sample thread" })).toHaveAttribute("href", "/community?sample=1#question-3");
  await expect(section.getByRole("link", { name: "Ask a question" })).toHaveAttribute("href", "/community#ask");
  await expect(section.getByRole("link", { name: "Browse discussions" })).toHaveAttribute("href", "/community#discussions");
});

test("homepage closing section offers comparison on mobile and desktop", async ({ page }) => {
  await page.goto("/");
  const closing = page.getByRole("region", { name: /Found a few/ });
  const action = closing.getByRole("link", { name: "Compare homes" });
  await expect(action).toHaveAttribute("href", "/create");
  for (const width of [320, 390, 768, 1360]) {
    await page.setViewportSize({ width, height: 800 });
    await closing.scrollIntoViewIfNeeded();
    await expect.poll(() => closing.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await closing.locator("img").evaluate((img: HTMLImageElement) => img.decode());
    expect(await closing.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(action).toBeVisible();
  }
  await action.click();
  await expect(page).toHaveURL(/\/create$/);
});

test("Kriby floats above mobile navigation and compares the chosen sample homes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  const launch = page.getByRole("button", { name: "Ask Kriby" });
  const nav = page.getByRole("navigation", { name: "Quick navigation" });
  await expect(launch).toBeInViewport();
  const button = await launch.boundingBox();
  expect(button!.y + button!.height).toBeLessThan((await nav.boundingBox())!.y);
  await page.getByLabel("First home", { exact: true }).selectOption("maple");
  await launch.click();
  const panel = page.getByRole("dialog", { name: "Kriby comparison assistant" });
  await expect(panel).toContainText("Example homes · Maple House & The Mill");
  await expect(panel.getByRole("link", { name: /See the breakdown/ })).toHaveAttribute("href", "/compare?homes=maple,mill&sample=1");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await panel.getByRole("button", { name: "Viewing checks" }).click();
  await expect(panel.getByRole("heading", { name: /questions to your viewing/ })).toBeVisible();
  await panel.getByText("Ask a follow-up question").click();
  await expect(panel.getByText(/calculates answers on your device/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(launch).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  await launch.click();
  await panel.getByRole("button", { name: "Close Kriby" }).click();
  await expect(panel).toBeHidden();
});

test.describe("menu dismissal", () => {
  test.use({ hasTouch: true });

  test("outside clicks and taps close the menu and leave other controls usable", async ({ page }) => {
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    const nav = page.locator("#cw-nav");
    await menu.click();
    await expect(nav).toBeVisible();
    await page.mouse.click(20, 250);
    await expect(nav).toBeHidden();
    await expect(menu).toHaveAttribute("aria-expanded", "false");

    await page.setViewportSize({ width: 375, height: 812 });
    await menu.tap();
    await expect(nav).toBeVisible();
    await menu.tap();
    await expect(nav).toBeHidden();
    await menu.tap();
    await expect(nav).toBeVisible();
    await page.getByRole("link", { name: "Join free", exact: true }).first().tap();
    await expect(nav).toBeHidden();
    await expect(page).toHaveURL(/\/signup$/);
  });
});

test("Compare shows all sample totals, switches periods and opens details and charts", async ({ page }) => {
  await page.goto("/compare");
  const homes = page.getByRole("region", { name: "Homes under consideration" });
  await expect(homes.getByRole("article")).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [390, 320, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    expect(await page.locator("body > header").evaluate(el => el.clientHeight)).toBeLessThan(100);
    const hero = page.locator(".compare-hero");
    await hero.locator("img").evaluate((img: HTMLImageElement) => img.decode());
    expect(await hero.locator(".compare-actions").evaluate(el => el.clientHeight)).toBeLessThan(70);
    await expect(hero.getByRole("link", { name: /Compare my homes/ })).toHaveAttribute("href", "/create");
    await expect(hero.getByRole("link", { name: "Saved comparisons" })).toHaveAttribute("href", "/my-comparisons");
    expect(await homes.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(homes.getByText("Victoria Court")).toBeInViewport();
  }
  await page.setViewportSize({ width: 375, height: 812 });
  const cheapest = homes.getByRole("article").filter({ hasText: "Lowest cost" });
  await expect(cheapest).toContainText("The Mill");
  await page.getByRole("button", { name: "Weekly", exact: true }).first().click();
  await expect(cheapest).toContainText("Victoria Court");
  await page.getByRole("button", { name: "Show details" }).click();
  await expect(cheapest).toContainText("£300");
  await page.getByRole("button", { name: "Hide details" }).click();
  await page.getByRole("link", { name: /See the breakdown/ }).click();
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await expect(page.getByRole("table")).toContainText("Weekly total");
  await page.goto("/compare?homes=oak,mill&sample=1");
  const cards = homes.getByRole("article");
  await expect(cards).toHaveCount(2);
  expect(await cards.evaluateAll(items => items[1].getBoundingClientRect().top >= items[0].getBoundingClientRect().bottom)).toBe(true);
});

test("short comparison path keeps optional fields out of the way and preserves entered costs", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/create");
  const places = page.getByPlaceholder("Accommodation name");
  await expect(places).toHaveCount(2);
  await expect(page.locator(".create-option input:visible")).toHaveCount(2);
  await places.first().fill("Park Road");
  await places.last().fill("City flat");
  await page.getByRole("button", { name: /Continue to costs/ }).click();
  await page.getByLabel("Weekly rent (£)").first().fill("140");
  await page.getByLabel("Contract length (weeks)").first().fill("44");
  await page.getByText("Deposit, bills and room details").first().click();
  await page.getByLabel("Deposit (£)").first().fill("350");
  await page.getByRole("button", { name: "Skip journey and go to review" }).click();
  await expect(page.getByRole("heading", { name: /Check your shortlist/ })).toBeVisible();
  await expect(page.getByRole("table").first()).toContainText("£350");
  await page.getByRole("button", { name: /Back/ }).click();
  await expect(page.getByLabel("Deposit (£)").first()).toHaveValue("350");
  await expect(page.getByLabel("Weekly rent (£)").last()).toHaveValue("");
});

test("a quick example requires known bills and leaves an omitted deposit unknown", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/compare");
  await page.getByRole("button", { name: /Add a listing/ }).click();
  const dialog = page.getByRole("dialog", { name: "Add a listing" });
  await expect(dialog.locator("input:visible")).toHaveCount(4);
  await dialog.getByLabel("House name").fill("Town flat");
  await dialog.getByLabel(/Weekly rent/).fill("100");
  await dialog.getByLabel("Contract weeks").fill("42");
  await dialog.getByRole("button", { name: "Add house" }).click();
  await expect(dialog.getByLabel(/Weekly bills/)).toBeFocused();
  await dialog.getByLabel(/Weekly bills/).fill("0");
  await dialog.getByRole("button", { name: "Add house" }).click();
  await page.getByRole("button", { name: "Show details" }).click();
  const added = page.getByRole("article").filter({ hasText: "Town flat" });
  await expect(added).toContainText("£4,200");
  await expect(added.getByText("Deposit").locator("..")).toContainText("Unknown");
});

test("Kriby is available across routes and only uses descriptions entered in the panel", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const launch = page.locator(".kriby-launch");
  for (const route of ["/", "/login", "/signup", "/community", "/compare", "/groups", "/profile", "/houses", "/budget", "/create"]) {
    await page.goto(route);
    await expect(launch).toHaveCount(1);
    await expect(launch).toBeInViewport();
    if (route === "/login") {
      await page.getByLabel("Password", {exact:true}).fill("fixture-only-password");
      await launch.click();
      await expect(page.getByRole("textbox", { name: "Home description" })).toHaveValue("");
      await page.keyboard.press("Escape");
    }
  }
  await page.getByPlaceholder("Accommodation name").first().fill("Existing home");
  await launch.click();
  await page.getByRole("button", { name: "Resume comparison" }).click();
  await expect(page.getByPlaceholder("Accommodation name").first()).toHaveValue("Existing home");
});

test("Kriby guides typed and dictated homes into a private editable review", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", {value: class {
      onresult!: (value: unknown) => void;
      onend!: () => void;
      start() {
        this.onresult({results:[[{transcript:"Green Court, 145 pounds a week for 44 weeks"}]]});
        this.onend();
      }
      abort() {}
    }});
  });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/compare");
  await page.locator(".kriby-launch").click();
  const guide = page.getByRole("dialog", {name:"Kriby comparison assistant"});
  await guide.getByRole("textbox", { name: "Home description" }).fill("Maple place, £110 a week for 42 weeks");
  await guide.getByText("Check details").click();
  await guide.getByText("Edit details").click();
  await guide.getByLabel("Weekly rent per person (£)").fill("115");
  await guide.getByRole("button", {name:"Confirm first home"}).click();
  page.once("dialog", dialog => dialog.accept());
  await guide.getByRole("button", {name:"Dictate home description"}).click();
  await expect(guide.getByRole("textbox", { name: "Home description" })).toHaveValue(/Green Court/);
  await guide.getByText("Check details").click();
  await guide.getByRole("button", {name:"Review comparison"}).click();
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.getByRole("heading", {name:/Check your shortlist/})).toBeVisible();
  const table = page.getByRole("table").first();
  await expect(table).toContainText("Green Court");
  await expect(table).toContainText("£115");
  await expect(table).toContainText("£145");
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage]))).not.toContain("Green Court");
});

test("Kriby can start from a blank builder and preserves unrecognised amounts as unknown", async ({ page }) => {
  await page.goto("/create");
  await expect(page.getByPlaceholder("Accommodation name").first()).toBeVisible();
  await page.locator(".kriby-launch").click();
  const guide = page.getByRole("dialog", {name:"Kriby comparison assistant"});
  for (const home of ["Park Road, £900 monthly", "River House"]) {
    await guide.getByRole("textbox", {name:"Home description"}).fill(home);
    await guide.getByText("Check details").click();
    await expect(guide.getByText("Weekly rent unknown")).toBeVisible();
    await guide.getByRole("button", {name: /Confirm first home|Review comparison/}).click();
  }
  await expect(page.getByRole("table").first()).toContainText("River House");
  await page.getByRole("button", {name:/Costs/}).click();
  await expect(page.getByLabel("Weekly rent (£)").first()).toHaveValue("");
});
