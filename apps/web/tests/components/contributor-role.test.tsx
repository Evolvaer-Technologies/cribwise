// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContributorRole, contributorProfile, type ContributorProfile } from "@/app/profile/contributor-role";
import { ProfileOverview } from "@/app/profile/profile-overview";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({
  useAccount: () => ({ profile: { userId: "account", preferences: null, preferredAreas: [] } }),
}));
vi.mock("@/app/housing-profiles", () => ({ useHousingProfiles: () => ({ activeProfile: null }) }));
vi.mock("@/app/profile/housing-profile-manager", () => ({ HousingProfileManager: () => null }));
vi.mock("@/app/partners/services", () => ({ PartnerPrivacy: () => null }));
afterEach(() => { cleanup(); rpc.mockReset(); });

const profile: ContributorProfile = { role: "landlord", verificationStatus: "verified", roleRequest: null };

test("requests a different role without changing the displayed role", async () => {
  const updated = { ...profile, roleRequest: { requestedRole: "agent", status: "pending" } } as const;
  const onChange = vi.fn();
  rpc.mockResolvedValue({ data: updated, error: null });
  render(<ContributorRole account="account" profile={profile} onChange={onChange} />);
  expect(screen.getByText(/anonymous posts/)).toBeTruthy();
  expect(screen.getByText(/must be reviewed again/)).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Requested role"), "agent");
  await userEvent.click(screen.getByRole("button", { name: "Request role change" }));
  expect(rpc).toHaveBeenCalledWith("cribwise_request_contributor_role", {
    p_role: "agent", p_expected_account: "account", p_expected_role: "landlord",
  });
  expect(onChange).toHaveBeenCalledWith(updated);
  expect(await screen.findByText("Request submitted for staff review.")).toBeTruthy();
  expect(screen.getByText("landlord")).toBeTruthy();
});

test("pending requests cannot be replaced and failures are visible", async () => {
  const view = render(<ContributorRole account="account" profile={{
    ...profile, roleRequest: { requestedRole: "agent", status: "pending" },
  }} onChange={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Request role change" })).toBeNull();
  expect(screen.getByText(/agent — pending/)).toBeTruthy();
  view.rerender(<ContributorRole account="account" profile={profile} onChange={vi.fn()} />);
  rpc.mockResolvedValue({ data: null, error: { message: "private details" } });
  await userEvent.selectOptions(screen.getByLabelText("Requested role"), "renter");
  await userEvent.click(screen.getByRole("button", { name: "Request role change" }));
  expect(await screen.findByText(/Unable to submit/)).toBeTruthy();
  expect(screen.queryByText("private details")).toBeNull();
});

test("rejects incomplete or malformed profile responses", () => {
  expect(contributorProfile({ ...profile, roleRequest: { requestedRole: "other", status: "pending" } })).toBeUndefined();
  expect(contributorProfile({ role: "agent", verificationStatus: "verified" })).toBeUndefined();
  expect(contributorProfile(profile)).toEqual(profile);
});

test("profile loads and updates the pending role request", async () => {
  const pending = { ...profile, roleRequest: { requestedRole: "agent", status: "pending" } } as const;
  rpc.mockResolvedValueOnce({ data: profile, error: null }).mockResolvedValueOnce({ data: pending, error: null });
  render(<ProfileOverview editBudget={false} />);
  const select = await screen.findByLabelText("Requested role");
  await userEvent.selectOptions(select, "agent");
  await userEvent.click(screen.getByRole("button", { name: "Request role change" }));
  expect(await screen.findByText(/agent — pending/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Request role change" })).toBeNull();
});

test("profile reports a failed role lookup", async () => {
  rpc.mockRejectedValueOnce(new Error("network"));
  render(<ProfileOverview editBudget={false} />);
  expect(await screen.findByText("Community role information is temporarily unavailable.")).toBeTruthy();
});

test("business preview clears on role change and never submits verification evidence", async () => {
  const { Experience } = await import("@/app/account/role");
  rpc.mockResolvedValueOnce({data:{...profile,claims:[]},error:null});
  const view=render(<Experience.Provider value="landlord"><ProfileOverview editBudget={false}/></Experience.Provider>);
  await screen.findByText("Listing claims");
  await userEvent.click(screen.getByText("Edit preview"));
  await userEvent.type(screen.getByLabelText("Trading name"),"Private example");
  expect(screen.getByText("Private example")).toBeTruthy();
  view.rerender(<Experience.Provider value="agent"><ProfileOverview editBudget={false}/></Experience.Provider>);
  expect(screen.queryByText("Private example")).toBeNull();
  expect((screen.getByLabelText("Agency name") as HTMLInputElement).value).toBe("");
  expect(rpc).toHaveBeenCalledTimes(1);
});
