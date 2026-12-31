// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ListingVerification } from "@/app/profile/listing-verification";
import { supported, publicHttps } from "@/app/profile/verification-listings";
import { claimSummary } from "@/app/account/claim-summary";

const { rpc, getSession, catalogue } = vi.hoisted(() => ({ rpc: vi.fn(), getSession: vi.fn(), catalogue: vi.fn() }));
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc, auth: { getSession } } }));
vi.mock("@/app/profile/verification-listings", async importOriginal => ({
  ...await importOriginal<typeof import("@/app/profile/verification-listings")>(), publishedListings: catalogue,
}));
const listing = { id: "12345678-1234-1234-1234-123456789abc", name: "Test Court", area: "Chester",
  beds: 2, weeks: 44, move: "Sep 2027", source: "OpenRent", published: true, listing_url: "https://example.invalid/home" };
const profile = { role: "landlord", verificationStatus: "unverified", roleRequest: null, claims: [] } as const;
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function show() {
  render(<ListingVerification account="a" profile={profile} claims={claimSummary(profile)} onChange={vi.fn()} />);
}
test("only published non-staging offers with safe source links are selectable", () => {
  expect(supported(listing)).toBe(true);
  expect(supported({ ...listing, published: false })).toBe(false);
  expect(supported({ ...listing, id: "10100000-0000-4000-8000-000000000001" })).toBe(false);
  for (const url of ["javascript:alert(1)", "http://example.invalid", "https://user:secret@example.invalid", "bad"]) {
    expect(publicHttps(url)).toBe(false);
  }
});

test("failed catalogue retries and exact lookup require explicit selection", async () => {
  const user = userEvent.setup();
  catalogue.mockRejectedValueOnce(new Error()).mockResolvedValueOnce([]).mockResolvedValueOnce([listing]);
  show();
  const load = screen.getByRole("button", { name: /Find a published/ });
  await user.click(load);
  expect(await screen.findByRole("alert")).toBeTruthy();
  await user.click(load);
  await user.type(screen.getByRole("searchbox"), listing.id);
  await user.click(screen.getByRole("button", { name: /Check exact/ }));
  expect(catalogue).toHaveBeenLastCalledWith(listing.id);
  expect(screen.getByLabelText("Evidence URL")).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
});

test.each(["changed account", "existing claim", "failed write"])("protects review on %s", async reason => {
  const user = userEvent.setup();
  catalogue.mockResolvedValue([listing]);
  getSession.mockResolvedValue({ data: { session: { user: { id: reason === "changed account" ? "b" : "a" } } } });
  rpc.mockResolvedValueOnce({ data: { ...profile, claims: reason === "existing claim" ?
    [{ listingId: listing.id, status: "pending", reviewedAt: null }] : [] } }).mockRejectedValueOnce(new Error());
  show();
  await user.click(screen.getByRole("button", { name: /Find a published/ }));
  await user.click(screen.getByRole("button", { name: /^Select Test Court/ }));
  const evidence = screen.getByLabelText("Evidence URL");
  await user.type(evidence, "https://example.invalid/?token=private");
  await user.click(screen.getByRole("button", { name: /Review request/ }));
  expect(screen.getByRole("alert").textContent).toContain("public HTTPS");
  await user.clear(evidence);
  await user.type(evidence, "https://example.invalid/proof");
  await user.click(screen.getByRole("button", { name: /Review request/ }));
  expect(rpc).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Request verification" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(rpc.mock.calls.filter(([name]) => name === "cribwise_request_contributor_verification"))
    .toHaveLength(reason === "failed write" ? 1 : 0);
  await user.click(screen.getByRole("button", { name: "Edit evidence" }));
  expect((screen.getByLabelText("Evidence URL") as HTMLInputElement).value).toBe("https://example.invalid/proof");
  await user.click(screen.getByRole("button", { name: "Change listing" }));
  await user.click(screen.getByRole("button", { name: /^Select Test Court/ }));
  expect((screen.getByLabelText("Evidence URL") as HTMLInputElement).value).toBe("");
});

test("more than five similar offers can be reviewed without auto-selection", async () => {
  const user = userEvent.setup();
  catalogue.mockResolvedValue(Array.from({ length: 6 }, (_, i) => ({ ...listing, id: listing.id.slice(0, -1) + i })));
  show();
  await user.click(screen.getByRole("button", { name: /Find a published/ }));
  expect(screen.getAllByRole("button", { name: /^Select Test Court/ })).toHaveLength(5);
  await user.click(screen.getByRole("button", { name: "Show more listings" }));
  expect(screen.getAllByRole("button", { name: /^Select Test Court/ })).toHaveLength(6);
  expect(rpc).not.toHaveBeenCalled();
});
