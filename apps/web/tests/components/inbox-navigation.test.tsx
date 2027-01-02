// @vitest-environment jsdom
import { cleanup, render, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MobileNav } from "@/app/mobile-nav";
import { PrimaryLinks } from "@/app/primary-links";
import { Experience } from "@/app/account/role";

import { ViewingPreviewProvider, useViewingPreview } from "@/app/viewings/preview";
import { ViewingReminders } from "@/app/notifications/viewing-reminders";

import { ViewingInbox } from "@/app/viewings/inbox";
import { Messages } from "@/app/messages/messages";
import { SiteHeader } from "@/app/site-frame";

const session = vi.hoisted(() => ({ profile: null as { userId: string | null } | null }));
vi.mock("@/app/account-session", () => ({ useAccount: () => session }));
vi.mock("@/app/viewings/model", async original => ({ ...await original<object>(), previewEnabled: true }));
vi.mock("@/app/pulse-flags", () => ({ pulseDiscoveryEnabled: true }));
vi.mock("next/navigation", () => ({ usePathname: () => "/viewings" }));

afterEach(cleanup);

it.each(["renter", "landlord", "agent"] as const)("limits Inbox navigation to signed-in %s sessions", role => {
  function menus() {
    return <Experience.Provider value={role}>
      <nav><PrimaryLinks active="viewings" signedIn={!!session.profile?.userId} /></nav>
      <MobileNav />
    </Experience.Provider>;
  }
  session.profile = null;
  const { container, rerender } = render(menus());
  const tabs = () => Array.from(container.querySelectorAll(".mobile-nav a"), a => a.textContent);
  expect(container.querySelectorAll('a[href="/messages"]')).toHaveLength(0);
  expect(tabs()).toHaveLength(5);
  session.profile = { userId: "member" };
  rerender(menus());
  expect(container.querySelectorAll('a[href="/messages"][aria-current="page"]')).toHaveLength(role === "renter" ? 1 : 2);
  expect(container.querySelector('.mobile-nav a[href="/profile"]')).toBeTruthy();
  expect(tabs()).toEqual(role === "renter"
    ? ["Homes", "Pulse", "Compare", "Community", "Profile"]
    : ["Home", "Browse", "Pulse", "Inbox", "Profile"]);
  session.profile = null;
  rerender(menus());
  expect(container.querySelectorAll('a[href="/messages"]')).toHaveLength(0);
});

it("waits for a professional role before adding the mobile inbox", () => {
  session.profile = {userId:"member"};
  const {container, rerender} = render(<Experience.Provider value="pending"><MobileNav /></Experience.Provider>);
  expect(container.querySelector('a[href="/messages"]')).toBeNull();
  rerender(<Experience.Provider value="agent"><MobileNav /></Experience.Provider>);
  expect(container.querySelector('a[href="/messages"]')?.getAttribute("aria-current")).toBe("page");
  rerender(<Experience.Provider value="renter"><MobileNav /></Experience.Provider>);
  expect(container.querySelector('a[href="/messages"]')).toBeNull();
});

function Controls() {
  const store = useViewingPreview()!;
  return <>
    <button onClick={()=>{
      store.update("mill","renter",{type:"request",start:Date.now()+7200000});
      store.update("mill","professional",{type:"confirm"});
    }}>Second property</button>
    <button onClick={()=>store.update("oak","professional",{type:"message",body:"Hello"})}>Receive</button>
    <button onClick={()=>store.markRead("oak","renter")}>Read</button>
    <button onClick={()=>store.update("oak","renter",{type:"request",start:Date.now()+3600000})}>Request</button>
    <button onClick={()=>store.update("oak","professional",{type:"confirm"})}>Confirm</button>
    <button onClick={()=>store.update("oak","renter",{type:"cancel"})}>Cancel</button>
  </>;
}

it("keeps both badges and confirmed viewing reminders in the signed-in preview", ()=>{
  session.profile = {userId:"member"};
  const ui = ()=><ViewingPreviewProvider>
    <Controls/><SiteHeader/><MobileNav/><ViewingReminders/>
  </ViewingPreviewProvider>;
  const {container, getByText, rerender} = render(ui());
  const click = (label:string)=>fireEvent.click(getByText(label));
  const badges = ()=>container.querySelectorAll('a[aria-label*="1 unread"]');
  const reminder = ()=>container.querySelector('a[href="/viewings#viewing-oak"]');
  click("Receive");
  expect(badges()).toHaveLength(2);
  expect(container.querySelector('.cw-messages .inbox-count')?.textContent).toBe("1");
  click("Read");
  expect(badges()).toHaveLength(0);
  click("Request");
  expect(reminder()).toBeNull();
  click("Confirm");
  expect(reminder()).toBeTruthy();
  click("Cancel");
  expect(reminder()).toBeNull();
  click("Receive");
  click("Request");
  click("Confirm");
  session.profile = null;
  rerender(ui());
  expect(reminder()).toBeNull();
  expect(badges()).toHaveLength(0);
  expect(container.querySelector('.cw-messages .inbox-count')).toBeNull();
});

it("opens the selected reminder even when another viewing is earlier", ()=>{
  session.profile = {userId:"member"};
  const {getByText, container, rerender} = render(<ViewingPreviewProvider>
    <Controls/><ViewingReminders/>
  </ViewingPreviewProvider>);
  fireEvent.click(getByText("Request"));
  fireEvent.click(getByText("Confirm"));
  fireEvent.click(getByText("Second property"));
  const links = container.querySelectorAll("a");
  expect(links).toHaveLength(2);
  const previous = location.href;
  try {
    history.replaceState(null,"",links[1].href);
    rerender(<ViewingPreviewProvider><ViewingInbox/></ViewingPreviewProvider>);
    expect(container.querySelector("#view-detail .view-summary")?.textContent).toContain("The Mill");
  } finally {
    history.replaceState(null,"",previous);
  }
});

it("opens Messages first even when a viewing exists", ()=>{
  session.profile = {userId:"member"};
  const {getByText,getByRole,rerender} = render(<ViewingPreviewProvider><Controls/></ViewingPreviewProvider>);
  fireEvent.click(getByText("Request"));
  rerender(<ViewingPreviewProvider><ViewingInbox messagesFirst/></ViewingPreviewProvider>);
  expect(getByRole("tab",{name:/Messages/}).getAttribute("aria-selected")).toBe("true");
});

it("does not show preview conversations to guests", ()=>{
  session.profile = {userId:null};
  const {getByText, queryByRole} = render(<ViewingPreviewProvider><Messages/></ViewingPreviewProvider>);
  expect(getByText("Log in to access your conversations and viewings.")).toBeTruthy();
  expect(queryByRole("tab", {name:/Messages/})).toBeNull();
});
