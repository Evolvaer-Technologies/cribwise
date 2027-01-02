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
      const link=dashboard.locator('a[href="'+route+'"]');
      await link.click();
      await page.waitForURL(origin+route);
      await page.locator(selector).waitFor();
      if(route==="/messages" || route==="/viewings"){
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
