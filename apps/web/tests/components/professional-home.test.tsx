// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ProfessionalHome } from "@/app/account/professional-home";
import { Experience } from "@/app/account/role";
import { PrimaryLinks } from "@/app/primary-links";
import { MobileNav } from "@/app/mobile-nav";

vi.mock("@/app/account-session", () => ({
  useAccount: () => ({ profile: { userId: "professional" } }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/app/pulse-studio/service", () => ({ studioEnabled: false }));
vi.mock("@/app/viewings/model", () => ({ previewEnabled: false }));

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

const dashboard = {
  verification: "unverified" as const,
  claims: { total: 0, pending: 0, verified: 0, rejected: 0, revoked: 0 },
  records: [],
};

test.each(["landlord", "agent"] as const)("%s workspace describes unavailable publishing accurately", role => {
  const { rerender } = render(<ProfessionalHome role={role} setup dashboard={dashboard} passports={false} />);
  expect(screen.getByRole("heading", { name: `Welcome to your ${role} workspace.` })).toBeTruthy();
  expect(screen.getByText(/Listing publication and live enquiries are unavailable/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Continue to workspace →" }).getAttribute("href")).toBe("/");

  rerender(<ProfessionalHome role={role} setup={false} dashboard={dashboard} passports={false} />);
  expect(screen.getByRole("heading", { name: role==="agent" ? "Agent dashboard" : "Landlord dashboard" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Listing claims" })).toBeTruthy();
  expect(screen.getByRole("navigation",{name:"Property tools"}).querySelector('a[href="/messages"]')).toBeTruthy();
  expect(screen.getByText(/No claims yet/)).toBeTruthy();
  expect(screen.queryByRole("link",{name:/Viewings/})).toBeNull();
  expect(screen.getByText(/not an identity-verification badge/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Browse advertised homes/ }).getAttribute("href")).toBe("/houses");
  expect(screen.queryByRole("link", { name: /Create listing/ })).toBeNull();
});

test.each(["landlord", "agent"] as const)("%s navigation distinguishes browsing from owned listings", role => {
  render(<Experience.Provider value={role}>
    <nav aria-label="Primary"><PrimaryLinks signedIn /></nav><MobileNav />
  </Experience.Provider>);
  expect(within(screen.getByLabelText("Primary")).getByRole("link", { name: "Browse homes" }).getAttribute("href")).toBe("/houses");
  const quick = within(screen.getByLabelText("Quick navigation"));
  expect(quick.getByRole("link", { name: "Browse" }).getAttribute("href")).toBe("/houses");
  expect(quick.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe("/profile");
  expect(quick.queryByRole("link", { name: "Messages" })).toBeNull();
});

test("the listing preparation preview is explicitly gated", () => {
  vi.stubEnv("NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED", "false");
  const view = render(<ProfessionalHome role="landlord" setup={false} dashboard={dashboard} passports={false} />);
  expect(screen.queryByRole("link", { name: /Prepare listing/ })).toBeNull();
  vi.stubEnv("NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED", "true");
  view.rerender(<ProfessionalHome role="landlord" setup={false} dashboard={dashboard} passports={false} />);
  expect(screen.getByRole("link", { name: /Prepare listing · Preview/ }).getAttribute("href")).toBe("/professional-listings/new");
});

test.each(["landlord","agent"] as const)("%s welcome separates existing claims from unpublished drafts", role => {
  vi.stubEnv("NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED","true");
  render(<ProfessionalHome role={role} setup dashboard={dashboard} passports={false}/>);
  const agency = screen.queryByRole("link",{name:/Preview your agency/});
  if (role==="agent") expect(agency?.getAttribute("href")).toBe("/profile#business-profile");
  else expect(agency).toBeNull();
  const claim = screen.getByRole("link",{name:/Find an existing listing/});
  expect(claim.getAttribute("href")).toBe("/profile#verification-title");
  expect(claim.textContent).toContain(role==="agent" ? "you represent" : "you let");
  expect(screen.getByRole("link",{name:/Prepare a draft/}).getAttribute("href")).toBe("/professional-listings/new");
});

test.each([
  [null, "Check claim history"],
  [{...dashboard.claims,pending:1,total:1}, "Review pending request"],
  [{...dashboard.claims,revoked:1,total:1}, "View review status"],
] as const)("welcome avoids a new claim prompt for %j", (claims,label) => {
  vi.stubEnv("NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED","false");
  render(<ProfessionalHome role="landlord" setup dashboard={{...dashboard,claims}} passports={false}/>);
  expect(screen.getByRole("link",{name:new RegExp(label)})).toBeTruthy();
  expect(screen.queryByRole("link",{name:/Find an existing listing|Prepare a draft/})).toBeNull();
});
