// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MobileNav } from "@/app/mobile-nav";
import { PrimaryLinks } from "@/app/primary-links";
import { Experience } from "@/app/account/role";

const session = vi.hoisted(() => ({ profile: null as { userId: string } | null }));
vi.mock("@/app/account-session", () => ({ useAccount: () => session }));
vi.mock("@/app/viewings/model", () => ({ previewEnabled: true }));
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
  expect(container.querySelectorAll('a[href="/viewings"]')).toHaveLength(0);
  expect(tabs()).toHaveLength(5);
  session.profile = { userId: "member" };
  rerender(menus());
  expect(container.querySelectorAll('a[href="/viewings"][aria-current="page"]')).toHaveLength(2);
  expect(tabs()).toEqual(role === "renter"
    ? ["Homes", "Pulse", "Compare", "Community", "Inbox"]
    : ["Home", "Homes", "Pulse", "Inbox", "Profile"]);
  session.profile = null;
  rerender(menus());
  expect(container.querySelectorAll('a[href="/viewings"]')).toHaveLength(0);
});
