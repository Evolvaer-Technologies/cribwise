import assert from "node:assert/strict";
import AxeBuilder from "@axe-core/playwright";

export async function checkIntentions(page, origin) {
  page.setDefaultTimeout(10000);
  await page.goto(origin + "/intentions");
  const work = page.locator(".intent-work");
  const click = name => work.getByRole("button", { name, exact: true }).click();
  await work.getByText(/No intentions yet/).waitFor();
  await page.setViewportSize({width:320,height:810});
  await click("＋ New intention");
  await work.getByLabel("Search name").fill("Spring move");
  await work.locator("summary").click();
  await work.getByLabel("What are you looking for?").fill("2 bedrooms in Leeds under £240 per week");
  await click("Suggest details");
  await work.getByLabel("Suggested area").fill("Chester");
  await click("Use these suggestions");
  await click("Continue");
  assert.equal(await work.getByLabel("Primary location").inputValue(), "Chester");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await work.getByLabel("Alternative locations").fill("Leeds, York");
  await click("Save draft");
  await work.getByText("Step 2 of 6").waitFor();
  await page.reload();
  await click("Continue draft");
  await click("Continue");
  await work.getByLabel("Maximum monthly rent").fill("1050.25");
  await click("Continue");
  await work.getByRole("combobox", {name:"Garden",exact:true}).selectOption("Yes");
  await work.getByLabel("Garden priority").selectOption("Required");
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width,height:820});
    await page.emulateMedia({colorScheme:width === 320 ? "dark" : "light"});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (width !== 390) {
      const axe = await new AxeBuilder({page}).include(".intent-work").analyze();
      assert.deepEqual(axe.violations.map(v => [v.id,v.nodes.map(n => n.target)]), []);
    }
  }
  await click("Continue");
  await click("Continue");
  await work.getByText(/Garden · Yes \(Required\)/).waitFor();
  await work.getByRole("checkbox").check();
  await click("Activate intention");
  await click("Edit");
  await work.getByLabel("Search name").fill("Spring move");
  for (let step = 0; step < 5; step++) await click("Continue");
  await work.getByRole("checkbox").check();
  await click("Save changes");
  await click("Pause");
  await click("Resume");
  await click("Duplicate");
  await click("Save draft");
  await work.getByText("Spring move copy",{exact:true}).waitFor();
  await page.goto(origin + "/houses?sample=1");
  await page.getByText("Use a housing intention · Preview").click();
  await page.getByRole("button", {name:"Spring move",exact:true}).click();
  assert.equal(await page.getByRole("searchbox",{name:"Location",exact:true}).inputValue(), "Chester");
  await page.goto(origin + "/intentions");
  await work.getByText("Household intentions").click();
  await click("Create for Test household");
  await work.getByText(/Pets allowed/).waitFor();
  await click("Cancel");
  const active = work.getByRole("article").filter({hasText:"Example only"});
  page.once("dialog", dialog => dialog.accept());
  await active.getByRole("button",{name:"Mark fulfilled"}).click();
  const finished = work.getByRole("article").filter({hasText:"fulfilled"});
  page.once("dialog", dialog => dialog.accept());
  await finished.getByRole("button",{name:"Archive"}).click();
  await work.getByText("archived · Individual").waitFor();
  console.log("Housing intentions, draft recovery, priorities, lifecycle, group review and search passed");
}
