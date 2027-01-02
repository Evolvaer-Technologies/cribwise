import assert from "node:assert/strict";

// Exercise actual dashboard entry points with the signed-in synthetic session.
export async function checkProfessionalNavigation(page,origin,role) {
  const title = role==="agent" ? "Agent" : "Landlord";
  const routes = [
    ["/professional-listings/new",".listing-steps"],
    ["/messages",".viewing-inbox"],
    ["/viewings",".viewing-inbox"],
    ["/professional-analytics",".pa-performance"],
    ["/profile",".pro-settings"],
    ["/notifications","#delivery-settings"],
    ["/pulse-studio",".studio-overview"],
  ];
  for (const [width,colorScheme] of [[320,"dark"],[1280,"light"]]) {
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({colorScheme});
    for (const [route,selector] of routes) {
      await page.goto(origin+"/");
      const dashboard=page.locator(".professional");
      await dashboard.getByRole("heading",{name:title+" dashboard"}).waitFor();
      const shortcuts=page.locator(".mobile-nav a");
      if (width===320) {
        assert.equal(await shortcuts.count(),5);
        assert.equal(await shortcuts.evaluateAll(items=>items.every(el=>el.clientWidth>=44 && el.scrollWidth<=el.clientWidth)),true);
        assert.equal(await page.locator(".mobile-nav [aria-current]").innerText(),"Home");
      }
      const link=dashboard.locator('a[href="'+route+'"]');
      if (width===320 && route==="/messages") {
        const inbox=page.locator('.mobile-nav a[href="/messages"]');
        await inbox.focus();
        await inbox.press("Enter");
      } else await link.click();
      await page.waitForURL(origin+route);
      await page.locator(selector).waitFor();
      if (route==="/professional-listings/new") {
        const titleInput=page.getByLabel("Listing title");
        await page.getByRole("button",{name:"Details",exact:true}).click();
        const draftTitle=title+" temporary draft";
        await titleInput.fill(draftTitle);
        await page.getByRole("button",{name:"Keep draft in this tab"}).click();
        await page.getByRole("link",{name:/Back to dashboard/}).click();
        await page.locator(".draft-shelf").getByRole("link",{name:/Resume draft/}).click();
        await page.getByRole("button",{name:"Details",exact:true}).click();
        assert.equal(await titleInput.inputValue(),draftTitle);
        await page.reload();
        await page.getByText(/Draft unavailable/).waitFor();
        assert.equal(await titleInput.count(),0);
        await page.goto(origin+route);
        await page.locator(selector).waitFor();
      }
      if(route==="/messages" || route==="/viewings"){
        assert.equal(await page.locator(".mobile-nav [aria-current]").textContent(),"Inbox");
        const tab=page.getByRole("tab",{selected:true});
        assert.match(await tab.innerText(),route==="/messages"?/Messages/:/Viewings/);
      }
      if(route==="/profile"){
        await page.getByRole("link",{name:/Notification preferences/}).click();
        await page.locator("#delivery-settings[open]").waitFor();
      }
      assert.equal(await page.locator('a[href^="/groups"]').count(),0,role+" "+route);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),role+" "+route+" "+width);
      console.log("Professional route passed",role,width,route);
    }
  }
}
