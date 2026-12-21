// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartnerPrivacy, PartnerServices } from "@/app/partners/services";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: { userId: "private-id" } }) }));
const offer = { id: "10000000-0000-4000-8000-000000000001", partner: "Test Movers",
  host: "move.example.test", title: "Local moves", version: 2, service: "removals", disclosure: "affiliate-v1" };
afterEach(() => { cleanup(); rpc.mockReset(); vi.restoreAllMocks(); });

it.each([false,true])("discloses ads before explicit choice, consent=%s", async consent => {
  const url = "https://move.example.test/book" + (consent ? "?kw_ref=" + "a".repeat(64) : "");
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  rpc.mockResolvedValueOnce({ data: [offer] }).mockResolvedValueOnce({ data: url });
  render(<PartnerServices context="housing" />);
  expect(await screen.findByText("Ad · Test Movers · removals")).toBeTruthy();
  expect(screen.getByText(/Payments never affect home rankings/)).toBeTruthy();
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith("list_cribwise_partner_services", { p_context: "housing" });
  fireEvent.click(screen.getByText(consent ? "Agree and visit with referral code" : "Visit without referral code"));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  expect(rpc).toHaveBeenLastCalledWith("open_cribwise_partner_service", { p_offer: offer.id,
    p_context: "housing", p_disclosure: "affiliate-v1", p_consent: consent });
  expect(click.mock.instances[0]).toMatchObject({ href: url, referrerPolicy: "no-referrer" });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("private-id");
});
it("rejects an unexpected destination even if returned by the service", async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(() => {});
  rpc.mockResolvedValueOnce({ data: [offer] }).mockResolvedValueOnce({ data: "https://other.example.test" });
  render(<PartnerServices context="moving" />);
  fireEvent.click(await screen.findByText("Visit without referral code"));
  await screen.findByText(/Offer unavailable/);
  expect(click).not.toHaveBeenCalled();
});
it("withdraws consent and deletes optional feedback independently", async () => {
  rpc.mockResolvedValueOnce({ data: [{ ...offer, expiresAt: "2027-01-01" }] })
    .mockResolvedValue({ data: true });
  render(<PartnerPrivacy />);
  fireEvent.click(await screen.findByText("Withdraw consent"));
  await screen.findByText("Referral permission removed.");
  expect(rpc).toHaveBeenLastCalledWith("withdraw_cribwise_partner_consent", { p_referral: offer.id });
  fireEvent.click(screen.getByText("Delete all partner feedback"));
  await screen.findByText("Partner feedback deleted.");
});
