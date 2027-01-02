import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import AxeBuilder from "@axe-core/playwright";

export async function checkStudio(page,origin,role) {
  await page.goto(origin+"/");
  const stories=page.getByRole("group",{name:"Example property updates"});
  await stories.waitFor();
  assert.equal(await stories.getByRole("link").count(),3);
  assert.equal(await stories.locator('[href*="harbour"]').count(),0);
  const eligibility=page.getByRole("button",{name:"Check Pulse eligibility"});
  await page.locator(".portfolio article").first().getByText("Fixture Court").waitFor();
  assert.equal(await eligibility.count(),role==="landlord"?1:0);
  await stories.getByRole("link",{name:/The Mill.*Add update/}).click();
  await page.locator(".compose-home").getByText("The Mill").waitFor();
  const editor = page.getByRole("group", {name:"Pulse editor"});
  if (await editor.isVisible()) await editor.getByRole("button", {name:"Review",exact:true}).click();
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await page.locator(".pulse-composer").waitFor({state:"hidden"});
  await page.goto(origin+"/pulse-studio#example-harbour");
  await page.reload();
  await page.getByRole("heading",{name:"Your statuses"}).waitFor();
  assert.equal(await page.locator(".pulse-composer").count(),0);
  await page.goto(origin+"/");
  if (role==="landlord") {
    await page.getByRole("button",{name:"Check Pulse eligibility"}).first().click();
    const selection=page.getByRole("region",{name:"Portfolio selection"});
    await selection.getByText(/Fixture Court/).waitFor();
    await selection.getByText(/Live publishing disabled/).waitFor();
  } else await page.getByRole("link",{name:/Create Pulse/}).click();
  const studio=page.locator(".studio");
  const button=name=>studio.getByRole("button",{name,exact:true});
  await button("Select Oak House · Verified").waitFor();
  assert.ok(await button("Claim pending").isDisabled());
  assert.ok(await button("Permission revoked").isDisabled());
  await studio.getByRole("searchbox").fill("Oak House");
  assert.equal(await studio.getByRole("article").count(),1);
  await button("Select Oak House · Verified").click();
  await button("Use example photo").click();
  await studio.getByLabel("Accessibility description").fill("Kitchen with cupboards");
  await button("✦ Ask Kriby").click();
  assert.equal(await studio.getByLabel("Caption").inputValue(),"");
  await button("Apply suggestions and edit").click();
  await studio.getByLabel("Caption").fill(role+" example");
  await page.setViewportSize({width:390,height:844});
  await button("Renter preview").click();
  const preview=studio.locator("#pulse-preview");
  assert.ok(await preview.isVisible());
  assert.ok((await preview.innerText()).includes(role+" example"));
  assert.ok(!await studio.locator("#pulse-edit").isVisible());
  await checkMobileReview(page);
  await button("Edit update").click();
  assert.equal(await studio.getByLabel("Caption").inputValue(),role+" example");
  await page.setViewportSize({width:1280,height:844});
  if (role==="landlord") {
    await studio.locator('input[type=file]').first().setInputFiles("public/houses/0.png");
    await button("2 · photo").waitFor();
    await studio.getByLabel("Accessibility description").fill("Street view");
    assert.equal(await preview.locator("img").getAttribute("alt"),"Street view");
    await preview.getByRole("button",{name:"Show item 1"}).click();
    assert.equal(await studio.getByLabel("Accessibility description").inputValue(),"Kitchen with cupboards");
    await button("2 · photo").click();
    await button("Earlier").click();
    await button("Remove").click();
    // Record only a fresh synthetic canvas. No user media, network or camera permission.
    const sample=await page.context().browser().newPage({
      viewport:{width:240,height:320},recordVideo:{dir:tmpdir(),size:{width:240,height:320}},
    });
    const clip=sample.video();
    try {
      await sample.setContent('<body style="background:#304ffe;color:white">Studio clip fixture</body>');
      await sample.waitForTimeout(500);
      await sample.close();
      await studio.locator('input[type=file]').first().setInputFiles(await clip.path());
      await button("2 · video").waitFor();
      await studio.getByLabel("Mute video").uncheck();
      await studio.getByLabel(/Trim start/).press("ArrowRight");
      await studio.getByLabel(/Thumbnail/).press("ArrowRight");
      await button("Set cover").click();
      await button("Remove").click();
    } finally {
      await sample.close();
      await clip.delete();
    }
    await page.context().setOffline(true);
    await studio.getByText(/Offline · You can still save/).waitFor();
    assert.ok(await button("Simulate publication").isDisabled());
    await page.context().setOffline(false);
    for (const width of [320,768,1280]) {
      await page.setViewportSize({width,height:844});
      await page.emulateMedia({colorScheme:width===320?"dark":"light"});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), "Studio width "+width);
      if(width!==768) {
        const report=await new AxeBuilder({page}).include(".studio").analyze();
        assert.deepEqual(report.violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])]),[]);
      }
    }
  }
  await button("Save draft").click();
  await button("Edit draft").waitFor();
  await page.reload();
  await button("Edit draft").click();
  assert.equal(await studio.getByLabel("Caption").inputValue(),role+" example");
  await studio.getByLabel(/I have permission/).check();
  await studio.getByLabel(/I checked/).check();
  await button("Simulate publication").click();
  await studio.getByText("published · General update").waitFor();
  const queues=studio.getByRole("group",{name:"Filter statuses"});
  await queues.getByRole("button",{name:/1.*Published/}).click();
  await studio.getByText("32 views · 4 saves").waitFor();
  assert.equal(await studio.locator(".studio-window time").count(),2);
  for(const width of [320,1280]){
    await page.setViewportSize({width,height:1080});
    await page.emulateMedia({colorScheme:width===320?"dark":"light"});
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await queues.locator("button span").evaluateAll(labels=>labels.every(label=>
      label.clientHeight<=Math.ceil(parseFloat(getComputedStyle(label).lineHeight)))));
    const audit=await new AxeBuilder({page}).include(".studio").analyze();
    assert.deepEqual(audit.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])]),[]);
    if(process.env.KW_DASHBOARD_SCREENSHOTS && role==="landlord"){
      await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/studio-"+width+".png"});
      await studio.locator(".studio-record").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await page.screenshot({path:process.env.KW_DASHBOARD_SCREENSHOTS+"/status-"+width+".png"});
    }
  }
  await button("Preview").click();
  await button("Share").click();
  await studio.getByText(/Nothing was sent/).waitFor();
  await page.goto(origin+"/");
  await stories.getByRole("link",{name:/Oak House.*active/}).click();
  await studio.getByText("published · General update").waitFor();
  assert.equal(await studio.getByRole("combobox",{name:"Property",exact:true}).inputValue(),"oak");
  page.once("dialog",d=>d.accept());
  await button("Withdraw").click();
  await studio.getByText("withdrawn · General update").waitFor();
  await studio.getByText("No active expiry").waitFor();
  console.log("Pulse Studio passed for "+role);
}

export async function checkMobileReview(page) {
  const composer=page.locator(".pulse-composer");
  await composer.getByRole("button",{name:"Review",exact:true}).click();
  const review=composer.locator("#pulse-review");
  await review.waitFor();
  assert.ok((await review.innerText()).includes("Oak House"));
  assert.ok(!await composer.locator("#pulse-preview").isVisible());
  await review.getByLabel(/I checked/).check();
  await composer.getByRole("button",{name:"Renter preview"}).click();
  await composer.getByRole("button",{name:"Review",exact:true}).click();
  assert.ok(await review.getByLabel(/I checked/).isChecked());
  await review.getByLabel(/I checked/).uncheck();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
