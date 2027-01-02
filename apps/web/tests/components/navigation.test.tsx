// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MobileNav } from "@/app/mobile-nav";
import { Messages } from "@/app/messages/messages";
import { SiteFooter, SiteHeader } from "@/app/site-frame";

const session = vi.hoisted(() => ({ profile: null as { userId: string | null } | null }));
const navigation = vi.hoisted(() => ({ path: "/houses/demo-mill" }));
vi.mock("@/app/account-session", () => ({ useAccount: () => session }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.path }));

afterEach(() => {
  cleanup();
  session.profile = null;
  navigation.path = "/houses/demo-mill";
  vi.unstubAllEnvs();
});

function Navigation() {
  return <><SiteHeader /><MobileNav /><SiteFooter /></>;
}

it.each([true, false])("updates account links as the session changes, Living enabled=%s", enabled => {
  vi.stubEnv("NEXT_PUBLIC_LIVING_ENABLED", String(enabled));
  const { container, rerender } = render(<Navigation />);
  const quick = () => Array.from(screen.getByLabelText("Quick navigation").querySelectorAll("a"), a => a.textContent);
  const privateLinks = () => container.querySelectorAll(
    '#cw-nav a[href="/messages"],a[href="/saved"],a[href="/my-comparisons"],a[href="/profile"],a[href^="/groups"],a[href="/notifications"],a[href="/my-home"]'
  );
  expect(privateLinks()).toHaveLength(0);
  expect(container.querySelector('.cw-header a[href="/messages"]')?.classList.contains("cw-messages-guest")).toBe(true);
  expect(container.querySelector('.mobile-nav a[href="/messages"]')).toBeNull();
  session.profile = { userId: "member" };
  rerender(<Navigation />);
  expect(container.querySelector('.cw-header a[href="/messages"]')?.classList.contains("cw-messages-guest")).toBe(false);
  expect(quick()).toEqual(["Homes", "Compare", "Community", enabled ? "My Home" : "Budget", "Profile"]);
  expect(container.querySelector('.mobile-nav a[href="/profile"]')).toBeTruthy();
  expect(container.querySelector('.mobile-nav a[href="/messages"]')).toBeNull();
  expect(container.querySelector(".mobile-nav [aria-current]")?.textContent).toBe("Homes");
  for (const href of ["/saved", "/my-comparisons", "/profile", "/groups", "/groups?private=1", "/notifications"]) {
    expect(container.querySelector(`#cw-nav a[href="${href}"]`)).toBeTruthy();
  }
  expect(!!container.querySelector('#cw-nav a[href="/my-home"]')).toBe(enabled);
  expect(container.querySelector('footer a[href="/saved"]')).toBeTruthy();
  session.profile = { userId: null };
  rerender(<Navigation />);
  expect(privateLinks()).toHaveLength(0);
  expect(quick()).toEqual(["Home", "Homes", "Compare", "Community", "Budget"]);
});

it("marks Profile as the current mobile destination", () => {
  session.profile = {userId:"member"};
  navigation.path = "/profile";
  const {container} = render(<Navigation/>);
  expect(container.querySelector('.mobile-nav a[href="/profile"]')?.getAttribute("aria-current")).toBe("page");
});

it("keeps the signed-in Messages shortcuts available when previews are disabled", ()=>{
  session.profile = {userId:"member"};
  const {container} = render(<Navigation/>);
  for (const selector of [".cw-messages", "#cw-nav a"]) {
    expect(container.querySelector(selector+'[href="/messages"]')?.textContent).toContain("Messages");
  }
  expect(container.querySelector('.mobile-nav a[href="/messages"]')).toBeNull();
});

it("explains unavailable messaging without rendering example threads", ()=>{
  session.profile = {userId:"member"};
  render(<Messages/>);
  expect(screen.getByText(/viewing requests are unavailable/)).toBeTruthy();
  expect(screen.queryByRole("log")).toBeNull();
});

it("asks guests to sign in before accessing messages", ()=>{
  session.profile = {userId:null};
  render(<Messages/>);
  expect(screen.getByText("Log in to access your conversations and viewings.")).toBeTruthy();
  expect(screen.getByRole("link", {name:"Log in"}).getAttribute("href")).toBe("/login");
  expect(screen.queryByRole("log")).toBeNull();
});
