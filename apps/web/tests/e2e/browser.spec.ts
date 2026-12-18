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
  await page.getByRole("link", { name: "Houses", exact: true }).first().click();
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

test("mobile quick navigation", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Quick navigation" });
  await nav.getByRole("link", { name: "Community" }).click();
  await expect(page).toHaveURL(/\/community$/);
});

// Match individual nodes, never disable an axe rule for the rest of a page.
const known: Record<string, [string, string][]> = {
  "/": [["heading-order", 'a[href$="#budget"] > .plan-copy > h3']],
  "/groups": [["label-content-name-mismatch", 'a[aria-label="Compare The Mill"]']],
};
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
    const regressions = findings.filter(
      ({ rule, target }) =>
        !known[path]?.some(
          ([id, selector]) => rule === id && target.length === 1 && target[0] === selector,
        ),
    );
    await testInfo.attach("axe.json", {
      body: JSON.stringify(violations),
      contentType: "application/json",
    });
    console.log(path, JSON.stringify(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])));
    expect(regressions).toEqual([]);
  });
}
