// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { commerceContractVersion } from "@evolvaer/contracts";
import { PricingPage } from "@/app/pricing/pricing-page";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: { userId: "test" } }) }));
afterEach(() => { cleanup(); rpc.mockReset(); });

it("filters billing options without transferring terms acceptance or including business plans", async () => {
  const product = {
    contractVersion: commerceContractVersion, id: crypto.randomUUID(),
    key: "example", name: "Example", description: "Test product",
    prices: ["one_time", "month"].map(billingInterval => ({
      id: crypto.randomUUID(), amountMinor: 1250, currency: "GBP", billingInterval,
      intervalCount: 1, termsVersion: "test", terms: billingInterval + " terms",
    })),
  };
  rpc.mockResolvedValue({ data: [product, { ...product, id: crypto.randomUUID(), key: "business_relocation", name: "Business" }] });
  render(<PricingPage />);
  fireEvent.click(await screen.findByRole("button", { name: "One-off" }));
  expect(screen.queryByText("Business")).toBeNull();
  expect(screen.queryByText("month terms")).toBeNull();
  const checkout = () => screen.getByRole<HTMLButtonElement>("button", { name: "Continue to secure checkout" });
  expect(checkout().disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(checkout().disabled).toBe(false);
  fireEvent.click(screen.getByText("Recurring"));
  expect(screen.getByText("month terms")).toBeTruthy();
  expect(screen.queryByText("one_time terms")).toBeNull();
  expect(checkout().disabled).toBe(true);
  expect(rpc).toHaveBeenCalledOnce();
});

it("recovers from a failed catalogue request without inventing offers", async () => {
  rpc.mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce({ data: [] });
  render(<PricingPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry plans" }));
  await screen.findByText("No plans are available for purchase right now.");
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("keeps acceptance separate when switching business accounts", async () => {
  rpc.mockResolvedValue({ data: [{
    contractVersion: commerceContractVersion, id: crypto.randomUUID(), key: "business_relocation",
    name: "Example business", description: "Test product", prices: [{
      id: crypto.randomUUID(), amountMinor: 1500, currency: "GBP", billingInterval: "year",
      intervalCount: 1, termsVersion: "test", terms: "Example terms",
    }],
  }] });
  const { rerender } = render(<PricingPage organizationId="first" />);
  fireEvent.click(await screen.findByRole("checkbox"));
  rerender(<PricingPage organizationId="second" />);
  expect((await screen.findByRole<HTMLInputElement>("checkbox")).checked).toBe(false);
  expect(screen.queryByRole("navigation", { name: "Compare prices" })).toBeNull();
});
