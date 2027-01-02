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
  const results = page.getByRole("region", {name:"House results"});
  await expect(results.getByRole("heading", {name:"Search unavailable"})).toBeVisible();
  await expect(results.getByRole("combobox", {name:"Sort"})).toHaveCount(0);
  await expect(results.getByRole("link", {name:/Browse example homes/})).toHaveAttribute("href","/houses?sample=1");
  await expect(page.locator(".sample-photos")).toHaveCount(0);
});

test("quick review keeps blank costs unknown and returns to the named homes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/create");
  const names = page.getByPlaceholder("Accommodation name");
  await page.getByText("Draft settings").click();
  await page.getByLabel(/Store this unfinished comparison/).check();
  const quick = page.getByRole("button", { name: /Review now without/ });
  await names.first().fill("Oak");
  await quick.click();
  await expect(names.last()).toBeFocused();
  await names.last().fill("River");
  await expect(page.getByText("2 of 2 homes named")).toBeVisible();
  await quick.click();
  await expect(page.locator(".build-progress [data-skipped=true]")).toHaveCount(2);
  await page.waitForFunction(() => JSON.parse(sessionStorage.getItem("kribwise:new-comparison:v1") ?? "null")?.draft.step === 3);
  await page.reload();
  await expect(page.locator(".build-progress [data-skipped=true]")).toHaveCount(2);
  await page.getByRole("button", { name: "← Back" }).click();
  await expect(names.first()).toHaveValue("Oak");
  await expect(names.last()).toHaveValue("River");
  await quick.click();
  await page.getByRole("button", { name: "Create comparison" }).click();
  await expect(page.locator(".rent-gap")).toHaveCount(0);
  await expect(page.locator(".rent-highlight strong")).toHaveText(["Incomplete", "Incomplete"]);
  await expect(page.locator(".decision-choices").getByText("Rent unknown")).toHaveCount(2);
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
  await expect(page.locator(".rent-gap")).toHaveText([
    "£14.00 below the highest weekly rent", "£1,610.00 below the highest contract rent",
  ]);
  await expect(page.locator(".term-warning").first()).toBeVisible();
  const actions = page.getByRole("navigation", { name: "Comparison actions" });
  await expect(actions.getByRole("link", { name: "Plan costs" })).toHaveAttribute("href", "#cost-planner-title");
  await page.setViewportSize({ width: 320, height: 720 });
  for (const block of [actions, page.locator(".rent-highlights")]) {
    expect(await block.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  }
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
  await page.locator(".back-dashboard").click();
  const cards = page.locator(".shortlist-rows");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.getByRole("button", { name: "Weekly rent", exact: true }).click();
    await expect(cards).toContainText("+£14 per week");
    await page.getByRole("button", { name: "Contract rent", exact: true }).click();
    await expect(cards).toContainText("+£1,610 over the contract");
    expect(await cards.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  }
});

test("public example and missing AI use local comparisons", async ({ page }) => {
  await page.goto("/c/demo");
  await expect(page.getByText("Sample comparison", { exact: true }).first()).toBeVisible();
  await page.goto("/compare");
  await expect(page.getByRole("heading", { name: "The Mill costs the least" })).toBeVisible();
  await page.getByRole("main").getByText("Ask a follow-up question").click();
  await expect(page.getByRole("main").getByText(/calculates answers on your device/)).toBeVisible();
  await page
    .getByRole("group", { name: "Cost period" })
    .first()
    .getByRole("button", { name: "Weekly", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Victoria Court costs the least" })).toBeVisible();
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
  const editor = page.locator(".housing-profile-editor");
  await editor.locator("summary").filter({ hasText: "Must-haves" }).click();
  await page.getByRole("button", { name: "Add requirement" }).click();
  await editor.locator("summary").filter({ hasText: /^Preferences/ }).click();
  await editor.getByRole("radio", { name: "5" }).check();
  await page.getByRole("button", { name: "Add preference" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  const profileCard = page.locator(".housing-profile-card").filter({ hasText: "Family shortlist" });
  await expect(profileCard).toContainText("family");
  await expect(profileCard.getByRole("img", { name: "Importance 5 of 5" })).toBeVisible();
  await profileCard.getByRole("button", { name: "Use profile" }).click();
  await page.goto("/compare");
  await expect(page.getByRole("heading", { name: "Family shortlist" })).toBeVisible();
  await expect(page.getByText(/Requirements: \d+ met/).first()).toBeVisible();
  await expect(page.getByText(/Preference match:/).first()).toBeVisible();
  await expect(page.getByText("Trade-off analysis")).toBeVisible();
  await expect(page.getByText(/Evidence coverage:/).first()).toBeVisible();
  await page.goto("/profile");
  await profileCard.getByRole("button", { name: "Edit" }).click();
  await editor.locator("summary").filter({ hasText: /^Preferences/ }).click();
  const preferenceBuilder = editor.locator("details[open] .housing-preference-builder");
  await preferenceBuilder.getByLabel("Preference").selectOption("annual_travel_minutes");
  await preferenceBuilder.getByLabel("Desired value").fill("10000");
  await preferenceBuilder.getByLabel("Direction").selectOption("prefer_less");
  await preferenceBuilder.getByRole("button", { name: "Add preference" }).click();
  const limits = editor.getByText("Financial limits", { exact: true });
  await limits.click();
  await page.getByLabel("Maximum monthly expenditure (£)").fill("1800");
  await limits.click();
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
  const commutePlanner = page.getByRole("main").locator(".kw-commute");
  await commutePlanner.locator(":scope > summary").click();
  const outboundLeg = commutePlanner.getByRole("group", { name: "Outbound" });
  const returnLeg = commutePlanner.getByRole("group", { name: "Return" });
  await outboundLeg.getByRole("button", { name: "Walking", exact: true }).click();
  await outboundLeg.getByLabel("Door-to-door minutes").fill("15");
  await returnLeg.getByRole("button", { name: "Walking", exact: true }).click();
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
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/extract", async (route) => {
    const { url } = route.request().postDataJSON();
    if (url.endsWith("/blocked"))
      return route.fulfill({
        status: 502,
        json: {
          code: "provider_unavailable",
          error: "Preview unavailable. Enter details manually.",
        },
      });
    await pending;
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
  await page.setViewportSize({ width: 320, height: 740 });
  const imports = page.getByRole("button", { name: "Listing link", exact: true });
  await imports.first().click();
  await expect(page.getByRole("group", { name: "How to add home B" }).getByText("Manual")).toHaveAttribute("aria-pressed", "true");
  await imports.nth(1).click();
  const links = page.getByLabel("Paste a listing link");
  const names = page.getByPlaceholder("Accommodation name");
  await links.first().fill("https://fixture.example/blocked");
  await page.getByRole("button", { name: "Extract details" }).first().click();
  await expect(page.getByText(/Preview unavailable/)).toBeVisible();
  await page.getByRole("button", { name: "Manual", exact: true }).first().click();
  await expect(links.first()).toBeHidden();
  await expect(names.first()).toBeFocused();
  await names.first().fill("Manual home");
  await imports.first().click();
  await expect(links.first()).toHaveValue("https://fixture.example/blocked");
  await expect(names.first()).toHaveValue("Manual home");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await names.nth(1).fill("Existing name");
  await links.nth(1).fill("https://fixture.example/monthly");
  await page.getByRole("button", { name: "Extract details" }).nth(1).click();
  const progress = page.getByRole("progressbar", { name: "Reading listing" });
  await expect(progress).toBeVisible();
  release();
  await expect(progress).toBeHidden();
  const preview = page.getByRole("region", { name: "Listing import" }).last();
  await expect(preview).toContainText("Existing name");
  await expect(preview.getByText("Missing")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByText(/£1250 monthly for the whole property.*unverified/)).toBeVisible();
  await expect(names.nth(1)).toHaveValue("Existing name");
  const area = page.getByPlaceholder("Neighbourhood, town or city").nth(1);
  await expect(area).toHaveValue("Manchester");
  await area.fill("Corrected");
  await expect(preview).toContainText("Corrected");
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
  await expect(nav.locator('a[href^="/groups"]')).toHaveCount(0);
  await page.goto("/groups");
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
  await page.keyboard.press("Tab");
  await expect(nav.getByText("Homes")).toBeFocused();
  await expect(nav.locator('a[href="/messages"]')).toHaveCount(0);
  await expect(nav.getByText("Plans")).toBeHidden();
  await nav.getByText("More", {exact:true}).click();
  for (const [label, href] of Object.entries({
    Homes: "/houses", Pulse: "/pulse", Compare: "/compare", Community: "/community", Budget: "/budget",
    "How it works": "/how-it-works", Plans: "/pricing",
  })) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  }
  await expect(page.getByRole("navigation", { name: "Quick navigation" }).locator("a"))
    .toHaveText(["Home", "Homes", "Pulse", "Compare", "Community"]);

  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await nav.getByRole("link", { name: "Budget" }).click();
  await expect(page).toHaveURL(/\/budget$/);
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
    await expect(page.getByRole("img", { name: "Illustrative kitchen" })).toBeVisible();
    await page.getByRole("main").getByText("Property characteristics", { exact: true }).click();
    await expect(page.getByRole("main").getByText("Garden advertised", { exact: false })).toBeVisible();
    await page.getByRole("main").getByText("Tenancy", { exact: true }).click();
    await expect(page.getByRole("main").getByText("51 weeks", { exact: true })).toBeVisible();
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
    const planner = page.getByRole("main").locator(".household-plan");
    await planner.locator(":scope > summary").click();
    await expect(planner.getByRole("status")).toContainText("Household total · £" + weekly + ".00");
    const breakdown = planner.getByRole("group", { name: "You weekly breakdown" });
    await expect(breakdown).toBeVisible();
    expect(await breakdown.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    if (path === "/compare") {
      await expect(breakdown.locator(".member-ring")).toContainText("50%");
      const picker = planner.getByLabel("View breakdown for");
      await planner.getByRole("button", { name: "Add one person" }).click();
      await picker.selectOption("2");
      const third = planner.getByRole("group", { name: "Person 3 weekly breakdown" });
      await expect(third).toContainText("33.3%");
      await expect(third).toContainText("Rent £142.00");
      await expect(breakdown).toHaveCount(0);
      await planner.getByRole("button", { name: "Remove one person" }).click();
      await expect(picker).toHaveValue("");
      await expect(breakdown).toBeVisible();
      const rent = planner.getByLabel("Weekly rent (£)", { exact: true });
      await rent.fill("0");
      await expect(planner.locator(".member-ring")).toHaveCount(0);
      await rent.fill("142");
      await expect(planner.getByLabel("Share rent by")).toBeHidden();
      await planner.getByText(/Customise shares/).click();
      await planner.getByLabel("Share rent by").selectOption("percentage");
      await planner.getByRole("button", { name: "60 / 40" }).click();
      await picker.selectOption("1");
      await expect(planner.getByRole("group", { name: "Person 2 weekly breakdown" })).toContainText("£113.60");
      await planner.getByRole("button", { name: "My share" }).click();
      await expect(breakdown).toContainText("£170.40");
    }
    await planner.getByLabel("Share rent by").selectOption("income");
    await planner.getByLabel("Monthly income (£)").first().fill("7345.21");
    await expect(planner.getByRole("status")).toContainText("Check each amount");
    expect(await planner.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("7345.21");
    await planner.locator(":scope > summary").click();
    await expect(planner.locator("input")).toHaveCount(0);
  });
}

test("private shift-aware commute comparison on mobile", async ({page})=>{
 await page.setViewportSize({width:375,height:812});
 await page.goto("/compare");
 const planner=page.getByRole("main").locator(".kw-commute");
 await planner.locator(":scope > summary").click();
 await planner.getByText(/Edit schedule/).click();
 await planner.getByLabel("Arrive by").fill("22:17");
 await planner.getByLabel("Leave from").fill("06:23");
 for(const day of ["Tuesday","Wednesday","Thursday","Friday"])await planner.getByRole("checkbox",{name:day}).uncheck();
 const outbound=planner.getByRole("group",{name:"Outbound"});
 const returning=planner.getByRole("group",{name:"Return"});
 await outbound.getByRole("button", { name: "Cycling", exact: true }).click();
 await outbound.getByLabel("Door-to-door minutes").fill("15");
 await returning.getByRole("button", { name: "Public transport", exact: true }).click();
 await returning.getByLabel("Door-to-door minutes").fill("30");
 await returning.getByLabel("Transfers").fill("1");
 await returning.getByLabel("Single fare").fill("3.00");
 await expect(planner.getByText(/return next day · unknown/)).toBeVisible();
 await expect(planner.getByText("Leave from 06:23 (+1 day)", { exact:true })).toBeVisible();
 await returning.locator("summary").first().click();
 await returning.getByLabel("Monday").fill("06:40");
 await returning.getByLabel("Tuesday").fill("-");
 await expect(planner.getByText("Oak House · unavailable")).toBeVisible();
 const chart = planner.getByRole("region", { name: "Travel comparison" });
 await expect(chart.getByRole("listitem").first()).toContainText("Unavailable");
 await expect(chart.getByRole("listitem").first().locator("i")).toHaveCount(0);
 await chart.getByRole("button", { name: "Weekly time" }).click();
 await expect(chart.getByRole("listitem").first()).toContainText("Unavailable");
 await expect(chart.locator(".commute-legs")).toHaveCount(0);
 await chart.getByRole("button", { name: "Monthly cost" }).click();
 await returning.getByLabel("Tuesday").fill("06:40");
 await expect(planner.getByText("Oak House · available")).toBeVisible();
 await expect(planner.getByText(/Monthly £13.00 · Annual £156.00/)).toBeVisible();
 await expect(chart.getByRole("listitem").first()).toContainText("£13.00");
 await chart.getByRole("button", { name: "Annual cost" }).click();
 await expect(chart.getByRole("listitem").first()).toContainText("£156.00");
 await chart.getByRole("button", { name: "Annual time" }).click();
 await expect(chart.getByRole("listitem").first()).toContainText("39h 0m");
 await expect(chart.getByText("Least travel time")).toHaveCount(0);
 await planner.getByLabel("Editing journeys for").selectOption("1");
 await expect(returning.getByRole("button", { pressed: true })).toHaveCount(0);
 await expect(planner.getByLabel("Arrive by")).toHaveValue("22:17");
 await outbound.getByRole("button", { name: "Walking", exact: true }).click();
 await outbound.getByLabel("Door-to-door minutes").fill("15");
 await returning.getByRole("button", { name: "Walking", exact: true }).click();
 await returning.getByLabel("Door-to-door minutes").fill("15");
 await expect(chart.getByRole("listitem").nth(1)).toContainText("Least travel time");
 await expect(chart.getByRole("listitem").first()).toContainText("+13h 0m vs shortest");
 await chart.getByRole("button", { name: "Weekly time" }).click();
 const first = chart.getByRole("listitem").first();
 await expect(first).toContainText("0h 45m");
 await expect(first).toContainText("Out · Cycling");
 await expect(first).toContainText("Back · Public transport");
 await expect(first).toContainText("+0h 15m vs shortest");
 await planner.getByLabel("Travel weeks per year").fill("26");
 await expect(first).toContainText("0h 23m");
 expect(await planner.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
 await planner.getByLabel("Travel weeks per year").fill("52");
 await chart.getByRole("button", { name: "Monthly cost" }).click();
 await expect(chart.getByRole("listitem").first()).toContainText("+£13.00 vs lowest");
 await expect(chart.getByRole("listitem").nth(1)).toContainText("Lowest cost");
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
  await page.setViewportSize({width:320,height:740});
  await page.getByLabel("Find a community").fill("M14 6AB");
  const filters = page.getByRole("group", { name: "Quick filters" });
  await filters.getByRole("button", { name: "Cities 0" }).click();
  await expect(page.getByText(/No matching communities/)).toBeVisible();
  await filters.getByRole("button", { name: "Districts 1" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link",{name:"M14",exact:true}).click();
  await expect(page).toHaveURL(/\/community\/m14$/);
  await expect(page.getByRole("heading",{name:"M14"})).toBeVisible();
  const related = page.getByRole("navigation", { name: "Also in Greater Manchester" });
  await expect(related.getByRole("link")).toHaveCount(3);
  await expect(related.getByRole("link", { name: /Manchester City/ })).toHaveAttribute("href", "/community/manchester");
  await expect(related).not.toContainText("M14");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link",{name:"Greater Manchester",exact:true}).click();
  const bolton = page.getByRole("link", { name: "Bolton · Town" });
  await expect(bolton).toBeVisible();
  await expect(page.getByLabel(/Include smaller/)).toHaveCount(0);
  const areas = page.getByText("Explore 4 areas in Greater Manchester");
  await areas.click();
  await expect(bolton).toBeHidden();
  await areas.click();
  await bolton.click();
  await expect(page.getByRole("heading", { name: "Bolton" })).toBeVisible();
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
  await page.getByLabel("Search posts").fill("absent discussion 734");
  await expect(page.getByText("No matching posts")).toBeVisible();
  await page.getByRole("button", { name: "Clear search and topic" }).click();
  await expect(page.getByLabel("Search posts")).toHaveValue("");
  await expect(tabs.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("No saved posts yet")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "See latest posts" }).click();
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
    const hero = page.getByRole("main").locator(".compare-hero");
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
  await page.getByText("Deposit and bills").first().click();
  await expect(page.getByLabel("Room type", { exact: true }).first()).toBeHidden();
  await page.getByText("Internet and room type").first().click();
  await page.getByLabel("Room type", { exact: true }).first().fill("Studio");
  await page.getByLabel("Deposit (£)").first().fill("350");
  await page.getByRole("button", { name: "Skip journey and go to review" }).click();
  await expect(page.getByRole("heading", { name: /Check your shortlist/ })).toBeVisible();
  await expect(page.getByRole("table").first()).toContainText("£350");
  const bars = page.getByRole("list", { name: "Weekly rent by home" });
  await expect(bars.locator(".review-track")).toHaveCount(1);
  await expect(bars).toContainText("Unknown");
  await page.getByRole("button", { name: /Back/ }).click();
  await expect(page.getByLabel("Deposit (£)").first()).toHaveValue("350");
  await expect(page.getByLabel("Room type", { exact: true }).first()).toHaveValue("Studio");
  await expect(page.getByLabel("Weekly rent (£)").last()).toHaveValue("");
});

test("a quick example requires known bills and leaves an omitted deposit unknown", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/compare");
  await page.getByRole("button", { name: /Add a listing/ }).click();
  const dialog = page.getByRole("dialog", { name: "Add a listing" });
  await dialog.getByRole("button", { name: "Enter manually" }).click();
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
  await page.getByRole("button", { name: /Add a listing/ }).click();
  const quick = page.getByRole("dialog", { name: "Add a listing" });
  page.once("dialog", dialog => dialog.accept());
  await quick.getByRole("button", { name: "Dictate home description" }).click();
  await quick.getByRole("button", { name: "Check details" }).click();
  await expect(quick.getByLabel("House name")).toHaveValue("Green Court");
  await expect(quick.getByLabel(/Weekly rent/)).toHaveValue("145");
  await quick.getByRole("button", { name: "Cancel" }).click();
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

test("Compare keeps the price result visible when optional tools are closed", async ({ page }) => {
  await page.goto("/compare");
  const insight = page.getByRole("region", { name: "Comparison assistant" });
  await expect(page.getByRole("group", { name: "Cost period" })).toHaveCount(1);
  await expect(insight.getByLabel("Weekly limit (£)")).toBeHidden();
  for (const width of [390, 320, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    await insight.evaluate(el => el.scrollIntoView());
    expect(await insight.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  const options = insight.getByText("Budget, bills and journeys");
  await options.click();
  await insight.getByLabel("Weekly limit (£)").fill("140");
  await options.click();
  await expect(insight.getByText("Victoria Court fits your limit")).toBeVisible();
  await expect(insight.getByText(/1 of 3 homes within £140/)).toBeVisible();
  await insight.getByRole("button", { name: "Reset" }).click();
  await options.click();
  await insight.getByLabel("Weekly limit (£)").fill("100");
  await options.click();
  await expect(insight.getByText("No homes fit this weekly limit")).toBeVisible();
  await insight.getByRole("button", { name: "Reset" }).click();
  await expect(insight.getByText("The Mill costs the least")).toBeVisible();
});

test("mobile housemate vote updates the tally and resets on reload", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/compare");
  const board = page.getByRole("main").locator("#votes");
  const dialog = page.getByRole("dialog", { name: "Vote as Sam" });
  await expect(board).toContainText("3 of 4 voted");
  await board.getByRole("button", { name: "Cast my vote" }).click();
  await dialog.getByRole("button", { name: /Oak House/ }).click();
  await expect(board).toContainText("It’s a tie.");
  await expect(board).toContainText("4 of 4 voted");
  await board.getByRole("button", { name: "Change my vote" }).click();
  await expect(dialog.getByRole("button", { name: /Oak House/ })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: /The Mill/ }).click();
  const leader = board.getByRole("listitem").filter({ hasText: "The Mill" });
  await expect(leader).toContainText("3 votes");
  await expect(leader).toContainText("Maya, Jonas, Sam");
  await page.reload();
  await expect(board).toContainText("3 of 4 voted");
});

test("mobile commute keeps schedule edits and copies only mode and minutes", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/compare");
  const planner = page.getByRole("main").locator(".kw-commute");
  await planner.getByText("Compare commuting costs").click();
  const schedule = planner.getByText(/Edit schedule/);
  await expect(schedule).toContainText("Mon–Fri");
  await schedule.click();
  await planner.getByLabel("Travel weeks per year").fill("40");
  await planner.getByRole("checkbox", { name: "Saturday" }).check();
  await expect(schedule).toContainText("Sat");
  await planner.getByRole("checkbox", { name: "Saturday" }).uncheck();
  await schedule.click();
  await expect(schedule).toContainText("40 weeks/year");
  const outbound = planner.getByRole("group", { name: "Outbound" });
  const inbound = planner.getByRole("group", { name: "Return" });
  await outbound.getByRole("button", { name: "Driving", exact: true }).click();
  await outbound.getByLabel("Door-to-door minutes").fill("25");
  await outbound.getByLabel("Fuel (£)").fill("3");
  await inbound.getByRole("button", { name: /Copy outbound/ }).click();
  await expect(inbound.getByRole("button", { name: "Driving", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(inbound.getByLabel("Door-to-door minutes")).toHaveValue("25");
  await expect(inbound.getByLabel("Fuel (£)")).toHaveValue("");
  await expect(planner.getByText(/Monthly Unknown/).first()).toBeVisible();
  expect(await planner.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test("Compare explains the price gap and switches between different cost leaders", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto("/compare");
  const result = page.getByRole("region", { name: "Comparison assistant" });
  await expect(result.getByText("£461 less than Victoria Court")).toBeVisible();
  await expect(result).toContainText("Victoria Court costs £11 less per week");
  await result.getByRole("button", { name: "Compare weekly costs" }).click();
  await expect(result.getByText("Victoria Court costs the least")).toBeVisible();
  await expect(result.getByText("£7 less than Oak House")).toBeVisible();
  await expect(result).toContainText("The Mill costs £461 less over the full contract");
  await expect(page.getByRole("button", { name: "Weekly", exact: true })).toHaveAttribute("aria-pressed", "true");
  await result.getByRole("button", { name: "Compare contract totals" }).click();
  await expect(result.getByText("The Mill costs the least")).toBeVisible();
  await result.getByText("Budget, bills and journeys").click();
  await result.getByLabel("Weekly limit (£)").fill("140");
  await expect(result.getByText(/less than/)).toHaveCount(0);
  await expect(result.getByText("Victoria Court fits your limit")).toBeVisible();
});

test("breakdown keeps charts, table and summary on the same period", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto("/compare");
  await page.getByRole("link", { name: /See the breakdown/ }).click();
  const panel = page.getByRole("main").locator("#breakdown");
  const mill = panel.locator("figure").filter({ hasText: "The Mill" });
  await expect(mill).toContainText("£6,424");
  await expect(mill).toContainText("Bills £792");
  await expect(mill).toContainText("Lowest cost");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.getByRole("button", { name: "Pie chart" }).click();
  await panel.getByRole("button", { name: "Show weekly costs" }).click();
  await expect(mill).toContainText("Rent £128 · 87.7%");
  await expect(mill).toContainText("Bills £18 · 12.3%");
  await expect(mill).toContainText("£11 above lowest");
  await expect(page.getByRole("heading", { name: "Victoria Court costs the least" })).toBeVisible();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.getByRole("button", { name: "Table" }).click();
  await expect(panel.locator("tr[data-selected=true]")).toContainText("Weekly total");
  await panel.getByRole("button", { name: "Show full contract" }).click();
  await expect(panel.locator("tr[data-selected=true]")).toContainText("Contract total");
  await expect(page.getByRole("heading", { name: "The Mill costs the least" })).toBeVisible();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test("Kriby reviews a quick listing before adding it and clears it on close", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/compare");
  const launch = page.getByRole("button", { name: /Add a listing/ });
  await launch.click();
  const dialog = page.getByRole("dialog", { name: "Add a listing" });
  const description = dialog.getByRole("textbox", { name: "Home description" });
  await description.fill("Willow Flat, £120 a week for 40 weeks, £250 deposit");
  await dialog.getByRole("button", { name: "Check details" }).click();
  await expect(dialog.getByLabel("House name")).toHaveValue("Willow Flat");
  await expect(dialog.getByLabel(/Weekly bills/)).toHaveValue("");
  await expect(dialog.getByLabel(/Deposit/)).toHaveValue("250");
  await expect(page.getByRole("article").filter({ hasText: "Willow Flat" })).toHaveCount(0);
  await dialog.getByLabel(/Weekly rent/).fill("125");
  await dialog.getByRole("button", { name: "Bills included" }).click();
  await dialog.getByRole("button", { name: "Add house" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Willow Flat" })).toContainText("£5,000");
  await launch.click();
  await expect(description).toHaveValue("");
  await description.fill("Studio, £900 monthly");
  await dialog.getByRole("button", { name: "Check details" }).click();
  await expect(dialog.getByLabel(/Weekly rent/)).toHaveValue("");
  await page.keyboard.press("Escape");
  await launch.click();
  await expect(description).toHaveValue("");
});

test("Kriby requires a name and keeps the description editable before applying", async ({ page }) => {
  await page.goto("/create");
  await page.getByRole("button", { name: "Describe with Kriby" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Home A with Kriby" });
  const description = "River flat, £250 deposit";
  await dialog.getByRole("textbox").fill(description);
  await dialog.getByText("Check details").click();
  await dialog.getByRole("checkbox", { name: /Name/ }).uncheck();
  await expect(dialog.getByText("Use these details")).toBeDisabled();
  await dialog.getByText("Edit description").click();
  await expect(dialog.getByRole("textbox")).toHaveValue(description);
  await dialog.getByText("Check details").click();
  await dialog.getByText("Use these details").click();
  await expect(page.getByPlaceholder("Accommodation name").first()).toHaveValue("River flat");
  await page.getByPlaceholder("Accommodation name").last().fill("Oak");
  await page.getByRole("button", { name: /Continue to costs/ }).click();
  await expect(page.getByLabel("Deposit (£)").first()).toHaveValue("250");
});

test("Create fills only reviewed blanks and keeps the description out of draft recovery", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/create");
  await page.getByText("Draft settings").click();
  await page.getByLabel(/Store this unfinished comparison/).check();
  const homes = page.getByPlaceholder("Accommodation name");
  await homes.first().fill("Keep this name");
  await homes.last().fill("Other place");
  const launch = page.getByRole("button", { name: "Describe with Kriby" }).first();
  await launch.click();
  const dialog = page.getByRole("dialog", { name: "Home A with Kriby" });
  await dialog.getByText("See examples").click();
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await dialog.getByRole("textbox").fill("Private phrase, £125 per week for 40 weeks, £250 deposit");
  await dialog.getByText("Check details").click();
  await expect(dialog.getByText("£125", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: /Name/ })).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: /Deposit/ }).uncheck();
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await dialog.getByText("Use these details").click();
  await expect(homes.first()).toHaveValue("Keep this name");
  await page.getByRole("button", { name: /Continue to costs/ }).click();
  await expect(page.getByLabel("Weekly rent (£)").first()).toHaveValue("125");
  await expect(page.getByLabel("Contract length (weeks)").first()).toHaveValue("40");
  await expect(page.getByLabel("Deposit (£)").first()).toHaveValue("");
  await expect(page.getByLabel("Weekly rent (£)").last()).toHaveValue("");
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("Private phrase");
});

test("mobile builder keeps custom rent and journey choices across steps", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/create");
  const names = page.getByPlaceholder("Accommodation name");
  await names.first().fill("Town flat");
  await names.last().fill("Hill flat");
  const next = page.getByRole("button", { name: /Continue to/ });
  await next.click();
  const home = page.locator(".create-option").first();
  const summary = home.locator(".rent-total");
  const weeks = home.getByLabel("Contract length (weeks)");
  const preset = home.getByRole("button", { name: "44 weeks" });
  await preset.click();
  await expect(summary).not.toContainText("£");
  await expect(home.getByRole("button", { name: "Increase weekly rent by £5" })).toBeDisabled();
  await home.getByLabel("Weekly rent (£)").fill("120.25");
  const increase = home.getByRole("button", { name: "Increase weekly rent by £5" });
  await expect(summary).toContainText("£5,291.00");
  await increase.click();
  await expect(summary).toContainText("£5,511.00");
  await home.getByRole("button", { name: "Reduce weekly rent by £5" }).click();
  await home.getByText("Deposit and bills").click();
  await home.getByRole("button", { name: "Some", exact: true }).click();
  await expect(summary).toContainText("Some bills extra");
  await expect(summary).toContainText("£5,291.00");
  await preset.click();
  await expect(weeks).toHaveValue("");
  await weeks.fill("40");
  await expect(summary).toContainText("£4,810.00");
  await expect(preset).toHaveAttribute("aria-pressed", "false");
  expect(await home.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await next.click();
  const mode = home.getByRole("button", { name: "Public transport" });
  await mode.click();
  await mode.click();
  await expect(mode).toHaveAttribute("aria-pressed", "false");
  await mode.click();
  const estimate = home.getByRole("status", { name: "Your journey estimate" });
  const shortcut = home.getByRole("button", { name: "30 min" });
  const time = home.getByLabel("Journey time to destination (minutes)");
  await expect(estimate).toContainText("Time unknown");
  await shortcut.click();
  await expect(time).toHaveValue("30");
  await expect(estimate).toContainText("Public transport · 30 min");
  await shortcut.click();
  await expect(time).toHaveValue("");
  await time.fill("0");
  await expect(estimate).toContainText("Public transport · 0 min");
  await time.fill("241");
  await expect(estimate).toContainText("Enter 0–240 whole minutes");
  await time.fill("20");
  await next.click();
  await expect(page.getByText(/Add the journey destination/)).toBeVisible();
  await page.getByLabel(/Journey destination/).fill("Station");
  await next.click();
  await page.getByRole("button", { name: /Back/ }).click();
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await expect(time).toHaveValue("20");
  await expect(estimate).toContainText("Station");
  await expect(estimate).toContainText("Public transport · 20 min");
  await expect(shortcut).toHaveAttribute("aria-pressed", "false");
  expect(await home.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole("button", { name: /Back/ }).click();
  await expect(weeks).toHaveValue("40");
  await expect(summary).toContainText("£4,810.00");
});

test("Review distinguishes missing rent from zero and resets only edited home checks", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/create");
  const names = page.getByPlaceholder("Accommodation name");
  await names.first().fill("Town flat");
  await names.last().fill("Hill flat");
  await page.getByRole("button", { name: /Continue to costs/ }).click();
  const rents = page.getByLabel("Weekly rent (£)");
  await rents.first().fill("125.50");
  await page.getByRole("button", { name: "44 weeks" }).first().click();
  await page.getByRole("button", { name: "51 weeks" }).last().click();
  const review = page.getByRole("button", { name: "Skip journey and go to review" });
  await review.click();
  const summary = page.locator(".review-summary");
  await expect(summary).toContainText("Rent missing for 1 home");
  await expect(summary).toContainText("Contract lengths differ");
  await expect(summary).not.toContainText("£0.00");
  await expect(summary.getByRole("listitem").first()).toContainText("£5,522.00");
  await summary.getByRole("button", { name: "Add weekly rent for Hill flat" }).click();
  await expect(rents.last()).toBeFocused();
  await review.click();
  const checks = page.getByRole("checkbox", { name: "I’ve checked these details" });
  await checks.first().check();
  await checks.last().check();
  await expect(page.getByText(/2 of 2 checked/)).toBeVisible();
  await page.getByText(/Customise your comparison/).click();
  await page.getByLabel("Comparison question", { exact: true }).fill("Where should I live?");
  await page.getByRole("button", { name: "Edit costs" }).click();
  await rents.last().fill("0");
  await review.click();
  await expect(summary).toContainText("£0.00 – £125.50");
  await expect(summary.getByRole("listitem").last().getByText("£0.00")).toHaveCount(2);
  await expect(checks.first()).toBeChecked();
  await expect(checks.last()).not.toBeChecked();
  await expect(page.getByLabel("Comparison question", { exact: true })).toHaveValue("Where should I live?");
  expect(await page.locator(".create-form").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test("saved results compare rent periods and handle a longer incomplete shortlist", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/create");
  await page.getByRole("button", { name: /Add another house/ }).click();
  const names = page.getByPlaceholder("Accommodation name");
  for (const [i, name] of ["Town flat", "Hill flat", "Park flat"].entries()) await names.nth(i).fill(name);
  await page.getByRole("button", { name: /Continue to costs/ }).click();
  for (const [i, rent] of ["120", "125", "120"].entries()) {
    await page.getByLabel("Weekly rent (£)").nth(i).fill(rent);
  }
  await page.getByLabel("Contract length (weeks)").first().fill("51");
  await page.getByLabel("Contract length (weeks)").nth(1).fill("44");
  await page.getByText("Deposit and bills").first().click();
  await page.getByRole("button", { name: "None", exact: true }).first().click();
  await page.getByRole("button", { name: "Skip journey and go to review" }).click();
  await page.getByRole("button", { name: "Create comparison" }).click();
  const summary = page.getByRole("region", { name: "Comparison summary" });
  await expect(summary).toContainText("Tie · Town flat · Park flat");
  await expect(summary.locator(".rent-gap")).toHaveText(["£5.00 below the highest weekly rent"]);
  const chart = summary.getByRole("region", { name: "Compare by measure" });
  await expect(chart).toContainText("£5.00 difference");
  await chart.getByLabel("Reference home").selectOption("1");
  await expect(chart.getByRole("listitem").first()).toContainText("£5.00 less");
  await chart.getByRole("button", { name: "Contract rent" }).click();
  await expect(chart).toContainText("£6,120.00");
  await expect(chart).toContainText("£5,500.00");
  await expect(chart).not.toContainText("difference");
  await expect(chart.getByRole("listitem").first()).toContainText("Different lengths");
  await expect(chart.locator(".tradeoff-track")).toHaveCount(2);
  await chart.getByRole("button", { name: "Deposit" }).click();
  await expect(chart.getByText("Unknown")).toHaveCount(3);
  await chart.getByRole("button", { name: "Journey" }).click();
  await expect(chart.locator(".tradeoff-track")).toHaveCount(0);
  for (const tile of await summary.locator(".rent-highlight").all()) {
    const label = await tile.locator("dt").boundingBox();
    const value = await tile.locator("strong").boundingBox();
    expect(value!.y).toBeGreaterThanOrEqual(label!.y + label!.height - 1);
  }
  await expect(summary).toContainText("Incomplete");
  await expect(summary).toContainText("Contract lengths differ");
  await expect(page.locator(".sidebar-facts li").first()).toContainText("Places3");
  const card = page.getByRole("article", { name: "Town flat", exact: true });
  await expect(card.getByText("No photo added")).toBeVisible();
  await expect(card.locator('[data-state="known"]').filter({ hasText: "Bills" })).toContainText("Excluded");
  await expect(card.locator('[data-state="unknown"]').filter({ hasText: "Internet" })).toContainText("Not provided");
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  await expect(page.locator("#result-cards .result-extra:visible")).toHaveCount(3);
  expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole("button", { name: "Collapse all", exact: true }).click();
  await expect(card.getByText("Rent for contract")).toBeHidden();
  await card.getByRole("button", { name: "More details" }).click();
  await expect(card.getByText("£6,120.00")).toBeVisible();
  await card.getByRole("button", { name: "Hide details" }).click();
  await expect(card.getByRole("button", { name: "Mark details reviewed" })).toBeVisible();
  expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await summary.getByText(/Compare details/).click();
  await expect(summary.getByText("Still to check")).toBeVisible();
  expect(await summary.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole("group", { name: "Choose a home" }).getByRole("button", { name: /Town flat/ }).click();
  const tradeoffs = page.getByRole("region", { name: "Choice trade-offs" });
  await expect(tradeoffs).toContainText("£5.00 less");
  await expect(tradeoffs.getByRole("row", { name: /Weekly rent/ }).locator(".choice-track")).toHaveCount(2);
  await expect(tradeoffs.getByRole("row", { name: /Contract rent/ }).locator(".choice-track")).toHaveCount(0);
  await expect(tradeoffs).toContainText("Different lengths");
  await tradeoffs.getByLabel("Compare against").selectOption("C");
  await expect(tradeoffs).toContainText("Same");
  await expect(tradeoffs).not.toContainText("Different lengths");
  const planner = page.getByRole("region", { name: "Rent and bills estimate" });
  await planner.getByLabel(/Weekly limit including bills/).fill("130");
  const overview = planner.getByRole("status");
  await expect(overview.locator("[data-fit]")).toHaveText([
    /Town flat.*Unknown/, /Hill flat.*Unknown/, /Park flat.*Unknown/,
  ]);
  const increase = planner.getByRole("button", { name: "Increase bills for Town flat by £1" });
  const decrease = planner.getByRole("button", { name: "Decrease bills for Town flat by £1" });
  await expect(increase).toBeDisabled();
  const bills = planner.getByLabel(/Extra bills per week/).first();
  await bills.fill("0");
  await expect(decrease).toBeDisabled();
  await expect(overview).toContainText("1 of 3 within");
  await bills.fill("10");
  await expect(overview).toContainText("At limit");
  await bills.fill("9.25");
  await increase.click();
  await expect(bills).toHaveValue("10.25");
  await expect(overview).toContainText("0 of 3 within");
  await expect(planner).toContainText("£0.25 over your weekly limit");
  await planner.getByRole("button", { name: "Full contract" }).click();
  await expect(planner).toContainText("£6,642.75 over 51 weeks");
  await decrease.click();
  await expect(overview).toContainText("1 of 3 within");
  await expect(planner).toContainText("£0.75 under your weekly limit");
  await expect(planner.locator(".rent-stack")).toHaveCount(1);
  expect(await planner.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test("mobile choice separates saved decisions from edits and confirms clearing", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/create");
  const names = page.getByPlaceholder("Accommodation name");
  await names.first().fill("Town flat");
  await names.last().fill("Hill flat");
  await page.getByRole("button", { name: /Continue to costs/ }).click();
  await page.getByLabel("Weekly rent (£)").first().fill("125");
  await page.getByRole("button", { name: "Skip journey and go to review" }).click();
  await page.getByRole("button", { name: "Create comparison" }).click();
  await page.getByRole("link", { name: "Review choice A · Town flat" }).click();
  await expect(page.locator("#decision-home-A")).toBeFocused();
  const panel = page.getByRole("region", { name: "Make your decision" });
  const save = panel.getByRole("button", { name: "Save decision" });
  await expect(save).toBeDisabled();
  const town = panel.getByRole("button", { name: /Town flat/ });
  const hill = panel.getByRole("button", { name: /Hill flat/ });
  await expect(hill).toContainText("Rent unknown");
  await expect(hill).toContainText("Bills unknown");
  await town.click();
  const tradeoffs = panel.getByRole("region", { name: "Choice trade-offs" });
  await expect(tradeoffs.getByRole("columnheader").nth(1)).toContainText("Town flat");
  await expect(tradeoffs.getByRole("row", { name: /Weekly rent/ })).toContainText("Unknown");
  await expect(tradeoffs).not.toContainText("£0.00");
  await expect(tradeoffs.locator(".choice-track")).toHaveCount(0);
  const note = panel.getByRole("textbox");
  await note.fill("Short walk");
  await save.click();
  const saved = panel.locator(".decision-saved");
  await expect(saved).toContainText("Town flat");
  await hill.click();
  await note.fill("More space");
  await expect(saved).toContainText("Town flat");
  await expect(panel.getByRole("status")).toContainText("Unsaved changes");
  await expect(panel.getByRole("status")).toContainText("Switch from Town flat to Hill flat");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.getByText("Discard changes").click();
  await expect(town).toHaveAttribute("aria-pressed", "true");
  await expect(note).toHaveValue("Short walk");
  await hill.click();
  await note.fill("More space");
  await panel.getByText("Update decision").click();
  await expect(saved).toContainText("Hill flat");
  await expect(panel.getByRole("status")).toContainText("✓ Hill flat");
  const clear = panel.getByText("Clear decision");
  page.once("dialog", dialog => dialog.dismiss());
  await clear.click();
  await expect(note).toHaveValue("More space");
  page.once("dialog", dialog => dialog.accept());
  await clear.click();
  await expect(saved).toHaveCount(0);
  await expect(tradeoffs).toHaveCount(0);
  await expect(note).toHaveValue("");
  await expect(save).toBeDisabled();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test("examples match filters on one home and reset the mobile grid", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/examples");
  const browse = page.getByRole("region", { name: "Explore comparisons" });
  const cards = browse.getByRole("article");
  await expect(cards).toHaveCount(6);
  await browse.getByRole("button", { name: "Load more examples" }).click();
  await expect(cards).toHaveCount(12);
  await browse.getByRole("button", { name: "En-suite", exact: true }).click();
  await expect(cards).toHaveCount(6);
  await browse.getByRole("searchbox").fill("Juniper House");
  await browse.getByRole("button", { name: "Bills included" }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.getByText("✓ Matches filters")).toHaveCount(1);
  await browse.getByLabel(/Max rent/).fill("160");
  await expect(browse.getByText(/No matches here/)).toBeVisible();
  await browse.getByRole("button", { name: "Clear filters" }).click();
  await expect(cards).toHaveCount(6);
  await expect(browse.getByRole("button", { name: "Any room" })).toHaveAttribute("aria-pressed", "true");
  expect(await browse.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await cards.first().getByRole("link").click();
  await expect(page).toHaveURL(/\/c\/demo$/);
});

test("empty dashboard previews sample bills without creating a comparison", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/my-comparisons");
  const preview = page.getByRole("region", { name: "Try a sample comparison" });
  await expect(page.getByText("Example · Not saved")).toBeVisible();
  await expect(preview).toContainText("Juniper House costs £220 less");
  await preview.getByRole("slider").press("Home");
  await expect(preview).toContainText("Alder Court costs £260 less");
  await expect(page.locator(".dashboard-list > li")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Start with two homes" })).toHaveAttribute("href", "/create");
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await page.locator(".welcome").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.reload();
  await expect(preview.getByRole("slider")).toHaveValue("10");
});

test("mobile dashboard combines search with decisions and confirms removal", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/my-comparisons");
  await page.getByRole("link", { name: /New comparison/ }).click();
  const homes = page.getByPlaceholder("Accommodation name");
  await homes.first().fill("Oak House");
  await homes.last().fill("River flat");
  await page.getByRole("button", { name: /Continue to costs/ }).click();
  await page.getByLabel("Weekly rent (£)").first().fill("125");
  await page.goBack();
  await expect(page.getByText(/Draft · Step 2/)).toBeVisible();
  await expect(page.locator(".welcome-example")).toHaveCount(0);
  await page.getByRole("link", { name: "Resume comparison" }).click();
  await expect(page.getByLabel("Weekly rent (£)").first()).toHaveValue("125");
  await page.getByText("Skip journey and go to review").click();
  await page.getByRole("button", { name: "Create comparison" }).click();
  await page.locator(".decision-choices button").first().click();
  await page.getByLabel(/Why this home/).fill("Near the station");
  await page.getByRole("button", { name: "Save decision" }).click();
  await page.locator(".back-dashboard").click();
  const dashboard = page.locator(".shortlist-dashboard");
  await expect(dashboard.getByText("Chosen · Oak House")).toBeVisible();
  await expect(dashboard.locator('[data-chosen="true"]')).toContainText("Oak House");
  await expect(dashboard.locator(".shortlist-track")).toHaveCount(1);
  await expect(dashboard.getByText("Lowest rent")).toHaveCount(0);
  await expect(dashboard.getByText("Near the station")).toBeHidden();
  await dashboard.getByText("Why I chose this home").click();
  await expect(dashboard.getByText("Near the station")).toBeVisible();
  await dashboard.getByText("Why I chose this home").click();
  await dashboard.getByRole("button", { name: "Contract rent" }).click();
  await expect(dashboard.getByRole("button", { name: "Contract rent" })).toHaveAttribute("aria-pressed", "true");
  await dashboard.getByRole("button", { name: "Weekly rent" }).click();
  await expect(dashboard.getByText("Rent unknown")).toBeVisible();
  const search = dashboard.getByRole("searchbox");
  const progress = dashboard.getByRole("progressbar", { name: "Homes reviewed" });
  await expect(progress).toHaveAttribute("max", "2");
  await expect(progress).toHaveAttribute("value", "0");
  await search.fill("Near the station");
  await expect(dashboard.getByText("No matching comparisons")).toBeVisible();
  await expect(dashboard.getByRole("button", { name: /Decided/ })).toContainText("0");
  await search.fill("River");
  await expect(dashboard.getByRole("button", { name: /Decided/ })).toContainText("1");
  await dashboard.getByRole("button", { name: /Still deciding/ }).click();
  await expect(dashboard.getByText("No matching comparisons")).toBeVisible();
  await dashboard.getByRole("button", { name: /Decided/ }).click();
  await expect(search).toHaveValue("River");
  await expect(dashboard.getByText("Open comparison")).toBeVisible();
  expect(await dashboard.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dashboard.getByText("More", { exact: true }).click();
  await dashboard.getByText("Make a copy").click();
  await dashboard.getByText("Clear filters").click();
  await expect(dashboard.getByText("Open comparison")).toHaveCount(2);
  const copy = dashboard.locator(".dashboard-list > li").filter({ hasText: "Copy of" });
  await expect(copy.getByText("Still deciding")).toBeVisible();
  await copy.getByText("More", { exact: true }).click();
  await copy.getByText("Remove", { exact: true }).click();
  await copy.getByText("Cancel").click();
  await copy.getByText("Remove", { exact: true }).click();
  await copy.getByText("Yes, remove").click();
  await expect(dashboard.getByText("Open comparison")).toHaveCount(1);
  await dashboard.getByRole("link", { name: "Chosen · Oak House" }).click();
  await expect(page).toHaveURL(/#decision-title$/);
  await expect(page.getByRole("heading", { name: "Make your decision" })).toBeInViewport();
  await expect(page.locator(".decision-saved")).toContainText("Oak House");
});

test("saved homes compare weekly costs and link to the matching cards", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses?sample=1");
  const grid = page.locator(".feed-grid");
  for (const name of ["Oak House", "The Mill"]) {
    await grid.getByRole("button", { name: "Save " + name }).click();
  }
  await page.getByRole("button", { name: "Saved (2)" }).click();
  await expect(page.getByRole("heading", { name: "Saved homes" })).toBeVisible();
  const chart = page.getByRole("region", { name: "Saved weekly costs" });
  await expect(chart.getByRole("link")).toHaveCount(2);
  await chart.getByRole("link", { name: /The Mill.*£146/ }).click();
  const mill = grid.getByRole("article").filter({ hasText: "The Mill" });
  await expect(mill).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await mill.getByRole("button", { name: "Save The Mill" }).click();
  await expect(chart).toHaveCount(0);
  await expect(grid.getByRole("article")).toHaveCount(1);
});

test("mobile Homes filters samples and keeps the tray clear of Kriby", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses?sample=1");
  await expect(page.getByRole("main").getByLabel("Describe the home you’re looking for")).toBeHidden();
  await page.getByRole("main").getByText("Describe what you need").click();
  await expect(page.getByRole("main").getByLabel("Describe the home you’re looking for")).toBeVisible();
  await page.getByRole("main").getByText("Describe what you need").click();
  const grid = page.getByRole("main").locator(".feed-grid");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Max rent (£/wk)" }).fill("130");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(grid.getByText("Oak House", { exact: true })).toHaveCount(0);
  await expect(grid.getByText("The Mill", { exact: true })).toBeVisible();
  const mill = grid.getByRole("article").filter({ hasText: "The Mill" });
  await expect(mill.locator(".sample-photos img")).toHaveCount(3);
  await expect(mill.locator(".listing-total")).toContainText("Rent + bills");
  await expect(mill.locator(".feed-title")).toContainText("£146/wk");
  await expect(mill.locator(".listing-links").getByRole("link")).toHaveCount(2);
  const split = mill.getByRole("group", { name: "Weekly rent and bills" });
  await expect(split).toContainText("£128 rent");
  await expect(split).toContainText("£18 bills");
  expect(await split.locator("i").evaluate(el => parseFloat(el.style.width))).toBeCloseTo(128 / 146 * 100, 2);
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(grid.getByText("Oak House", { exact: true })).toBeVisible();
  await grid.getByRole("button", { name: "Save Oak House" }).click();
  await expect(page.getByRole("button", { name: "Saved (1)" })).toBeVisible();
  for (const name of ["Oak House", "The Mill"]) {
    const card = grid.getByRole("article").filter({ hasText: name });
    await card.getByRole("button", { name: "Add to compare" }).click();
  }
  const tray = page.locator(".feed-selection");
  await expect(tray.getByRole("link", { name: "Compare (2)" })).toHaveAttribute("href", /sample=1/);
  await expect(tray.locator("img")).toHaveCount(2);
  await expect(tray.getByRole("status")).toHaveText("£4/wk gap");
  const trayBox = await tray.boundingBox();
  const kriby = await page.locator(".kriby-launch").boundingBox();
  expect(trayBox!.y + trayBox!.height).toBeLessThanOrEqual(kriby!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await tray.getByRole("button", { name: "Remove The Mill from comparison" }).click();
  await expect(tray.getByRole("status")).toHaveText("Pick another home");
  await expect(tray.getByRole("link")).toHaveCount(0);
  await expect(tray.locator("li")).toContainText("Oak House");
  await grid.getByRole("link", { name: "View photos and details for Oak House" }).click();
  await expect(page.getByRole("heading", { name: "Oak House" })).toBeVisible();
});

test("mobile passport opens a larger gallery and jumps to costs and evidence", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses/demo-mill");
  const gallery = page.getByRole("region", { name: "Property gallery" });
  const add = await page.getByRole("button", { name: "Add to compare" }).boundingBox();
  const launcher = await page.locator(".kriby-launch").boundingBox();
  expect(add!.y + add!.height).toBeLessThanOrEqual(launcher!.y);
  const expand = gallery.getByRole("button", { name: "View larger" });
  await expand.click();
  const viewer = page.getByRole("dialog", { name: "Enlarged property photos" });
  await viewer.getByRole("button", { name: /^Show photo 3/ }).click();
  await expect(viewer.getByAltText("Illustrative en-suite bathroom")).toBeVisible();
  await viewer.getByRole("button", { name: /^Show photo 1/ }).click();
  await expect(viewer.getByAltText("Illustrative bedroom")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByAltText("Illustrative kitchen")).toBeVisible();
  await viewer.getByRole("button", { name: "Next photo" }).click();
  await expect(viewer.getByAltText("Illustrative en-suite bathroom")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(expand).toBeFocused();
  await expect(gallery.getByRole("img", { name: "Illustrative en-suite bathroom" })).toBeVisible();
  await gallery.evaluate(el => {
    const point = (clientX: number) => new Touch({ identifier: 1, target: el, clientX, clientY: 100 });
    el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [point(220)] }));
    el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [point(60)] }));
  });
  await expect(gallery.getByRole("img", { name: "Illustrative bedroom" })).toBeVisible();
  await expect(page.locator(".pp-metrics")).toContainText("£146");
  await expect(page.locator(".pp-basis")).toContainText("unconfirmed");
  await page.getByRole("link", { name: "Living costs" }).click();
  await expect(page.locator("#pp-costs")).toBeInViewport();
  await expect(page.getByRole("group", { name: "Weekly cost breakdown" })).toContainText("£146");
  await expect(page.locator(".pp-coverage li")).toHaveCount(6);
  await page.getByRole("link", { name: "Details & evidence" }).click();
  await expect(page.locator("#pp-details")).toBeInViewport();
  await page.getByText("Broadband and mobile coverage unknown").click();
  await expect(page.getByText(/test your mobile signal indoors/)).toBeVisible();
  await expect(page.getByText("Community observations unavailable.")).toBeVisible();
  await expect(page.getByText("No eligible community observations.")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile community combines topics with search and reviews voice text before posting", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: class {
      onresult!: (event: unknown) => void;
      onend!: () => void;
      start() {
        this.onresult({ results: [[{ transcript: "Can I check the heating?" }]] });
        this.onend();
      }
      abort() {}
    } });
  });
  await page.goto("/community?sample=1");
  const nav = page.getByRole("navigation", { name: "Quick navigation" });
  const launcher = page.getByRole("button", { name: "Ask Kriby" });
  const button = await launcher.boundingBox();
  expect(button!.y + button!.height).toBeLessThan((await nav.boundingBox())!.y);
  await launcher.click();
  await expect(page.getByRole("dialog", { name: "Kriby comparison assistant" })).toBeVisible();
  await page.keyboard.press("Escape");
  const topics = page.getByLabel("Filter posts by topic");
  const search = page.getByLabel("Search posts");
  await topics.selectOption("Deposits");
  await search.fill("£600");
  await expect(page.getByRole("article").first()).toContainText("£600 deposit");
  await topics.selectOption("Bills included");
  await expect(page.getByText("No matching posts")).toBeVisible();
  await page.getByText("See latest posts").click();
  const composer = page.locator(".composer");
  const mic = composer.getByRole("button", { name: "Dictate post" });
  page.once("dialog", dialog => dialog.dismiss());
  await mic.click();
  await expect(page.getByLabel("Your post")).toHaveValue("");
  page.once("dialog", dialog => dialog.accept());
  await mic.click();
  await expect(page.getByLabel("Your post")).toHaveValue("Can I check the heating?");
  await expect(page.getByLabel("Audience")).toHaveValue("Everyone");
  await expect(page.getByRole("article").filter({ hasText: "Can I check the heating?" })).toHaveCount(0);
  await expect(composer.getByText("Check the text before posting.")).toBeVisible();
  await composer.getByRole("button", { name: "Undo dictation" }).click();
  await expect(page.getByLabel("Your post")).toHaveValue("");
  expect(await composer.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByLabel("Your post").fill("a".repeat(520));
  await expect(composer.getByRole("status").filter({ hasText: "80 characters left" })).toBeVisible();
  await page.getByLabel("Your post").fill("Can I check the heating first?");
  await composer.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByRole("article").first()).toContainText("Can I check the heating first?");
  await page.reload();
  await expect(page.getByRole("article").first()).toBeVisible();
  await expect(page.getByText("Can I check the heating first?")).toHaveCount(0);
});

test("compact directory combines local search and quick filters", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/community/discover");
  await page.getByRole("button", { name: /^Topics [1-9]\d*$/ }).click();
  await expect(page.getByRole("heading", { name: "Deposits" })).toBeVisible();
  const search = page.getByLabel("Find a community");
  await search.fill("M14 6AB");
  await expect(page.getByText(/No matching communities/)).toBeVisible();
  await expect(page).toHaveURL(/\/community\/discover$/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toHaveValue("");
  await page.getByRole("button", { name: "Neighbourhoods" }).click();
  await expect(page.getByRole("heading", { name: "Hulme" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Deposits" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("My communities gives mobile guests a route to discover without private controls", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/community/following");
  await expect(page.getByRole("heading", { name: "My communities" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to manage your communities" })).toHaveAttribute("href", "/login");
  await expect(page.getByLabel("Notifications", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Explore areas and topics" }).click();
  await expect(page.getByLabel("Find a community")).toBeVisible();
});

test("mobile example replies survive collapse and stay within their thread", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/community?sample=1#question-1");
  const thread = page.locator("#question-1");
  const field = thread.getByLabel("Your answer");
  await field.fill("What about move-in costs?");
  const toggle = thread.getByRole("button", { name: "14 replies" });
  await toggle.click();
  await expect(field).toBeHidden();
  await expect(toggle).toHaveAccessibleDescription("Unsent reply");
  await toggle.click();
  await expect(field).toHaveValue("What about move-in costs?");
  await thread.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(field).toHaveValue("");
  await expect(thread.getByRole("button", { name: "15 replies" })).toBeVisible();
  await expect(thread.getByText("Unsent reply")).toHaveCount(0);
  await expect(thread.getByText("What about move-in costs?", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("sample room picker keeps mobile audience choices local and cancellable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: class {
      onend!: () => void;
      start() {}
      stop() { this.onend(); }
      abort() {}
    } });
  });
  await page.goto("/community?sample=1");
  const picker = page.getByRole("button", { name: "Group rooms · Preview" });
  await picker.click();
  const dialog = page.getByRole("dialog", { name: "Group rooms" });
  await dialog.getByLabel("Leeds renters").check();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByLabel("Audience")).toHaveValue("Rooms");
  await picker.click();
  await dialog.getByLabel("Manchester renters").check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Edit rooms · Leeds renters", exact: true })).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Dictate post" }).click();
  const edit = page.getByRole("button", { name: /Edit rooms/ });
  await expect(edit).toBeDisabled();
  await expect(picker).toBeDisabled();
  await expect(page.getByLabel("Audience")).toBeDisabled();
  await page.getByRole("button", { name: /Stop dictation/i }).click();
  await expect(edit).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile example group reflects a tie and links votes to housemates", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/groups");
  const nav = await page.getByRole("navigation", { name: "Quick navigation" }).boundingBox();
  const kriby = await page.getByRole("button", { name: "Ask Kriby" }).boundingBox();
  expect(kriby!.y + kriby!.height).toBeLessThan(nav!.y);
  const summary = page.locator(".flat-tally");
  await expect(summary).toContainText("The Mill leads");
  const mill = page.locator("#group-home-1");
  await expect(mill.locator(".flat-price")).toContainText("£146/wk");
  await expect(mill.locator(".flat-price")).toContainText("£6,424");
  await expect(mill.locator(".shortlist-voters b")).toHaveCount(2);
  await page.getByRole("button", { name: "Vote for Oak House as Sam" }).click();
  await expect(summary).toContainText("Tied for first");
  await expect(page.locator(".flat-shortlist .vote-lead")).toHaveText(["Joint lead", "Joint lead"]);
  const oakCard = page.locator(".flat-shortlist li").filter({ hasText: "Oak House" });
  await expect(oakCard.locator(".shortlist-voters small")).toHaveText("Priya, Sam");
  await expect(oakCard.locator(".shortlist-voters b")).toHaveCount(2);
  await expect(oakCard.locator(".vote-track > span")).toHaveAttribute("style", /width: 50%/);
  await expect(summary).toContainText("2 votes each");
  await page.getByRole("link", { name: "See housemate votes" }).click();
  await expect(page).toHaveURL(/#members$/);
  await expect(page.locator("#members li").filter({ hasText: "Sam" })).toContainText("Oak House");
  await page.getByRole("link", { name: "View votes ↑" }).click();
  await page.getByRole("button", { name: "Remove Sam’s vote for Oak House" }).click();
  await expect(summary).toContainText("The Mill leads");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("example housemate chat lets users edit suggestions and clears on reload", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/groups#chat");
  const chat = page.getByRole("region", { name: "Housemate chat" });
  const input = chat.getByLabel("Housemate message", { exact: true });
  const send = chat.getByRole("button", { name: "Send housemate message" });
  const log = chat.getByRole("log");
  await input.fill("   ");
  await expect(send).toBeDisabled();
  await input.fill("");
  await chat.getByRole("button", { name: "Compare bills?" }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Compare bills?");
  await expect(log).not.toContainText("Compare bills?");
  await input.press("End");
  await input.press("Shift+Enter");
  await input.pressSequentially("On Friday?");
  await input.press("Enter");
  await expect(log).toContainText("Compare bills? On Friday?");
  await expect(input).toHaveValue("");
  await input.fill("x".repeat(500));
  await expect(chat.getByRole("status")).toHaveText("0 characters left");
  await send.click();
  await expect(log).toContainText("x".repeat(500));
  expect(await log.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(log).toBeVisible();
  await expect(log).not.toContainText("On Friday?");
});

test("housemate chat stays reachable while scrolling and keeps unsent text", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/groups");
  const chat = page.getByRole("region", { name: "Housemate chat" });
  const toggle = chat.getByRole("button", { name: "Housemate chat" });
  await expect(toggle).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await toggle.click();
  const input = chat.getByLabel("Housemate message", { exact: true });
  await input.fill("Can we visit?");
  await input.press("Escape");
  await expect(input).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAccessibleName("Housemate chat Draft");
  await page.evaluate(() => window.scrollTo(0, 0));
  await toggle.click();
  await expect(input).toHaveValue("Can we visit?");
  const nav = await page.getByRole("navigation", { name: "Quick navigation" }).boundingBox();
  const box = await chat.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(nav!.y);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(input).toHaveValue("Can we visit?");
});

test("desktop housemate chat floats from first load through the footer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/groups");
  const chat = page.getByRole("region", { name: "Housemate chat" });
  const input = chat.getByLabel("Housemate message", { exact: true });
  await expect(input).toBeInViewport();
  const start = await chat.boundingBox();
  for (const fraction of [0.5, 1, 0]) {
    await page.evaluate(f => window.scrollTo({
      top: (document.documentElement.scrollHeight - innerHeight) * f, behavior: "instant",
    }), fraction);
    await expect(chat).toBeInViewport({ ratio: 0.99 });
    expect((await chat.boundingBox())!.y).toBeCloseTo(start!.y, 0);
  }
  const kriby = await page.getByRole("button", { name: "Ask Kriby" }).boundingBox();
  expect(start!.y + start!.height).toBeLessThan(kriby!.y);
  await chat.getByRole("button", { name: /Housemate chat/, expanded: true }).click();
  await expect(input).toBeHidden();
  await chat.getByRole("button", { name: "Housemate chat" }).click();
  await expect(input).toBeInViewport();
});

test("mobile quick navigation follows system and explicit colour themes", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/compare");
  const nav = page.getByRole("navigation", { name: "Quick navigation" });
  const current = nav.locator('[aria-current="page"]');
  await expect(current).toHaveText("Compare");
  await expect(nav).toHaveCSS("background-color", "rgba(15, 23, 42, 0.92)");
  await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveCSS("color", "rgb(148, 163, 184)");
  await expect(current).toHaveCSS("color", "rgb(110, 231, 183)");
  await expect(current).toHaveCSS("background-color", "rgba(16, 185, 129, 0.15)");
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await expect(nav).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(current).toHaveCSS("color", "rgb(48, 79, 254)");
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await expect(current).toHaveCSS("color", "rgb(110, 231, 183)");
});

test("mobile links fill the bar evenly and leave Kriby floating above it", async ({ page }) => {
  await page.goto("/community?sample=1");
  const nav = page.getByRole("navigation", { name: "Quick navigation" });
  const launch = page.getByRole("button", { name: "Ask Kriby" });
  for (const width of [320, 390, 760]) {
    await page.setViewportSize({ width, height: 812 });
    for (const count of [5, 6, 4, 3, 1]) {
      const boxes = await nav.evaluate((bar, count) => {
        while (bar.children.length > count) bar.lastElementChild!.remove();
        while (bar.children.length < count) bar.append(bar.firstElementChild!.cloneNode(true));
        return Array.from(bar.children, link => link.getBoundingClientRect().toJSON());
      }, count);
      expect(boxes[0].left).toBe(0);
      expect(boxes.at(-1).right).toBeCloseTo(width, 0);
      for (const box of boxes) expect(box.width).toBeCloseTo(width / count, 0);
      const button = await launch.boundingBox();
      expect(button!.y + button!.height + 8).toBeLessThan((await nav.boundingBox())!.y);
    }
    await page.reload();
  }
});

test("mobile budget switches periods without changing the limit and opens the chosen breakdown", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget");
  const slider = page.getByRole("slider", { name: "Your housing limit" });
  await slider.press("Home");
  await expect(page.locator(".budget-summary")).toContainText("£55");
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await expect(slider).toHaveValue("80");
  await expect(page.locator(".budget-amount")).toContainText("£346.67");
  await expect(page.locator(".budget-summary")).toContainText("£238.33");
  const sort = page.getByRole("button", { name: "Lowest cost first" });
  await sort.click();
  await expect(sort).toHaveAttribute("aria-pressed", "true");
  const bars = page.locator(".fit-track");
  await expect(bars).toHaveCount(3);
  const widths = await bars.evaluateAll(nodes => nodes.map(node =>
    Array.from(node.querySelectorAll("span")).reduce((sum, part) => sum + part.getBoundingClientRect().width, 0)
  ));
  expect(widths).toEqual([...widths].sort((a, b) => a - b));
  await expect(bars.first().locator("i")).not.toHaveCSS("left", "0px");
  // £615.33 monthly cost minus the displayed £346.67 limit.
  await expect(page.locator(".budget-fit li").filter({ hasText: "Oak House" })).toContainText("£268.66 over");
  await slider.press("End");
  await expect(page.getByText("3 of 3 homes within budget")).toBeVisible();
  await page.locator(".budget-fit").getByRole("link", { name: "Oak House" }).click();
  await expect(page.getByLabel("Home for spending breakdown")).toHaveValue("0");
  await expect(page.locator(".spend-ring")).toContainText("£897");
  await page.getByRole("button", { name: "Weekly", exact: true }).click();
  await expect(slider).toHaveValue("500");
  await expect(page.locator(".spend-ring")).toContainText("£207");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("custom weekly spending follows the chosen home and stays out of the housing limit", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget#spending");
  const chart = page.locator("#spending");
  const limit = page.getByRole("slider", { name: "Your housing limit" });
  const initial = await limit.inputValue();
  await chart.getByText("Adjust living costs").click();
  const food = chart.getByLabel("Food (£/week)");
  await food.fill("40.25");
  await chart.getByLabel("Home for spending breakdown").selectOption("0");
  await expect(chart.locator(".spend-ring")).toContainText("£212.25");
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await expect(chart.locator(".spend-ring")).toContainText("£919.75");
  await expect(limit).toHaveValue(initial);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(food).toHaveValue("35");
});

test("income and savings use the selected home and clear on reload", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget#spending");
  const plan = page.locator(".income-plan");
  await plan.locator("summary").click();
  await plan.getByLabel("Enter amounts").selectOption("month");
  const pay = plan.getByLabel("Take-home pay (£)");
  await pay.fill("1300");
  await plan.getByLabel("Savings goal (£)").fill("130");
  await expect(plan).toContainText("£59 left per week after saving £30");
  await page.getByLabel("Home for spending breakdown").selectOption("0");
  await expect(plan).toContainText("£63 left per week after saving £30");
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await expect(plan).toContainText("£273 left per month after saving £130");
  await expect(pay).toHaveValue("1300");
  await expect(plan.getByLabel("Enter amounts")).toHaveValue("month");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(pay).toHaveValue("");
});

test("mobile balance bars select the home and follow the budget period", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget#spending");
  await page.locator(".income-plan summary").click();
  await page.getByLabel("Take-home pay (£)").fill("217");
  await page.getByLabel("Savings goal (£)").fill("10");
  const chart = page.getByRole("group", { name: "Compare remaining money" });
  const victoria = chart.getByRole("button", { name: /Victoria Court/ });
  await victoria.click();
  await expect(victoria).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Home for spending breakdown")).toHaveValue("2");
  await expect(page.locator(".spend-ring")).toContainText("£200");
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await expect(victoria).toContainText("£30.33 left");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Clear income and savings" }).click();
  await expect(chart).toHaveCount(0);
});

test("Saved uses the shared theme and separates examples from personal collections", async ({ page }) => {
  await page.goto("/saved");
  for (const [width, theme] of [[320, "dark"], [1280, "light"]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(mode => document.documentElement.dataset.theme = mode, theme);
    const library = page.locator(".landing.cw-home .saved-library");
    await expect(library.getByRole("heading", { name: "Saved", exact: true })).toBeVisible();
    await expect(library.getByRole("link", { name: /Saved homes/ })).toHaveAttribute("href", "/houses?saved=1");
    await expect(library.getByRole("link", { name: /Saved comparisons/ })).toHaveAttribute("href", "/my-comparisons");
    await expect(library.getByText("Saved for this visit only.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("profile cards sync budget edits and preserve the saved amount on cancel", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/profile");
  const card = page.locator('[data-section="budget"]');
  await card.click();
  const dialog = page.getByRole("dialog", { name: "Edit weekly budget" });
  const slider = dialog.getByRole("slider");
  await dialog.getByRole("spinbutton").fill("168");
  await expect(slider).toHaveValue("168");
  await expect(dialog).toContainText("About £728 per month");
  await slider.press("ArrowRight");
  await expect(dialog.getByRole("spinbutton")).toHaveValue("169");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(card).toContainText("£169");
  await card.getByRole("button").click();
  await slider.press("ArrowRight");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(card).toContainText("£169");
  await page.getByRole("link", { name: "Housing profiles ↓" }).click();
  await expect(page.locator("#housing-profiles-title")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile housing editor keeps optional priorities compact", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/profile");
  await page.getByRole("button", { name: "+ Add profile" }).click();
  const editor = page.locator(".housing-profile-editor");
  await expect(editor.locator("details[open]")).toHaveCount(0);
  const priorities = editor.locator("summary").filter({ hasText: /^Preferences/ });
  await priorities.click();
  const weight = editor.getByRole("radio", { name: "4" });
  await weight.check();
  await priorities.click();
  await priorities.click();
  await expect(weight).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editor).toHaveCount(0);
});

test("disabled My Home keeps the branded shell without household controls", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/my-home");
  await expect(page.locator(".home-dashboard .living-banner h1")).toHaveText("My Home");
  await expect(page.getByRole("heading", { name: "My Home is unavailable" })).toBeVisible();
  await expect(page.getByText("Join a household")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("How it works switches steps and demonstrates contract costs on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/how-it-works");
  const path = page.getByRole("group", { name: "Comparison steps" });
  await path.getByRole("button", { name: /Choose/ }).click();
  await expect(page.getByText(/Your choice stays private/)).toBeVisible();
  await path.getByRole("button", { name: /Check/ }).click();
  await page.getByRole("link", { name: /Try the cost example/ }).click();
  const chart = page.locator(".walk-calculator");
  await expect(chart.locator("[aria-live]")).toContainText("per week");
  await chart.getByRole("button", { name: "Full contract" }).click();
  await expect(chart.locator("[aria-live]")).toContainText("over the contract");
  await expect(chart.locator(".walk-bar i")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("pricing keeps free features accessible without a catalogue", async ({ page }) => {
  await page.goto("/pricing");
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    await expect(page.getByRole("link", { name: "Explore homes →" })).toHaveAttribute("href", "/houses");
    await expect(page.getByText("Reviewed explanations")).toBeVisible();
    await expect(page.locator(".pricing-notice")).toContainText("unavailable");
    await expect(page.getByText("Continue to secure checkout")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("estimated housing cards switch periods without changing the selected home", async ({ page }) => {
  test.skip(process.env.KW_FINANCE_SMOKE !== "1", "Requires the True Cost fixture");
  await page.goto("/compare");
  const planner = page.getByRole("main").locator(".finance-planner");
  await planner.locator(":scope > summary").click();
  await planner.getByLabel("Other monthly").fill("0");
  const selector = planner.getByLabel("Housing estimate for");
  await selector.selectOption("1");
  await planner.getByLabel("Other monthly").fill("0");
  const cards = planner.getByRole("region", { name: "Estimated housing comparison" });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await cards.getByRole("button", { name: "Annual" }).click();
    await expect(cards).toContainText("-£208.00 · Lower");
    await cards.getByRole("button", { name: "Monthly" }).click();
    await expect(cards).toContainText("-£17.34 · Lower");
    await expect(selector).toHaveValue("1");
    expect(await cards.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  }
});

test("private move-in breakdown on mobile", async ({ page }) => {
  test.skip(process.env.KW_FINANCE_SMOKE !== "1", "Requires the True Cost fixture");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget");
  await page.getByText("Explore housing costs and affordability").click();
  await page.getByText("Plan move-in costs").click();
  await page.getByLabel("Rent due by move-in").fill("100");
  await page.getByLabel("Refundable deposit due").fill("200");
  await expect(page.getByRole("button", { name: "£0 due for deposit" })).toHaveCount(0);
  await page.getByRole("button", { name: "£0 due for other costs" }).click();
  await expect(page.getByLabel("Other upfront bills")).toHaveValue("0");
  await expect(page.getByText("Cash needed by move-in · £300.00")).toBeVisible();
  const panel = page.locator(".finance-move");
  await expect(panel.locator(".move-ring")).toContainText("66.7%");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await panel.getByRole("button", { name: /Edit refundable deposit/ }).click();
    await expect(panel.getByLabel("Refundable deposit due")).toBeFocused();
    expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  }
});

test("mobile housemate limits follow the spending selection and period", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget");
  const panel = page.getByRole("region", { name: "Example housemate limits" });
  await panel.getByRole("combobox").selectOption("0");
  await expect(page.getByLabel("Home for spending breakdown")).toHaveValue("0");
  await expect(panel).toContainText("£142/wk");
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await expect(panel).toContainText("£615.33/mo");
  const options = panel.getByRole("group", { name: "Compare shared budgets" });
  const victoria = options.getByRole("button", { name: /Victoria Court/ });
  await expect(victoria).toContainText("2 of 4");
  await victoria.click();
  await expect(victoria).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toContainText("2 of 4 shared budgets fit");
  await expect(page.getByLabel("Home for spending breakdown")).toHaveValue("2");
  expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
});

test("mobile example timeline filters votes and follows Sam’s current choice", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/groups");
  const feed = page.locator("#activity");
  const sam = page.locator("#members li").filter({ hasText: "Sam" });
  const filter = feed.getByRole("button", { name: /^Votes \d+$/ });
  await expect(sam).toContainText("Not voted yet");
  await expect(sam.locator(".member-gap")).toHaveCount(0);
  await filter.click();
  await expect(feed.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Vote for Oak House as Sam" }).click();
  await expect(feed).toContainText("Sam voted for Oak House");
  await expect(sam.locator(".member-gap")).toHaveText("£17 over");
  await expect(sam.getByRole("link")).toHaveAttribute("href", "#group-home-0");
  await page.getByRole("button", { name: "Vote for The Mill as Sam" }).click();
  await expect(feed.getByRole("listitem")).toHaveCount(2);
  await expect(feed).toContainText("Sam voted for The Mill");
  await expect(sam.locator(".member-gap")).toHaveText("£21 over");
  await expect(sam).toContainText("The Mill");
  await page.getByRole("button", { name: "Remove Sam’s vote for The Mill" }).click();
  await expect(feed.getByRole("listitem")).toHaveCount(1);
  await expect(sam).toContainText("Not voted yet");
  await expect(sam.locator(".member-gap")).toHaveCount(0);
  await filter.click();
  await expect(feed.getByRole("listitem")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile invitation copies only the example URL and supports manual copying", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (url: string) => {
        if (document.body.dataset.copied) throw new Error("Denied");
        document.body.dataset.copied = url;
      } },
    });
  });
  await page.goto("/groups?source=test#members");
  const open = page.getByRole("button", { name: "Invite a friend" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Invite a friend" });
  const copy = dialog.getByRole("button", { name: "Copy example link" });
  await copy.click();
  await expect(dialog.getByRole("status")).toHaveText("Example link copied.");
  await expect(page.locator("body")).toHaveAttribute("data-copied", new URL("/groups", page.url()).href);
  await copy.click();
  await expect(dialog.getByRole("status")).toContainText("selected field");
  await expect(dialog.getByLabel("Example link")).toBeFocused();
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await expect(dialog.getByRole("status")).toBeEmpty();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).not.toBeVisible();
});

test("mobile Homes removes individual filters without clearing unfinished edits", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses?sample=1");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const main = page.getByRole("main");
  const rent = main.getByLabel("Max rent (£/wk)");
  await rent.fill("130");
  await main.locator("#extra-filters").getByRole("button", { name: "Bills included" }).click();
  await page.getByRole("button", { name: "Apply filters" }).click();
  const chips = main.getByRole("group", { name: "Applied filters" });
  await expect(chips.getByRole("button")).toHaveCount(2);
  await chips.getByRole("button", { name: "Remove Bills included" }).click();
  const grid = main.locator(".feed-grid");
  await expect(grid.getByText("The Mill", { exact:true })).toBeVisible();
  await expect(grid.getByText("Oak House", { exact:true })).toHaveCount(0);
  await rent.fill("150");
  await chips.getByRole("button", { name: /Remove Up to/ }).click();
  await expect(rent).toHaveValue("150");
  await expect(grid.getByText("Oak House", { exact:true })).toBeVisible();
  await expect(chips).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("professional analytics is role-gated and responsive", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/professional-analytics");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Professional analytics requires");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Pulse discovery feed groups updates and opens an accessible viewer", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/pulse");
  await expect(page.getByRole("heading", { name: "Property updates" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "For you" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("article").filter({ hasText: "Oak House" })).toHaveCount(1);
  await page.getByRole("button", { name: /^Open Oak House ·/ }).click();
  const viewer = page.getByRole("dialog", { name: "Oak House Pulse viewer" });
  await expect(viewer).toContainText("Property walkthrough");
  await expect(viewer).toContainText("A refreshed kitchen");
  await viewer.getByRole("button", { name: "Close Pulse viewer" }).click();
  await expect(viewer).toBeHidden();
  await page.getByRole("tab", { name: "Price" }).click();
  await expect(page.getByText("The Mill", { exact: true }).first()).toBeVisible();
  await page.getByText("Preview controls",{exact:true}).click();
  await page.getByLabel("Test invalidation").selectOption("expired");
  await expect(page.getByRole("article").filter({ hasText: "Oak House" })).toHaveCount(0);
  await page.getByLabel("Test invalidation").selectOption("active");
  await page.getByRole("tab", { name: "For you" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Oak House" })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("property Pulse updates open without replacing durable passport information", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses/demo-oak");
  const pulse = page.locator("#pp-pulse");
  await pulse.getByText("Active Pulse updates", { exact: true }).click();
  await expect(pulse).toContainText("2 example updates");
  await expect(pulse).toContainText("Temporary example content");
  await pulse.getByRole("button", { name: "Open General update" }).click();
  const viewer = page.getByRole("dialog", { name: "Property Pulse update" });
  await expect(viewer).toContainText("The kitchen has been refreshed");
  await expect(viewer).toContainText("Synthetic Pulse");
  await expect(viewer).toContainText("Verified example agent");
  await viewer.getByRole("button", { name: "Next", exact:true }).click();
  await expect(viewer).toContainText("Viewing opportunity");
  await page.keyboard.press("ArrowLeft");
  await expect(viewer).toContainText("The kitchen has been refreshed");
  await viewer.getByRole("button", { name: "Close update" }).click();
  await expect(pulse.getByRole("button",{name:"Open General update"})).toBeFocused();
  await expect(pulse.getByText("Viewed",{exact:true})).toHaveCount(2);
  await expect(viewer).toBeHidden();
  await page.getByRole("button", { name: "Watch this property" }).click();
  await expect(page.getByText("Watching this property", { exact: true })).toBeVisible();
  await page.getByLabel("Notification frequency").selectOption("weekly");
  await page.getByRole("button", { name: "Mute", exact: true }).click();
  await expect(page.getByText("Watching is muted. Preferences are retained.")).toBeVisible();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.getByRole("button", { name: "Unwatch", exact: true }).click();
  await expect(page.getByRole("button", { name: "Watch this property" })).toBeVisible();
  await pulse.getByText("Active Pulse updates", { exact: true }).click();
  await page.reload();
  await expect(pulse).toContainText("2 example updates");
  await expect(viewer).toHaveCount(0);
  await page.goto("/houses/demo-maple");
  await expect(page.getByText("Oak House", { exact: false })).toHaveCount(0);
  await expect(page.locator("#pp-pulse")).toContainText("No active updates");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("passport switches gallery photos and separates the full rental term from the deposit", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/houses/demo-mill");
  const gallery = page.getByRole("region", { name: "Property gallery" });
  await gallery.getByRole("button", { name: /^Show photo 2/ }).click();
  await expect(gallery.getByAltText("Illustrative kitchen")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Reported listing details" })).toHaveAttribute("max", "6");
  await page.setViewportSize({ width: 320, height: 740 });
  const period = page.getByRole("group", { name: "Cost period" });
  await period.getByRole("button", { name: "Full term" }).click();
  const breakdown = page.getByRole("group", { name: "Contract cost breakdown" });
  await expect(breakdown).toContainText("Over 44 weeks");
  await expect(breakdown).toContainText("£6,424");
  await expect(breakdown).toContainText("£5,632");
  await expect(breakdown).toContainText("£792");
  await expect(page.locator(".pp-deposit")).toContainText("Deposit");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await period.getByRole("button", { name: "Weekly" }).click();
  await expect(page.getByRole("group", { name: "Weekly cost breakdown" })).toContainText("£146");
});

test("mobile passport distinguishes example travel from neighbourhood evidence", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses/demo-mill");
  await page.getByText("Transport", { exact: true }).click();
  await expect(page.getByText("Example · 24 min bus")).toBeVisible();
  await expect(page.getByText(/Unverified estimate/)).toBeVisible();
  await page.getByText("Community & neighbourhood", { exact: true }).click();
  await expect(page.locator(".pp-local")).toContainText("Salford Quays");
  await expect(page.locator(".pp-local")).toContainText("Neighbourhood details unavailable");
  await expect(page.locator(".pp-grade-strip span")).toHaveCount(7);
  await expect(page.locator('.pp-grade-strip [data-active="true"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("passport controls stay reachable above anchored sections on mobile and desktop", async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    await page.goto("/houses/demo-oak");
    const bar = page.locator(".pp-toolbar");
    for (const [name, id] of [["Offers", "pp-offers"], ["Living costs", "pp-costs"], ["Details & evidence", "pp-details"]]) {
      await bar.getByRole("link", { name }).click();
      await expect(page.locator("#" + id)).toBeInViewport();
      const box = (await bar.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeLessThan(20);
      expect((await page.locator("#" + id).boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
    }
    await bar.getByRole("button", { name: "Save home" }).click();
    await expect(bar.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
    await bar.getByRole("button", { name: "Add to compare" }).click();
    await expect(bar.getByRole("button", { name: "Added to compare" })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("recent homes scroll on mobile and share the comparison tray independently of history", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses?sample=1");
  for (const name of ["Oak House", "The Mill"]) {
    await page.locator(".feed-grid").getByRole("link", { name, exact: true }).click();
    await page.getByRole("link", { name: "Back to Homes" }).click();
  }
  const recent = page.getByRole("navigation", { name: "Recently viewed homes" });
  await expect(recent.getByRole("link").first()).toHaveAccessibleName("Revisit The Mill");
  await recent.getByRole("button", { name: "Add The Mill to compare" }).click();
  await recent.getByRole("button", { name: "Next homes" }).click();
  await expect.poll(() => recent.locator("ul").evaluate(row => row.scrollLeft)).toBeGreaterThan(0);
  await recent.getByRole("button", { name: "Add Oak House to compare" }).click();
  const tray = page.locator(".feed-selection");
  await expect(tray.getByRole("link", { name: "Compare (2)" })).toBeVisible();
  await recent.getByRole("button", { name: "Clear history" }).click();
  await expect(recent).toHaveCount(0);
  await expect(tray.getByRole("link", { name: "Compare (2)" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Explore areas keeps mobile rent filters and distinguishes examples", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses?sample=1");
  const areas = page.getByRole("navigation", { name: "Explore areas" });
  await areas.getByRole("button", { name: /^All .* areas/ }).click();
  await expect(areas.locator("li").nth(6)).toBeVisible();
  await areas.getByRole("button", { name: "Show fewer" }).click();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const main = page.getByRole("main");
  await main.getByLabel("Max rent (£/wk)").fill("130");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(areas.getByText(/Fallowfield/)).toHaveCount(0);
  await areas.getByRole("button", { name: /Salford Quays 1 example/ }).click();
  const results = main.locator(".feed-grid");
  await expect(results).toContainText("The Mill");
  await page.getByRole("button", { name: "Remove area Salford Quays" }).click();
  await expect(main.getByLabel("Max rent (£/wk)")).toHaveValue("130");
  await expect(results).not.toContainText("Oak House");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Kriby suggestions build a mobile search without typing", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses?sample=1");
  await page.getByText("Search with Kriby").click();
  const form = page.locator(".guided-search");
  const prompt = form.locator("textarea");
  await prompt.fill("quiet garden");
  await form.getByRole("button", { name: /Find homes/ }).click();
  await expect(form.getByRole("status")).toContainText("Try");
  await prompt.clear();
  await form.getByRole("button", { name: /In Fallowfield/ }).click();
  const beds = form.getByRole("button", { name: /beds/ });
  await beds.click();
  await beds.click();
  await form.getByRole("button", { name: /Up to/ }).click();
  await expect(prompt).toHaveValue("In Fallowfield, Up to £150/week");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await form.getByRole("button", { name: /Find homes/ }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("Fallowfield");
  await expect(page.locator(".feed-grid")).toContainText("Oak House");
  await expect(page.locator(".feed-grid")).not.toContainText("The Mill");
});

test("mobile affordability sliders update savings and clear private inputs", async ({ page }) => {
  test.skip(process.env.KW_FINANCE_SMOKE !== "1", "Requires the True Cost fixture");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/houses?sample=1");
  const planner = page.getByRole("main").locator(".finance-planner");
  const toggle = planner.locator(":scope > summary");
  await toggle.click();
  await planner.getByLabel("Housing price basis").selectOption("person");
  await planner.getByLabel("Other monthly").fill("0");
  await planner.getByLabel("Monthly take-home").fill("1200");
  await planner.getByLabel("Monthly commitments").fill("400");
  await planner.getByLabel("Monthly savings").fill("300");
  await expect(planner).toContainText("£184.67 of £300.00");
  const projection = planner.getByRole("region", { name: "Savings projection" });
  for (const [months, amount] of [[3, "£554.01"], [6, "£1,108.02"], [12, "£2,216.04"]] as const) {
    await projection.getByRole("button", { name: months + " months" }).click();
    await expect(projection).toContainText(amount);
    expect(await projection.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  }
  const slider = planner.getByRole("slider", { name: "Adjust savings goal" });
  await slider.press("Home");
  await expect(planner.getByLabel("Monthly savings")).toHaveValue("0");
  await slider.press("ArrowRight");
  await expect(planner).toContainText("Savings goal fits");
  expect(await planner.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await toggle.click();
  await expect(planner.locator("input")).toHaveCount(0);
});

test("mobile spending categories isolate living costs from the housing limit", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget#spending");
  const chart = page.locator("#spending");
  await page.getByRole("slider", { name: "Your housing limit" }).press("Home");
  await chart.getByLabel("Home for spending breakdown").selectOption("0");
  await expect(chart.locator(".spend-limit")).toContainText("£62 over");
  const food = chart.getByRole("button", { name: /Food/ });
  await food.click();
  await expect(food).toHaveAttribute("aria-pressed", "true");
  await expect(chart.locator(".spend-ring")).toContainText("£35");
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await expect(chart.locator(".spend-ring")).toContainText("£151.67");
  await expect(chart.locator(".spend-limit")).toContainText("£268.66 over");
  await chart.getByRole("button", { name: /Show total/ }).click();
  await expect(chart.locator(".spend-ring")).toContainText("£897");
  expect(await chart.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
});

test("mobile savings gauge follows exact inputs, sliders and the selected home", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget#spending");
  const panel = page.locator(".income-plan");
  await panel.locator("summary").click();
  await expect(panel.getByRole("slider")).toHaveCount(0);
  await panel.getByLabel("Take-home pay (£)").fill("216");
  await panel.getByLabel("Savings goal (£)").fill("10");
  await expect(panel.locator(".goal-gauge")).toHaveText("50%");
  await panel.getByRole("button", { name: /Victoria Court/ }).click();
  await expect(panel.locator(".goal-gauge")).toHaveText("100%");
  await panel.getByRole("slider", { name: "Adjust take-home pay per week" }).press("Home");
  await expect(panel.locator(".goal-gauge")).toHaveText("0%");
  await panel.getByRole("slider", { name: "Adjust savings goal per week" }).press("ArrowRight");
  await expect(panel.getByLabel("Savings goal (£)")).toHaveValue("10.01");
  await panel.getByLabel("Savings goal (£)").fill("invalid");
  await expect(panel.locator(".goal-gauge")).toHaveCount(0);
  await expect(panel.getByRole("alert")).toBeVisible();
  await panel.getByRole("button", { name: "Clear income and savings" }).click();
  await expect(panel.getByRole("slider")).toHaveCount(0);
});

test("mobile budget banner follows the weekly stepper and links to results", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget");
  const jump = page.locator(".budget-jump");
  const slider = page.getByRole("slider", { name: "Your housing limit" });
  const plus = page.getByRole("button", { name: "Increase weekly limit by £1" });
  const minus = page.getByRole("button", { name: "Decrease weekly limit by £1" });
  await slider.press("Home");
  await expect(minus).toBeDisabled();
  await expect(jump).toContainText("0 of 3 fit");
  await slider.press("End");
  await expect(plus).toBeDisabled();
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await minus.click();
  await expect(slider).toHaveValue("499");
  await expect(page.locator(".budget-amount")).toContainText("£2,162.33");
  await plus.click();
  await expect(jump).toContainText("3 of 3 fit");
  const save = await page.getByRole("button", { name: "Keep budget" }).boundingBox();
  const launcher = await page.locator(".kriby-launch").boundingBox();
  expect(save!.x + save!.width).toBeLessThanOrEqual(launcher!.x);
  await jump.click();
  await expect(page.locator("#budget-results")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile budget cards expand weekly and monthly costs and follow limit changes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget#budget-results");
  const card = page.locator(".budget-fit li").filter({ hasText: "The Mill" });
  const summary = card.locator("summary");
  await summary.press("Enter");
  const table = card.getByRole("table", { name: "The Mill cost breakdown" });
  await expect(table.getByRole("row", { name: /Total/ })).toContainText("£146£632.67");
  await expect(table.getByRole("row", { name: /Bills/ })).toContainText("£18£78");
  await page.getByRole("slider", { name: "Your housing limit" }).press("End");
  await expect(table.getByRole("row", { name: /Your limit/ })).toContainText("£500£2,166.67");
  await page.getByRole("button", { name: "Lowest cost first" }).click();
  await expect(table).toBeVisible();
  expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await summary.click();
  await expect(table).toBeHidden();
});

test("mobile budget shortcuts reveal tools and keep private entries while switching", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/budget");
  const nav = page.getByRole("navigation", { name: "Budget tools" });
  const jump = (name: string) => nav.getByRole("link", { name, exact: true }).click();
  await jump("Split");
  const rent = page.locator("#split").getByLabel("Weekly rent (£)", { exact: true });
  await rent.fill("167.42");
  await jump("Savings");
  const income = page.getByLabel("Take-home pay (£)");
  await income.fill("321");
  await jump("Spending");
  await expect(nav).toBeInViewport();
  await jump("Split");
  await expect(rent).toHaveValue("167.42");
  await jump("Savings");
  await expect(income).toHaveValue("321");
  await expect.poll(async () => (await page.locator("#savings summary").boundingBox())!.y).toBeGreaterThan(65);
  await jump("Limit");
  await expect(page.getByRole("slider", { name: "Your housing limit" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("budget deep links open the requested planner on arrival", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  for (const id of ["split", "savings"]) {
    await page.goto("/budget#" + id);
    await expect(page.locator("#" + id + "[open] > summary")).toBeInViewport();
    await expect(page.getByRole("navigation", { name: "Budget tools" })).toBeInViewport();
    await page.goto("about:blank");
  }
});

test("mobile group dashboard follows the selected vote and keeps navigation accessible", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/groups");
  const nav = page.getByRole("navigation", { name: "Group sections" });
  await page.getByRole("link", { name: /See leading home The Mill/ }).click();
  await expect(page.locator("#group-home-1")).toBeInViewport();
  await page.getByRole("button", { name: "Vote for Oak House as Sam" }).click();
  await nav.getByRole("link", { name: "Shortlist" }).click();
  await page.getByRole("link", { name: /Sam’s pick Oak House/ }).click();
  await expect(page.locator("#group-home-0")).toBeInViewport();
  await nav.getByRole("link", { name: "Activity" }).click();
  await expect(page.locator("#activity")).toContainText("Sam voted for Oak House");
  await expect(nav).toBeInViewport();
  await nav.getByRole("link", { name: "Members" }).click();
  await expect(page.locator("#members")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile group activity filters example events and links to the right homes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/groups#activity");
  const feed = page.locator("#activity");
  for (const [label, text, href] of [
    ["Comments", "Walking distance to the library!", "#group-home-0"],
    ["Homes", "Jonas added Victoria Court", "#group-home-2"],
    ["Invites", "Sam was invited to the group", "#members"],
  ]) {
    await feed.getByRole("button", { name: new RegExp("^" + label + " [0-9]+$") }).click();
    await expect(feed.getByRole("listitem")).toHaveCount(1);
    await expect(feed.getByRole("link")).toContainText(text);
    await expect(feed.getByRole("link")).toHaveAttribute("href", href);
  }
  await page.getByRole("button", { name: "Vote for Oak House as Sam" }).click();
  await expect(feed.locator(".session-vote")).toHaveCount(0);
  await feed.getByRole("button", { name: /^All \d+$/ }).click();
  await expect(feed.getByRole("listitem")).toHaveCount(5);
  await feed.getByRole("link", { name: /Sam voted for Oak House/ }).click();
  await expect(page.locator("#group-home-0")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("mobile chat can return to the latest message without losing a draft", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/groups#chat");
  const chat = page.getByRole("region", { name: "Housemate chat" });
  const log = chat.getByRole("log");
  const input = chat.getByLabel("Housemate message", { exact: true });
  await expect(log.getByText("Oak House has a garden")).toBeInViewport();
  for (let i = 1; i <= 8; i++) {
    await input.fill("Viewing question " + i);
    await input.press("Enter");
  }
  await input.fill("Unsent");
  await log.evaluate(node => { node.scrollTop = 0; });
  await chat.getByRole("button", { name: "Latest ↓" }).click();
  await expect(log.getByText("Viewing question 8")).toBeInViewport();
  await expect(input).toHaveValue("Unsent");
  await expect(input).toBeInViewport();
});

test("mobile invitation shares only the public example and keeps private invitations separate", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: async (data: ShareData) => {
      document.body.dataset.shared = JSON.stringify(data);
      throw new Error("Unavailable");
    } });
  });
  await page.goto("/groups?source=example#members");
  await page.getByRole("button", { name: "Invite a friend" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite a friend" });
  await dialog.getByRole("button", { name: "Share example…" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", JSON.stringify({
    title: "Kribwise · Flat 4B example", url: new URL("/groups", page.url()).href,
  }));
  await expect(dialog.getByRole("status")).toContainText("Sharing unavailable");
  await expect(dialog.getByRole("link", { name: /Private groups/ })).toHaveAttribute("href", "/groups?private=1");
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
});

test("mobile sample compares rent periods and keeps votes temporary", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/c/demo");
  const summary = page.getByRole("region", { name: "Rent comparison" });
  await expect(summary.locator(".sample-amount strong")).toHaveText(["£175", "£155"]);
  await summary.getByRole("button", { name: "Contract rent" }).click();
  await expect(summary.locator(".sample-amount strong")).toHaveText(["£7,700", "£7,440"]);
  await expect(summary).toContainText("Different contract lengths");
  const vote = page.locator("#vote");
  await vote.getByRole("radio", { name: /Juniper House/ }).check();
  await vote.getByRole("radio", { name: "Price" }).check();
  expect(await vote.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await vote.getByRole("button", { name: "Record my choice" }).click();
  await expect(vote.getByRole("status")).toContainText("You chose Juniper House");
  await page.reload();
  await expect(vote.getByRole("radio", { name: "Price" })).not.toBeChecked();
  await page.goto("/c/city-or-campus");
  await summary.getByRole("button", { name: "Contract rent" }).click();
  await expect(summary.locator(".sample-amount strong")).toHaveText(["Unknown", "Unknown"]);
  await expect(summary.locator(".sample-amount i")).toHaveCount(0);
});

test("comparison gallery swipes, selects thumbnails and restores focus on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/c/demo");
  const home = page.getByRole("article", { name: "Juniper House" });
  const open = home.locator(".gallery-open");
  function gesture(el: Element, { dx, dy }: { dx: number; dy: number }) {
    const point = (x: number, y: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [point(100, 100)] }));
    el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [point(100 + dx, 100 + dy)] }));
  }
  await open.evaluate(gesture, { dx: -50, dy: 90 });
  await expect(home.locator("figcaption")).toHaveText("1 / 2");
  await open.evaluate(gesture, { dx: -75, dy: 5 });
  await expect(home.locator("figcaption")).toHaveText("2 / 2");
  await open.click();
  const viewer = page.getByRole("dialog", { name: "Photo gallery" });
  await expect(viewer).toBeVisible();
  expect(await viewer.evaluate(el => el.clientHeight === innerHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
  await viewer.locator(":scope > img").evaluate(gesture, { dx: 90, dy: 0 });
  await expect(viewer.getByRole("button", { name: /^Show photo 1/ })).toHaveAttribute("aria-pressed", "true");
  await viewer.getByRole("button", { name: /^Show photo 2/ }).click();
  await expect(viewer.getByText(/2 of 2/)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByText(/1 of 2/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
});

test("sample share sheet previews only the public link and handles blocked copying", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: async (data: ShareData) => {
      document.body.dataset.shared = JSON.stringify(data);
      throw new DOMException("Cancelled", "AbortError");
    } });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => {
      document.body.dataset.copied = text;
      throw new Error("Blocked");
    } } });
  });
  await page.goto("/c/demo?source=private#vote");
  const vote = page.locator("#vote");
  await vote.getByRole("radio", { name: /Juniper House/ }).check();
  await vote.getByRole("radio", { name: "Price" }).check();
  await vote.getByRole("textbox").fill("Private comment");
  await vote.getByRole("button", { name: "Record my choice" }).click();
  const open = page.getByRole("button", { name: "Share", exact: true });
  await open.click();
  const sheet = page.getByRole("dialog", { name: "Share example" });
  const url = new URL("/c/demo", page.url()).href;
  await expect(sheet.getByLabel("Public example link")).toHaveValue(url);
  await expect(sheet).toContainText("Alder Court");
  await expect(sheet).not.toContainText("Private comment");
  await sheet.getByRole("button", { name: /Share via device/ }).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", JSON.stringify({
    title: "Which home would you choose? | Kribwise", url,
  }));
  await expect(sheet.getByRole("status")).toBeEmpty();
  await sheet.getByRole("button", { name: "Copy link" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", url);
  await expect(sheet.getByRole("status")).toContainText("Copy unavailable");
  expect(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
});

test("related examples scroll within the mobile page and open by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/c/demo");
  const region = page.getByRole("region", { name: "More sample comparisons" });
  const cards = region.getByRole("link");
  await expect(cards).toHaveCount(3);
  await expect(region.locator("img")).toHaveCount(6);
  const track = region.locator(":scope > div");
  expect(await track.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await cards.first().focus();
  await page.keyboard.press("Tab");
  await expect(cards.nth(1)).toBeFocused();
  await expect(cards.nth(1)).toBeInViewport({ ratio: 0.9 });
  const target = await cards.nth(1).getAttribute("href");
  expect(target).not.toBe("/c/demo");
  const summary = await cards.nth(1).locator("small").innerText();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new URL(target!, page.url()).href);
  await expect(page.locator(".sample-summary h2")).toHaveText(summary);
  await page.setViewportSize({ width: 1280, height: 850 });
  expect(await track.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

for (const theme of ["light", "dark"] as const) {
  test(`Community keeps Kriby clear of navigation after scrolling in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const launch = page.getByRole("button", { name: "Ask Kriby" });
    const nav = page.getByRole("navigation", { name: "Quick navigation" });
    for (const route of ["/community?sample=1", "/community/discover", "/community/m14", "/community/following"]) {
      await page.goto(route);
      await expect(page.getByRole("main")).toBeVisible();
      for (const width of [320, 390, 768, 1024, 1440]) {
        await test.step(`${route} at ${width}px`, async () => {
          await page.setViewportSize({ width, height: 720 });
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await expect(launch).toBeInViewport({ ratio: 1 });
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          if (width <= 390) await expect(nav).toBeVisible();
          if (await nav.isVisible()) {
            const button = await launch.boundingBox();
            expect(button!.y + button!.height).toBeLessThan((await nav.boundingBox())!.y);
          }
        });
      }
    }
  });
}

for (const [width, colorScheme] of [[320, "dark"], [1280, "light"]] as const) {
  test(`onboarding guest reviews a budget and keeps privacy defaults at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
    const findings: string[] = [];
    async function checkStep(name: string) {
      await expect(page.locator('[aria-current="step"]')).toHaveText(name);
      await expect(page.locator(".setup h1")).toBeFocused();
      const { violations } = await new AxeBuilder({ page }).include(".setup").analyze();
      findings.push(...violations.map(v => name + " " + v.id + " " + v.nodes.map(n => n.target).join(", ")));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.goto("/onboarding");
    const discover = page.getByRole("link", { name: /^Discover Find homes/ });
    await discover.focus();
    await page.keyboard.press("Enter");
    await checkStep("Areas");
    await page.getByText("Manchester & Salford suggestions").click();
    await button("Hulme").click();
    await button("Continue").click();
    await checkStep("Budget");
    const amount = page.getByRole("spinbutton");
    await amount.fill("79");
    await expect(button("Continue")).toBeDisabled();
    await amount.fill("150");
    await expect(page.locator(".setup-conversion")).toContainText("£650");
    await button("Continue").click();
    await checkStep("Group");
    await button("Skip for now").click();
    await checkStep("Privacy");
    await button(/Edit areas/).click();
    await button("Remove Hulme").click();
    await button("Cancel").click();
    await expect(button(/Edit areas/)).toContainText("Hulme");
    await button(/Edit budget/).click();
    await amount.fill("160");
    await button("Return to review").click();
    await checkStep("Privacy");
    await expect(button(/Edit budget/)).toContainText("£160 per week");
    await expect(button(/Stay anonymous/)).toHaveAttribute("aria-pressed", "true");
    await expect(button("Only me")).toHaveAttribute("aria-pressed", "true");
    const preview = page.locator(".setup-preview");
    await page.getByLabel("Display name (optional)").fill("Maya");
    await expect(preview).not.toContainText("Maya");
    await button("Show my name").click();
    await expect(preview).toContainText("Maya");
    await button("Stay anonymous").click();
    await button("Sample group").click();
    await expect(preview.locator("dl div").filter({ hasText: "Budget in sample group" }).locator("dd")).toHaveText("Visible");
    await expect(preview.locator("dl div").filter({ hasText: "Budget in Community" }).locator("dd")).toHaveText("Hidden");
    await expect(preview).not.toContainText("160");
    await button("Only me").click();
    await button("Save and explore Homes").click();
    await expect(page).toHaveURL(/\/houses$/);
    await page.goto("/onboarding?step=4");
    await expect(button(/Edit budget/)).toContainText("£160 per week");
    await expect(button(/Edit areas/)).toContainText("Hulme");
    expect(findings).toEqual([]);
  });
}

for (const [width, colorScheme] of [[320, "dark"], [1280, "light"]] as const) {
  test(`profile privacy previews cancel cleanly and save guest choices at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/profile");
    const plan = page.getByRole("region", { name: "Active housing profile" });
    await plan.getByRole("link", { name: "Recommendations on" }).click();
    await expect(page.locator("#preference-dashboard-title")).toBeInViewport();
    await page.getByRole("button", { name: "Pause recommendations" }).click();
    await expect(plan).toContainText("Recommendations paused");
    const edit = page.getByRole("button", { name: "Edit privacy" });
    const dialog = page.getByRole("dialog", { name: "Edit privacy" });
    const sharing = dialog.getByRole("checkbox", { name: /Show budget/ });
    await edit.click();
    await expect(sharing).not.toBeChecked();
    await sharing.check();
    await expect(dialog).toContainText("Budget sharing is on for this preview.");
    await page.keyboard.press("Escape");
    await expect(edit).toBeFocused();
    await expect(page.locator('[data-section="privacy"]')).toContainText("Budget hidden");
    await edit.click();
    await expect(sharing).not.toBeChecked();
    await sharing.check();
    const { violations } = await new AxeBuilder({ page }).include(".profile-body dialog").analyze();
    expect(violations.map(v => v.id)).toEqual([]);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator('[data-section="privacy"]')).toContainText("Budget visible");
    await expect(edit).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const [width, colorScheme] of [[320, "dark"], [1280, "light"]] as const) {
  test(`rent calculator compares paid weeks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme });
    await page.goto("/tools/rent");
    const tool = page.locator(".rent-tool");
    await expect(tool.getByText("The alternative costs £1,200.00 more.")).toBeVisible();
    await tool.getByRole("button", { name: "Swap lengths" }).press("Enter");
    await expect(tool.getByText("The alternative costs £1,200.00 less.")).toBeVisible();
    await tool.getByLabel("Alternative weeks").fill("105");
    await expect(tool.getByRole("alert")).toBeVisible();
    await expect(tool.getByRole("figure")).toHaveCount(0);
    await tool.getByRole("button", { name: "Reset example" }).click();
    await expect(tool.getByText(/£126.92 weekly/)).toBeVisible();
    await tool.getByText("How the numbers work").click();
    const { violations } = await new AxeBuilder({ page }).include(".rent-tool").analyze();
    expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const [width, colorScheme] of [[320, "dark"], [1280, "light"]] as const) {
  test(`policy navigation preserves section links at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/privacy");
    for (const [id, title] of [["rights", "Your rights and choices"], ["changes", "Changes and leaving"]]) {
      const contents = page.getByRole("navigation", { name: "On this page" });
      if (width === 320) await contents.locator("summary").press("Enter");
      await contents.getByRole("link", { name: title }).press("Enter");
      const heading = page.locator("#" + id);
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const { violations } = await new AxeBuilder({ page }).include(".cw-legal").analyze();
      expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
      if (width === 320) {
        await heading.locator("..").getByRole("link", { name: /Back to contents/ }).click();
        await expect(contents).toBeFocused();
      }
      if (id === "rights") {
        await contents.getByRole("link", { name: /Terms of service/ }).click();
        await expect(page.getByRole("heading", { level: 1, name: "Terms of service" })).toBeVisible();
      }
    }
  });

  test(`walkthrough navigation supports keyboard review at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/how-it-works");
    await page.getByRole("link", { name: /Four steps/ }).click();
    await expect(page.locator("#steps-title")).toBeFocused();
    const controls = page.locator(".walk-controls");
    await controls.getByText(/Next step/).press("Enter");
    await expect(page.getByRole("heading", { name: "Check the details" })).toBeVisible();
    await controls.getByText(/Previous/).click();
    await expect(page.getByRole("heading", { name: "Add your homes" })).toBeVisible();
    await page.getByRole("button", { name: /4.*Choose/ }).click();
    await controls.getByText("Start over").click();
    await expect(controls.getByText(/Previous/)).toBeDisabled();
    const { violations } = await new AxeBuilder({ page }).include(".walkthrough").analyze();
    expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("route recovery keeps missing pages private and navigable", async ({ page }) => {
  for (const [width, colorScheme] of [[320, "dark"], [1280, "light"]] as const) {
    await page.setViewportSize({ width, height: 740 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const response = await page.goto("/houses/unknown-private-id");
    expect(response?.status()).toBe(404);
    const state = page.locator(".route-state");
    await expect(state.getByRole("heading", { name: "Page unavailable" })).toBeVisible();
    await expect(state).not.toContainText("unknown-private-id");
    await expect(state.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    const { violations } = await new AxeBuilder({ page }).include(".route-state").analyze();
    expect(violations.map(v => v.id)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("catalogue recovery retries the current route without substituting examples", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  for (const path of ["/houses?q=Example", "/compare?homes=missing", "/saved"]) {
    await page.goto(path);
    const retry = page.getByRole("button", { name: "Retry listings" });
    const refresh = page.waitForRequest(request => request.headers().rsc === "1" &&
      new URL(request.url()).pathname === path.split("?")[0]);
    await retry.click();
    await refresh;
    await expect(retry).toBeEnabled();
    expect(new URL(page.url()).search).toBe(new URL(path, page.url()).search);
    await expect(page.locator(".sample-photos")).toHaveCount(0);
  }
  await page.goto("/houses?sample=1&q=zzznomatch");
  await expect(page.getByRole("button", { name: "Retry listings" })).toHaveCount(0);
  await page.getByRole("button", { name: "Show all houses" }).click();
  await expect(page.locator(".sample-photos").first()).toBeVisible();
});

const layoutRoutes = [
  "/pulse", "/budget?homes=oak,mill,maple,harbour&sample=1",
  "/", "/houses?sample=1", "/houses/demo-maple", "/compare", "/c/demo", "/create",
  "/my-comparisons", "/budget", "/saved", "/groups", "/community?sample=1",
  "/community/discover", "/my-home", "/notifications", "/notifications/unsubscribe",
  "/profile", "/pricing", "/pricing/return", "/how-it-works", "/tools/rent", "/privacy",
  "/terms", "/developers", "/login", "/signup", "/onboarding", "/auth/return?error=cancelled",
  "/onboarding?step=4", "/community/following", "/community/m14", "/examples", "/register",
  "/compare?homes=oak,mill&sample=1", "/houses", "/auth/return?mode=recovery&error=invalid",
];

for (const colorScheme of ["light", "dark"] as const) {
  test(`cross-page layout in ${colorScheme} mode`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const route of layoutRoutes) {
      await test.step(route, async () => {
        const response = await page.goto(route, { waitUntil: "domcontentloaded" });
        if (route !== "/my-home") expect(response?.ok(), route).toBeTruthy();
        if (route === "/pulse") await expect(page.locator(".pulse-feed-grid article").first()).toBeVisible();
        if (route.startsWith("/auth/return")) {
          await expect(page.locator(".signup-panel [role=alert]")).toBeVisible();
          await expect(page.locator(".signup-recovery")).toHaveAttribute("href", /^\/(login|signup)/);
        }
        if (route === "/notifications/unsubscribe") {
          await page.getByRole("button", { name: "Turn off email notifications" }).click();
          await expect(page.locator(".notification-page [role=status]")).toContainText("invalid or unavailable");
        }
        await expect(page.locator(".kriby-launch")).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => true));
        for (const width of [320, 390, 760, 761, 1024, 1440]) {
          await page.setViewportSize({ width, height: 800 });
          const issues = await page.evaluate(async () => {
            window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
            await new Promise(requestAnimationFrame);
            const failures: string[] = [];
            const root = document.documentElement;
            if (root.scrollWidth > innerWidth) failures.push("page width " + root.scrollWidth);
            const launch = document.querySelector(".kriby-launch")!.getBoundingClientRect();
            if (launch.bottom > innerHeight || launch.top < 0 || launch.right > innerWidth || launch.left < 0)
              failures.push("Kriby outside viewport");
            const nav = document.querySelector(".mobile-nav")?.getBoundingClientRect();
            if (nav && innerWidth <= 760) {
              const links = [...document.querySelectorAll(".mobile-nav > a")];
              if (links.some(link => Math.abs(link.getBoundingClientRect().width - innerWidth / links.length) > 1))
                failures.push("uneven navigation columns");
              if (nav.left !== 0 || nav.width !== innerWidth || nav.bottom !== innerHeight)
                failures.push("navigation placement");
              if (nav.top <= launch.bottom) failures.push("Kriby overlaps navigation");
            }
            if (nav?.width && innerWidth > 760) failures.push("unexpected mobile navigation");
            return failures;
          });
          expect.soft(issues, route + " at " + width).toEqual([]);
        }
      });
    }
  });
}

for (const [width, colorScheme] of [[375, "dark"], [1280, "light"]] as const) {
  test(`page accessibility at ${width}px`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const findings: string[] = [];
    for (const route of layoutRoutes) {
      await page.goto(route);
      await expect(page.getByRole("main")).toHaveCount(1);
      if (route === "/pulse") await expect(page.locator(".pulse-feed-grid article").first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const { violations } = await new AxeBuilder({ page }).analyze();
      for (const issue of violations) {
        findings.push(route + " " + issue.id + " " + issue.nodes.map(node => node.target).join(", "));
      }
    }
    expect(findings).toEqual([]);
  });

  test(`keyboard entry and Kriby focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/saved");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    const launch = page.getByRole("button", { name: "Ask Kriby" });
    await launch.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Kriby comparison assistant" });
    await expect(dialog.getByRole("button", { name: "Close Kriby" })).toBeFocused();
    const { violations } = await new AxeBuilder({ page }).include("#kriby").analyze();
    expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(launch).toBeFocused();
  });
}

for (const path of ["/", "/compare", "/houses?sample=1"]) {
  test(`mobile script measurement on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Ask Kriby" })).toBeVisible();
    const bytes = await page.evaluate(() => {
      const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
      return (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter(entry => entry.startTime <= navigation.loadEventEnd &&
          /^\/_next\/static\/.*\.js$/.test(new URL(entry.name).pathname))
        .reduce((sum, entry) => sum + entry.decodedBodySize, 0);
    });
    expect(bytes).toBeGreaterThan(0);
    console.log(path, bytes, "decoded JS bytes through load");
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`signup keeps role, invitation and password controls in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/signup?invite=sample");
    const panel = page.locator(".signup-panel");
    await expect(panel.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login?invite=sample");
    for (const provider of ["Apple", "Facebook"]) {
      await expect(panel.getByRole("button", { name: new RegExp(provider + ".*Coming soon") })).toBeDisabled();
    }
    const role = panel.getByRole("combobox", { name: "Sign up as" });
    await role.selectOption("agent");
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      await expect(role).toHaveValue("agent");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(panel.getByRole("link", { name: "Privacy Policy" })).toBeVisible();
    }
    await panel.getByRole("button", { name: "Show confirmation" }).click();
    await expect(panel.getByLabel("Confirm password", { exact: true })).toHaveAttribute("type", "text");
    await expect(panel.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
    await expect(panel.getByRole("button", { name: "Create account" })).toBeDisabled();
    expect((await new AxeBuilder({ page }).include(".signup-panel").analyze()).violations).toEqual([]);
  });
}

test("onboarding offers shortcuts, a gated Living fallback and a skip without setup", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/onboarding?step=1");
  await page.locator(".setup").getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  const welcome = page.locator(".welcome-inner");
  await expect(page.locator("body > .cw-header")).toBeHidden();
  await expect(welcome.getByRole("link", { name: /^Community/ })).toHaveAttribute("href", "/onboarding?goal=community");
  await expect(welcome.getByRole("link", { name: /^Budget/ })).toHaveAttribute("href", "/budget");
  await expect(welcome.getByRole("link", { name: /^Living/ })).toHaveCount(0);
  await expect(welcome.getByRole("link", { name: "Compare homes" })).toHaveAttribute("href", "/onboarding?goal=compare");
  await expect(welcome.getByRole("link", { name: "Groups" })).toHaveAttribute("href", "/onboarding?goal=groups");
  const profiles = () => page.evaluate(() => sessionStorage.getItem("cribwise-housing-profiles-v1"));
  const before = await profiles();
  await welcome.getByRole("link", { name: "Skip to Homes" }).click();
  await expect(page).toHaveURL(/\/houses$/);
  expect(await profiles()).toEqual(before);
});

test("goal questions support keyboard navigation, back and skip without budget prompts", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/onboarding");
  const main = page.getByRole("main");
  for (const [choice, target] of [[/^Community/, "/community"], [/^Groups/, "/groups?private=1"], [/^Compare homes/, "/create"]] as const) {
    await main.getByRole("link", { name: choice }).focus();
    await page.keyboard.press("Enter");
    await expect(main.getByRole("link", { name: "Skip", exact: true })).toHaveAttribute("href", target);
    await expect(main.getByRole("spinbutton")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await main.getByRole("link", { name: /Back/ }).click();
  }
  await main.getByRole("link", { name: /^Community/ }).click();
  await main.getByRole("link", { name: /^Areas & topics/ }).click();
  await expect(page).toHaveURL(/\/community\/discover$/);
});

test("skipping an unknown budget leaves guest preferences unchanged", async ({ page }) => {
  await page.goto("/onboarding?step=4");
  const setup = page.locator(".setup");
  await expect(setup.getByRole("button", { name: "Save and explore Homes" })).toBeDisabled();
  await setup.getByRole("button", { name: /Edit budget/ }).click();
  await setup.getByRole("spinbutton").fill("225");
  await setup.getByRole("button", { name: "Cancel" }).click();
  await expect(setup.getByText("No budget set")).toBeVisible();
  await page.goto("/onboarding?step=2");
  await expect(setup.getByRole("spinbutton")).toHaveValue("");
  const profiles = () => page.evaluate(() => sessionStorage.getItem("cribwise-housing-profiles-v1"));
  const before = await profiles();
  await setup.getByRole("link", { name: /Browse without saving/ }).click();
  await expect(page).toHaveURL(/\/houses$/);
  expect(await profiles()).toEqual(before);
});

test("onboarding keeps the review open if the housing profile cannot be saved", async ({ page }) => {
  await page.goto("/onboarding?step=4");
  const setup = page.locator(".setup");
  await setup.getByRole("button", { name: /Edit budget/ }).click();
  await setup.getByRole("spinbutton").fill("175");
  await setup.getByRole("button", { name: "Return to review" }).click();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "cribwise-housing-profiles-v1") throw new Error("Storage unavailable");
      return write.call(this, key, value);
    };
  });
  const save = setup.getByRole("button", { name: "Save and explore Homes" });
  await save.click();
  await expect(setup.getByRole("alert")).toContainText("housing profile didn’t save");
  await expect(save).toBeEnabled();
  await expect(setup.getByRole("button", { name: /Edit budget/ })).toContainText("£175");
  await expect(page).toHaveURL(/onboarding\?step=4$/);
});

for (const [width, colorScheme] of [[390,"dark"],[1440,"light"]] as const) {
  test(`Pulse rail and viewer keyboard actions at ${width}`,async({page})=>{
    await page.setViewportSize({width,height:840});
    await page.emulateMedia({colorScheme,reducedMotion:"reduce"});
    for (const path of ["/","/pulse"]) {
      await page.goto(path);
      const opener=page.getByRole("button",{name:/Oak House £142.*Pulse updates/});
      if(path==="/pulse"){
        // The two updates viewed on the homepage now rank after unseen homes.
        await page.getByRole("button",{name:"View all",exact:true}).press("Enter");
        const audit=await new AxeBuilder({page}).include(".pulse-discovery").analyze();
        expect(audit.violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])])).toEqual([]);
      }
      await opener.press("Enter");
      const viewer=page.getByRole("dialog",{name:"Oak House Pulse viewer"});
      await expect(viewer).toBeVisible();
      await expect(viewer.getByRole("button",{name:"Resume playback"})).toBeVisible();
      const audit=await new AxeBuilder({page}).include(".pulse-viewer").analyze();
      expect(audit.violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])])).toEqual([]);
      await viewer.getByRole("button",{name:"Next update"}).click();
      await expect(viewer).toContainText("Viewing opportunity");
      await viewer.getByRole("button",{name:"Save",exact:true}).click();
      await expect(viewer.getByRole("button",{name:"Saved",exact:true})).toBeVisible();
      await expect(viewer.getByRole("link",{name:"View property"})).toHaveAttribute("href","/houses/demo-oak");
      expect(await viewer.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      await page.keyboard.press("Escape");
      await expect(opener).toBeFocused();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
  });
}

test("Pulse on saved home cards preserves the selection and opens the first unseen update",async({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.goto("/houses?sample=1");
  const grid=page.getByRole("main").locator(".feed-grid");
  await grid.getByRole("button",{name:"Save Oak House"}).click();
  await page.getByRole("button",{name:"Saved (1)"}).click();
  const opener=grid.locator(".card-pulse");
  await expect(opener).toContainText("2 new");
  await opener.click();
  const viewer=page.getByRole("dialog",{name:"Property Pulse update"});
  await expect(viewer).toContainText("The kitchen has been refreshed");
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await expect(opener).toContainText("1 new");
  await opener.click();
  await expect(viewer).toContainText("Viewing opportunity");
  await viewer.getByRole("button",{name:"Close update"}).click();
  await expect(opener).toContainText("Viewed");
  await expect(grid.getByRole("button",{name:"Save Oak House"})).toHaveAttribute("aria-pressed","true");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for(const width of [320,1280]){
  test(`Pulse keeps comparison totals and period at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:800});
    await page.goto("/compare?homes=oak,mill,maple&sample=1");
    const board=page.getByRole("region",{name:"Homes under consideration"});
    await expect(board.locator(".card-pulse")).toHaveCount(2);
    await expect(page.locator(".property-change-preview")).toHaveCount(0);
    await page.getByRole("group",{name:"Cost period"}).getByRole("button",{name:"Weekly"}).click();
    const prices=await board.locator(".house-price").allTextContents();
    const opener=board.getByRole("button",{name:/Pulse 2 new for Oak House/});
    await opener.click();
    const dialog=page.getByRole("dialog",{name:"Property Pulse update"});
    await expect(dialog).toBeVisible();
    const audit=await new AxeBuilder({page}).include(".pp-pulse-dialog").analyze();
    expect(audit.violations.map(v=>v.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(board.getByRole("button",{name:"Pulse 1 new for Oak House"})).toBeFocused();
    expect(await board.locator(".house-price").allTextContents()).toEqual(prices);
    await expect(board.getByRole("article")).toHaveCount(3);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}

for (const width of [360, 1280]) {
  test(`Pulse household previews and watches stay scoped at ${width}px`, async ({ page }) => {
    await page.setViewportSize({width, height: 800});
    await page.goto("/pulse");
    const open = page.getByRole("button", {name:/^Open Oak House ·/});
    await open.click();
    const viewer = page.getByRole("dialog");
    await viewer.getByRole("button", {name:"Watch · preview", exact:true}).click();
    const household = viewer.getByText("Share with household · preview");
    await household.click();
    const mates = viewer.getByRole("button", {name:"Housemates"});
    await mates.click();
    await expect(mates).toHaveAttribute("aria-pressed","true");
    await viewer.getByRole("button",{name:"Next property"}).click();
    await expect(viewer.getByRole("button",{name:"Watch · preview",exact:true})).toBeVisible();
    await household.click();
    await expect(mates).toHaveAttribute("aria-pressed","false");
    await page.keyboard.press("Escape");
    await open.click();
    await viewer.getByRole("button",{name:"Unwatch · preview"}).click();
    await household.click();
    await expect(mates).toHaveAttribute("aria-pressed","true");
    await mates.click();
    await expect(mates).toHaveAttribute("aria-pressed","false");
  });
}

test("Pulse viewer keeps controls reachable across the landscape breakpoint", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/pulse");
  await page.getByRole("button", { name: /Oak House £142.*Pulse updates/ }).click();
  const viewer = page.getByRole("dialog", { name: "Oak House Pulse viewer" });
  for (const width of [320, 390, 640, 641, 667, 720, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 640 ? 640 : 375 });
    for (const region of [viewer, viewer.locator(".pulse-viewer-copy")]) {
      expect(await region.evaluate(el => el.scrollWidth - el.clientWidth), "overflow at " + width).toBe(0);
    }
    await expect(viewer.getByRole("button", { name: "Close Pulse viewer" })).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 667, height: 375 });
  await viewer.getByRole("button", { name: "Next update" }).click();
  await expect(viewer).toContainText("Viewing opportunity");
  await viewer.getByRole("button", { name: "Close Pulse viewer" }).click();
  await expect(viewer).toBeHidden();
});

for (const width of [360, 1280]) {
  test(`Pulse View all expands and collapses example homes at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800});
    await page.goto("/");
    const rail = page.getByRole("group",{name:"Property stories"});
    await expect(rail.getByRole("button")).toHaveCount(6);
    await page.locator(".pulse-carousel").getByRole("link",{name:/View all/}).click();
    const cards = page.locator("#pulse-results article");
    await expect(cards).toHaveCount(12);
    await page.getByRole("button",{name:"View all",exact:true}).click();
    await expect(cards).toHaveCount(16);
    await expect(rail.getByRole("button")).toHaveCount(16);
    await page.getByRole("button",{name:/^Open Leith Walk Studio ·/}).click();
    await expect(page.getByRole("dialog",{name:"Leith Walk Studio Pulse viewer"})).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"Show fewer"}).click();
    await expect(cards).toHaveCount(12);
    await page.getByRole("tab",{name:"Price"}).click();
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole("button",{name:"View all",exact:true})).toHaveCount(0);
  });
}

test("mobile Pulse tab opens the story rail and full example feed", async ({page}) => {
  await page.setViewportSize({width:320,height:740});
  await page.goto("/budget");
  const nav=page.getByRole("navigation",{name:"Quick navigation"});
  const pulse=nav.getByRole("link",{name:"Pulse"});
  await expect(pulse).toBeInViewport();
  await pulse.click();
  await expect(pulse).toHaveAttribute("aria-current","page");
  await expect(page.getByRole("group",{name:"Property stories"}).getByRole("button")).toHaveCount(12);
  await page.getByRole("button",{name:"View all",exact:true}).click();
  await expect(page.locator("#pulse-results article")).toHaveCount(16);
  for(const width of [320,375,430,760]){
    await page.setViewportSize({width,height:740});
    await expect(nav.locator("a")).toHaveCount(5);
    const icons=await nav.locator("svg").evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
    expect(Math.max(...icons)-Math.min(...icons)).toBeLessThan(1);
  }
});

test("guest mobile header Messages opens the sign-in prompt", async ({page}) => {
  await page.setViewportSize({width:320,height:740});
  const header = page.locator("header.cw-header");
  const message = header.getByRole("link", {name:"Messages",exact:true});
  for (const route of ["/", "/houses"]) {
    await page.goto(route);
    for (const width of [320,360,375,380,381,390,400,420,430,440,441,450,480,760]) {
      await page.setViewportSize({width,height:740});
      await expect(message).toBeVisible();
      const box = await message.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      for (const [label, control] of [
        ["menu", header.getByRole("button", {name:"Menu"})],
        ["appearance", header.getByRole("button", {name:/Appearance/})],
        ["brand", header.getByRole("link", {name:"Kribwise home"})],
        ["signup", header.getByRole("link", {name:"Join free"})],
      ] as const) {
        const other = await control.boundingBox();
        expect(other).not.toBeNull();
        expect(Math.abs((box!.y + box!.height / 2) - (other!.y + other!.height / 2)), `${route} ${width}px ${label}`).toBeLessThan(2);
        expect(box!.x + box!.width <= other!.x || other!.x + other!.width <= box!.x).toBe(true);
      }
    }
  }
  await page.setViewportSize({width:1280,height:740});
  await expect(message).toBeHidden();
  await page.setViewportSize({width:320,height:740});
  await message.click();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.getByText("Log in to access your conversations and viewings.")).toBeVisible();
  await expect(page.getByRole("link", {name:"Log in",exact:true})).toHaveAttribute("href","/login");
  await expect(page.getByRole("log")).toHaveCount(0);
});

for (const width of [360,1280]) {
  test(`Homes Pulse rail opens in place without clearing search at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:800});
    await page.goto("/houses?sample=1");
    const firstStory=page.getByRole("group",{name:"Property stories"}).getByRole("button").first();
    await expect(firstStory).toBeInViewport({ratio:1});
    const location=page.getByRole("searchbox",{name:"Location",exact:true});
    await location.fill("Manchester");
    const rail=page.getByRole("group",{name:"Property stories"});
    await expect(rail.getByRole("button")).toHaveCount(6);
    const trigger=rail.getByRole("button",{name:/Oak House/});
    await trigger.click();
    const viewer=page.getByRole("dialog",{name:"Oak House Pulse viewer"});
    await expect(viewer).toBeVisible();
    expect((await viewer.boundingBox())!.width).toBeGreaterThan(width*.75);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(location).toHaveValue("Manchester");
    await page.locator(".pulse-carousel").getByRole("link",{name:/View all/}).click();
    await expect(page).toHaveURL(/\/pulse$/);
  });
}

test("Pulse signal icons retain accessible names and touch targets", async ({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.goto("/pulse");
  const tabs=page.getByRole("tablist",{name:"Pulse feed"});
  await expect(tabs.locator("svg")).toHaveCount(5);
  await tabs.getByRole("tab",{name:"Price"}).click();
  const card=page.getByRole("article").filter({hasText:"The Mill"});
  await expect(card.locator(".pulse-card-actions svg")).toHaveCount(4);
  await expect(card.locator(".pulse-card-category svg")).toBeVisible();
  for (const element of await card.locator(".pulse-card-actions > *").all()) {
    const box=await element.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  await card.getByRole("button",{name:"View updates"}).click();
  const viewer=page.getByRole("dialog",{name:"The Mill Pulse viewer"});
  await expect(viewer.getByRole("link",{name:"View property"})).toHaveAttribute("href","/houses/demo-mill");
  await viewer.getByRole("button",{name:"Close Pulse viewer"}).click();
});

test("Pulse cards slide in one row with hidden scrollbars and keyboard access", async ({page})=>{
  for (const path of ["/","/houses?sample=1","/pulse"]) {
    await page.goto(path);
    const grid=page.getByRole("group",{name:"Property stories"});
    await expect(grid.getByRole("button").first()).toBeVisible();
    for (const width of [320,390,768,1280]) {
      await page.setViewportSize({width,height:820});
      const layout=await grid.evaluate(el=>{
        const cards=[...el.querySelectorAll("button")];
        return {
          overflow:el.scrollWidth>el.clientWidth,
          scrollbar:getComputedStyle(el).scrollbarWidth,
          scrollable:getComputedStyle(el).overflowX,
          contained:cards.every(card=>{
            const box=card.getBoundingClientRect();
            const photo=card.querySelector(".pulse-home")!.getBoundingClientRect();
            return photo.left>=box.left && photo.right<=box.right && photo.bottom<=box.bottom &&
              getComputedStyle(card).borderTopStyle==="solid";
          }),
          rows:new Set(cards.map(card=>card.getBoundingClientRect().top)).size,
          gap:parseFloat(getComputedStyle(el).gap),
        };
      });
      expect(layout.scrollbar).toBe("none");
      expect(layout.scrollable).toBe("auto");
      expect(layout.contained).toBe(true);
      expect(layout.gap).toBeGreaterThanOrEqual(10);
      expect(layout.rows).toBe(1);
      if(width<400) {
        expect(layout.overflow).toBe(true);
        const buttons=grid.getByRole("button");
        await buttons.first().focus();
        for (let i=1;i<await buttons.count();i++) await page.keyboard.press("Tab");
        await expect(buttons.last()).toBeFocused();
        await expect(buttons.last()).toBeInViewport({ratio:.95});
        expect(await grid.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
      }
    }
  }
});

test("Pulse restores the selected tab after a property visit", async ({page}) => {
  await page.goto("/pulse");
  const price = page.getByRole("tab", {name:"Price"});
  await price.click();
  await expect(page.getByRole("article").filter({hasText:"Oak House"})).toHaveCount(0);
  await page.getByRole("article").filter({hasText:"The Mill"}).getByRole("link",{name:"Details"}).click();
  await expect(page).toHaveURL(/houses\/demo-mill/);
  await page.goto("/pulse");
  await expect(price).toHaveAttribute("aria-selected","true");
  await expect(page.getByRole("article").filter({hasText:"The Mill"})).toBeVisible();
});

for (const width of [390,1440]) {
  test(`Pulse viewer saves, removes and compares examples at ${width}px`, async ({page})=>{
    await page.setViewportSize({width,height:800});
    await page.goto("/pulse");
    await page.getByRole("button",{name:/^Open Oak House ·/}).click();
    const viewer=page.getByRole("dialog");
    const action=(name:string)=>viewer.getByRole("button",{name,exact:true}).click();
    await action("Save");
    await expect(viewer.getByText("Oak House saved. Example only.")).toBeVisible();
    await action("Saved");
    await expect(viewer.getByText("Oak House removed from Saved. Example only.")).toBeVisible();
    await action("Compare");
    await expect(viewer.getByRole("link",{name:/Compare 2/})).toHaveCount(0);
    await action("Next property");
    await expect(viewer).toContainText("The Mill");
    await action("Compare");
    const link=viewer.getByRole("link",{name:"Compare 2 examples"});
    await expect(link).toHaveAttribute("href","/compare?homes=oak,mill&sample=1");
    await action("Added");
    await expect(link).toHaveCount(0);
    await action("Compare");
    await link.click();
    const board=page.getByRole("region",{name:"Homes under consideration"});
    await expect(board).toContainText("Oak House");
    await expect(board).toContainText("The Mill");
  });
}

for (const width of [320, 1440]) {
  test(`onboarding shortcuts open Pulse and Budget by keyboard at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800});
    for (const [name, heading] of [[/^Pulse$/, "Property updates"], [/^Budget/, "What can I afford?"]] as const) {
      await page.goto("/onboarding");
      const link = page.locator(".welcome-inner").getByRole("link", {name});
      await link.focus();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", {name:heading, exact:true})).toBeVisible();
    }
  });
}

for (const width of [320, 1440]) {
  test(`Homes removes a no-match location without losing rent or draft edits at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800});
    await page.goto("/houses?sample=1");
    if (width === 320) await page.getByRole("button",{name:"Filters",exact:true}).click();
    const form = page.locator("#homes-search");
    const location = form.getByRole("searchbox");
    const missing = "UnknownLocation".repeat(4);
    await location.fill(missing);
    await form.getByRole("spinbutton",{name:"Max rent (£/wk)"}).fill("130");
    await form.getByRole("button",{name:"Search",exact:true}).click();
    const results = page.getByRole("region",{name:"House results"});
    await expect(results.getByText("No homes match these filters.")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await location.fill("Manchester");
    await results.getByRole("button",{name:"Remove location "+missing}).click();
    await expect(location).toHaveValue("Manchester");
    await expect(results.getByRole("button",{name:/Remove Up to £130/})).toBeVisible();
    await expect(results.locator(".feed-grid").getByText("The Mill",{exact:true})).toBeVisible();
    await expect(results.locator(".feed-grid").getByText("Oak House",{exact:true})).toHaveCount(0);
    await expect(results.getByRole("combobox",{name:"Sort"})).toBeVisible();
  });
}

for (const width of [320, 1440]) {
  test(`Saved examples carry through Compare and Budget at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:800});
    await page.goto("/houses?sample=1");
    const grid=page.locator(".feed-grid");
    for (const name of ["Oak House","The Mill"]) {
      await grid.getByRole("button",{name:"Save "+name}).click();
    }
    await page.getByRole("button",{name:"Saved (2)"}).click();
    await page.getByRole("link",{name:/Compare saved examples/}).click();
    await page.getByRole("link",{name:/Check my budget/}).click();
    const results=page.locator("#budget-results");
    await expect(results.locator("li")).toHaveCount(2);
    await expect(results.locator("li").filter({hasText:"The Mill"})).toContainText("£146");
    await expect(results.locator("li").filter({hasText:"Oak House"})).toContainText("£142");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await results.getByRole("link",{name:/Back to shortlist/}).click();
    const board=page.getByRole("region",{name:"Homes under consideration"});
    await expect(board).toContainText("The Mill");
    await expect(board).toContainText("Oak House");
  });
}

test("Budget only resolves complete, explicitly labelled example shortlists", async ({page})=>{
  for (const query of ["homes=oak,mill","homes=oak,oak&sample=1","homes=oak,mill,unknown&sample=1"]) {
    await page.goto("/budget?"+query);
    await expect(page.getByRole("heading",{name:"Shortlist unavailable"})).toBeVisible();
    await expect(page.locator("#budget-results")).toHaveCount(0);
  }
});

test("My Home reminder links keep delivery settings private for guests", async ({page}) => {
  await page.setViewportSize({width:320,height:740});
  for (const hash of ["reminders", "cost-changes"]) {
    await page.goto("/notifications#" + hash);
    await expect(page.locator(".inbox-login").getByRole("link", {name:"Log in"})).toBeVisible();
    await expect(page.locator("#delivery-settings, .notification-list")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

for (const width of [320, 1440]) {
  test(`Kriby applies a profile budget only on request at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800});
    await page.goto("/profile");
    await page.locator('[data-section="budget"]').click();
    const edit = page.getByRole("dialog", {name:"Edit weekly budget"});
    await edit.getByRole("spinbutton").fill("144");
    await edit.getByRole("button", {name:"Save changes"}).click();
    await expect(page.locator('[data-section="budget"]')).toContainText("£144");
    for (const route of ["/", "/compare?homes=oak,mill&sample=1"]) {
      await page.goto(route);
      if (route === "/") await page.getByRole("button",{name:"Ask Kriby"}).click();
      else await page.getByText("Budget, bills and journeys",{exact:true}).click();
      const panel = page.getByRole("region",{name:"Comparison assistant"});
      const limit = panel.getByRole("spinbutton",{name:/Weekly limit/});
      await expect(limit).toHaveValue("");
      await panel.getByRole("button",{name:"Use profile budget"}).click();
      await expect(limit).toHaveValue("144");
      await expect(panel).toContainText("1 of 2 homes within £144/week");
      expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      await limit.fill("160");
      await panel.getByRole("button",{name:"Reset",exact:true}).click();
      await expect(limit).toHaveValue("");
    }
    await page.goto("/profile");
    await expect(page.locator('[data-section="budget"]')).toContainText("£144");
    await page.getByRole("button",{name:"Pause recommendations"}).click();
    await expect(page.getByRole("button",{name:"Enable recommendations"})).toBeVisible();
    await page.goto("/");
    await page.getByRole("button",{name:"Ask Kriby"}).click();
    await expect(page.getByRole("spinbutton",{name:/Weekly limit/})).toBeVisible();
    await expect(page.getByRole("button",{name:"Use profile budget"})).toHaveCount(0);
  });
}

test("Pulse tabs keep one keyboard stop and label empty and populated results", async ({page}) => {
  await page.setViewportSize({width:320,height:740});
  await page.goto("/pulse");
  const tabs=page.getByRole("tablist",{name:"Pulse feed"});
  await tabs.getByRole("tab",{name:"For you"}).focus();
  for (const [key,name] of [["ArrowLeft","Viewings"],["ArrowRight","For you"],["End","Viewings"],
    ["Home","For you"],["ArrowRight","Saved updates"],["ArrowRight","Price"]]) {
    await page.keyboard.press(key);
    const tab=tabs.getByRole("tab",{name,selected:true});
    await expect(tab).toBeFocused();
    await expect(tab).toBeInViewport();
    await expect(tabs.locator('[tabindex="0"]')).toHaveCount(1);
    const results=page.getByRole("tabpanel",{name});
    await expect(results).toBeVisible();
    if(name==="Saved updates") await expect(results).toContainText("No matching active updates");
    if(name==="Price") await expect(results).toContainText("The Mill");
  }
});

for (const width of [320, 1280]) {
  test(`Property contact preview exchanges messages and manages one viewing at ${width}px`,async ({page})=>{
    await page.setViewportSize({width,height:800});
    await page.emulateMedia({colorScheme:width===320?"dark":"light"});
    await page.goto("/houses/demo-oak");
    const panel=page.getByRole("region",{name:"Contact preview for Oak House"});
    const click=(name:string)=>panel.getByRole("button",{name,exact:true}).click();
    const side=(value:string)=>panel.getByRole("combobox").selectOption(value);
    await click("Message");
    await panel.getByRole("textbox").fill("Is Thursday possible?");
    await click("Send preview");
    await side("professional");
    await expect(panel.getByRole("log")).toContainText("Is Thursday possible?");
    await panel.getByRole("textbox").fill("Yes, please request a time.");
    await click("Send preview");
    await side("renter");
    await expect(panel.getByRole("log")).toContainText("Yes, please request a time.");
    await expect(panel.getByRole("log").locator("strong")).toHaveText(["You","Landlord / agent"]);
    await panel.getByRole("textbox").fill("x".repeat(600));
    await click("Send preview");
    expect(await panel.getByRole("log").evaluate(el=>el.scrollWidth<=el.clientWidth &&
      el.scrollHeight-el.scrollTop<=el.clientHeight+1)).toBe(true);
    await click("Call");
    await click("Preview call to landlord / agent");
    await expect(panel.getByRole("status")).toContainText("No connection");
    await click("End preview");
    await click("Book viewing");
    const date=panel.getByLabel(/Preferred date/);
    await date.fill("2000-02-01T10:30");
    await click("Request viewing");
    await expect(panel.getByRole("alert")).toBeVisible();
    await date.fill("2099-02-01T10:30");
    await click("Request viewing");
    await expect(panel.getByRole("status")).toContainText("Requested");
    await panel.getByRole("link",{name:/My viewings/}).click();
    await expect(page).toHaveURL(/\/viewings#viewing-oak$/);
    await expect(panel.getByRole("link",{name:/Oak House.*£/})).toHaveAttribute("href","/houses/demo-oak");
    await expect(panel.getByRole("status").locator("time")).toContainText("1 Feb 2099");
    await side("professional");
    await click("Confirm");
    await side("renter");
    await expect(panel.getByRole("status")).toContainText("Confirmed");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const audit=await new AxeBuilder({page}).include(".view-contact").analyze();
    expect(audit.violations.map(v=>[v.id,v.nodes.map(n=>n.failureSummary)])).toEqual([]);
    await click("Cancel viewing");
    await side("professional");
    await expect(panel.getByRole("status")).toContainText("Cancelled");
    await page.reload();
    await expect(page.getByText("No conversations yet.")).toBeVisible();
    const tabs = page.getByRole("tablist",{name:"Inbox"});
    await tabs.getByRole("tab",{name:/Messages/}).press("ArrowRight");
    const viewings = tabs.getByRole("tab",{name:/Viewings/});
    await expect(viewings).toBeFocused();
    await expect(viewings).toHaveAttribute("aria-selected","true");
    await expect(page.getByText("No viewing requests yet.")).toBeVisible();
    await viewings.press("Home");
    await expect(tabs.getByRole("tab",{name:/Messages/})).toBeFocused();
  });
}

for (const width of [320,1280]) {
  test(`Viewing calendar and inbox isolate property conversations at ${width}px`, async ({page})=>{
    await page.setViewportSize({width,height:800});
    await page.emulateMedia({colorScheme:width===320?"dark":"light"});
    await page.goto("/houses/demo-oak");
    const panel=page.locator(".view-contact");
    const click=(name:string)=>panel.getByRole("button",{name,exact:true}).click();
    await click("Message");
    await panel.getByRole("textbox").fill("Oak question");
    await click("Send preview");
    await click("Book viewing");
    await panel.getByLabel(/Preferred date/).fill("2099-02-01T10:30");
    await click("Request viewing");
    await panel.getByRole("link",{name:/My viewings/}).click();
    await page.getByRole("link",{name:/Browse example homes/}).click();
    await page.locator(".feed-grid").getByRole("link",{name:"The Mill",exact:true}).click();
    await click("Message");
    await panel.getByRole("textbox").fill("Mill question");
    await click("Send preview");
    await panel.getByRole("link",{name:/My viewings/}).click();
    const app=page.locator(".viewing-inbox");
    await app.getByRole("button",{name:"1 February 2099"}).click();
    await app.getByRole("combobox",{name:"Viewings",exact:true}).selectOption("Pending");
    await expect(panel).toContainText("Oak House");
    await app.getByRole("tab",{name:/Messages.*2/}).click();
    await panel.getByRole("combobox").selectOption("professional");
    const search = app.getByRole("searchbox",{name:"Search conversations"});
    await search.fill("missing");
    await expect(app.getByText("No matching conversations.")).toBeVisible();
    await search.fill("MILL QUESTION");
    await expect(app.getByText("2 unread messages")).toBeVisible();
    await app.getByRole("button",{name:/The Mill.*Mill question.*1 unread/}).click();
    await expect(app.getByText("1 unread message",{exact:true})).toBeVisible();
    await search.fill("");
    await panel.getByRole("combobox").selectOption("renter");
    await expect(app.getByText(/unread/)).toHaveCount(0);
    await expect(panel.getByRole("log")).toContainText("Mill question");
    await expect(panel).not.toContainText("Oak question");
    await app.getByRole("tab",{name:/Viewings.*1/}).click();
    await expect(panel).toContainText("Oak House");
    const audit=await new AxeBuilder({page}).include(".viewing-inbox").analyze();
    expect(audit.violations.map(v=>[v.id,v.nodes.map(n=>n.failureSummary)])).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await panel.getByRole("combobox").selectOption("professional");
    await click("Confirm");
    await expect(app.getByText("No viewings match these filters.")).toBeVisible();
    await app.getByRole("combobox",{name:"Viewings",exact:true}).selectOption("Confirmed");
    await expect(panel.getByRole("status")).toContainText("Confirmed");
    await expect(panel.getByRole("combobox")).toHaveValue("professional");
  });
}

for (const width of [320,1280]) {
  test(`Viewing availability and rescheduling with both sides at ${width}px`, async ({page})=>{
    await page.setViewportSize({width,height:800});
    await page.emulateMedia({colorScheme:width===320?"dark":"light"});
    await page.clock.setFixedTime(new Date("2030-01-01T12:00:00Z"));
    await page.goto("/houses/demo-oak");
    const panel=page.locator(".view-contact");
    const click=(name:string|RegExp)=>panel.getByRole("button",{name,exact:true}).click();
    const side=(value:string)=>panel.getByRole("combobox").selectOption(value);
    await click("Book viewing");
    await side("professional");
    await panel.getByText(/Manage availability/).click();
    await panel.getByLabel(/Available time/).fill("2099-03-02T12:00");
    await click("Offer time");
    await side("renter");
    await click(/Request 2 Mar/);
    await side("professional");
    await click("Confirm");
    const prep=panel.getByRole("region",{name:"Prepare for your viewing"});
    await expect(prep).toHaveCount(0);
    await panel.getByText("Reschedule").click();
    const soon=await page.evaluate(()=>{
      const d=new Date(Date.now()+3600000);
      return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
    });
    await panel.getByLabel(/Preferred date/).fill(soon);
    await click("Suggest new time");
    await expect(panel.getByRole("status")).toContainText("2099");
    await side("renter");
    await click("Accept new time");
    await expect(panel.getByText(/Reminder ·/)).toBeVisible();
    await expect(prep.getByRole("link")).toHaveAttribute("href",/^https:\/\/www.google.com\/maps\/dir\/\?api=1&destination=.+/);
    const downloading=page.waitForEvent("download");
    await prep.getByRole("button",{name:/Example calendar/}).click();
    const file=await downloading;
    expect(file.suggestedFilename()).toBe("kribwise-example.ics");
    const text=await (await import("node:fs/promises")).readFile(await file.path(),"utf8");
    expect(text).toContain("DTSTART:20300101T130000Z");
    expect(text).not.toContain("2099");
    await prep.getByText(/Viewing checklist/).click();
    await prep.getByLabel(/Confirm rent/).check();
    await panel.getByRole("link",{name:/My viewings/}).click();
    await expect(page.getByText("Within 24 hours",{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByRole("tab",{name:/Messages/}).click();
    const next = page.getByRole("button",{name:/Next viewing · Oak House/});
    await next.click();
    await expect(page.getByRole("tab",{name:/Viewings/})).toHaveAttribute("aria-selected","true");
    await expect(prep.getByText(/Viewing checklist · 1\/6/)).toBeVisible();
    await click("Cancel viewing");
    await expect(prep).toHaveCount(0);
    await expect(next).toHaveCount(0);
    await expect(page.getByText(/Reminder ·/)).toHaveCount(0);
  });
}

for (const width of [320, 1280]) {
  test(`Contact shortcuts preserve Homes, Saved and Pulse context at ${width}px`, async ({page})=>{
    await page.setViewportSize({width,height:800});
    await page.emulateMedia({colorScheme:width===320?"dark":"light"});
    await page.goto("/saved");
    await page.getByRole("main").getByRole("link",{name:/Messages & viewings/}).click();
    await page.getByRole("link",{name:/Browse example homes/}).click();
    const shortcuts = page.getByRole("group",{name:"Preview contact for Oak House"});
    const sheet = page.getByRole("dialog",{name:"Oak House contact preview"});
    await page.locator(".feed-grid").getByRole("button",{name:"Save Oak House"}).click();
    const message=shortcuts.getByRole("button",{name:"Message"});
    await message.click();
    await sheet.getByRole("textbox").fill("Can I visit?");
    await sheet.getByRole("button",{name:"Send preview"}).click();
    await expect(sheet.getByRole("log")).toContainText("Can I visit?");
    await page.keyboard.press("Escape");
    await expect(message).toBeFocused();
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/saved$/);
    await message.click();
    await expect(sheet.getByRole("log")).toContainText("Can I visit?");
    await sheet.getByRole("button",{name:"Close contact preview"}).click();
    await page.getByRole("button",{name:"Menu",exact:true}).click();
    await expect(page.locator('#cw-nav a[href="/messages"]')).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("main").getByRole("link",{name:/Messages & viewings/}).click();
    await expect(page.locator(".viewing-inbox")).toContainText("Can I visit?");
    await page.goto("/pulse");
    await shortcuts.getByRole("button",{name:"Viewing"}).click();
    await expect(sheet.getByLabel(/Preferred date/)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:/^Open Oak House ·/}).click();
    const viewer=page.getByRole("dialog",{name:"Oak House Pulse viewer"});
    const viewing=viewer.getByRole("button",{name:"Viewing",exact:true});
    await viewing.click();
    await expect(sheet.getByLabel(/Preferred date/)).toBeVisible();
    expect(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    const audit=await new AxeBuilder({page}).include(".contact-sheet").analyze();
    expect(audit.violations.map(v=>[v.id,v.nodes.map(n=>n.failureSummary)])).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(viewing).toBeFocused();
    await expect(viewer.getByRole("button",{name:"Resume playback"})).toBeVisible();
  });
}

test("Messages gives guests a login path and keeps examples separate", async ({page})=>{
  await page.goto("/messages");
  await expect(page.getByRole("main").getByRole("link",{name:"Log in"})).toHaveAttribute("href","/login");
  await expect(page.locator('nav a[href="/messages"]')).toHaveCount(0);
  await expect(page.getByRole("log")).toHaveCount(0);
  await page.goto("/viewings#messages");
  await expect(page.getByRole("tab",{name:/Messages/})).toHaveAttribute("aria-selected","true");
});

for (const width of [320,768,1280]) {
  test(`Compare keeps example messages and viewing requests with the right property at ${width}px`,async ({page})=>{
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({colorScheme:width===320?"dark":"light"});
    await page.goto("/compare?homes=oak,mill&sample=1");
    const cards=page.getByRole("region",{name:"Homes under consideration"});
    const oak=cards.getByRole("group",{name:"Preview contact for Oak House"});
    const mill=cards.getByRole("group",{name:"Preview contact for The Mill"});
    await expect(oak).toBeVisible();
    await expect(mill).toBeVisible();
    const launcher=await page.locator(".kriby-launch").boundingBox();
    const viewingButton=await mill.getByRole("button",{name:"Viewing"}).boundingBox();
    expect(viewingButton!.x+viewingButton!.width).toBeLessThan(launcher!.x);
    expect(await cards.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    const message=oak.getByRole("button",{name:"Message"});
    await message.press("Enter");
    const thread=page.getByRole("dialog",{name:"Oak House contact preview"});
    await thread.getByRole("textbox").fill("Could I see the garden?");
    await thread.getByRole("button",{name:"Send preview"}).click();
    await expect(thread.getByRole("log")).toContainText("Could I see the garden?");
    await page.keyboard.press("Escape");
    await expect(message).toBeFocused();
    await oak.getByRole("button",{name:"Viewing"}).click();
    await thread.getByLabel(/Preferred date/).fill("2099-01-01T10:30");
    await thread.getByRole("button",{name:"Request viewing"}).click();
    await expect(thread.getByRole("status")).toContainText("Requested");
    await page.keyboard.press("Escape");
    await mill.getByRole("button",{name:"Viewing"}).click();
    const booking=page.getByRole("dialog",{name:"The Mill contact preview"});
    await booking.getByRole("button",{name:"Message",exact:true}).click();
    await expect(booking.getByRole("textbox")).toBeVisible();
    await expect(booking.getByRole("log",{includeHidden:true})).toBeEmpty();
    await booking.getByRole("button",{name:"Book viewing"}).click();
    await booking.getByLabel(/Preferred date/).fill("2099-02-01T10:30");
    await booking.getByRole("button",{name:"Request viewing"}).click();
    await expect(booking.getByRole("status")).toContainText("Requested");
    await booking.getByRole("link",{name:/My viewings/}).click();
    await expect(page).toHaveURL(/\/viewings#viewing-mill$/);
    await expect(page.getByRole("region",{name:"Viewing calendar"})).toContainText("February 2099");
    await expect(page.locator("#view-detail")).toContainText("The Mill");
    await expect(page.locator("#view-detail")).toContainText("1 Feb 2099");
  });
}
