// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SessionProvider } from "@/app/account-session";
import { HouseFeed } from "@/app/houses/house-feed";
import type { Listing } from "@/app/houses/catalog";
import type { Feed } from "@/lib/server/listings";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
afterEach(cleanup);

const listings: Listing[] = [
  { origin: "published_listing", id: "d2d01f54-ab39-43d0-854e-b04097a5d018", name: "Verified home",
    area: "Manchester", rent: 120, bills: 0, weeks: 51, deposit: null, commute: "10 min walk",
    beds: 1, garden: true, move: "Now", source: "Amber", image: 0, verifiedContributor: true },
  { origin: "published_listing", id: "d2d01f54-ab39-43d0-854e-b04097a5d019", name: "Other home",
    area: "Manchester", rent: 130, bills: 0, weeks: 51, deposit: null, commute: "10 min walk",
    beds: 1, garden: true, move: "Now", source: "Amber", image: 0, verifiedContributor: false },
];
const available: Feed = { mode: "published", verification: "available", listings };
const unavailable: Feed = { mode: "published", verification: "unavailable", listings };

test("verification filter selects verified homes and clears when status becomes unavailable", async () => {
  const view = render(<HouseFeed where="" demoSelected={false} feed={available} />, { wrapper: SessionProvider });
  const button = screen.getByRole("button", { name: "Reviewed listing claim" });
  const results = screen.getByRole("region", { name: "House results" });
  expect(within(results).getByRole("heading", { name: "Verified home" })).toBeTruthy();
  expect(within(results).getByRole("heading", { name: "Other home" })).toBeTruthy();
  await userEvent.click(button);
  const gardenButton = screen.getByRole("button", { name: "Garden" });
  await userEvent.click(gardenButton);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(within(results).queryByRole("heading", { name: "Other home" })).toBeNull();
  expect(within(results).getByText("Reviewed listing claim · Not publisher identity verification")).toBeTruthy();

  view.rerender(<HouseFeed where="" demoSelected={false} feed={unavailable} />);
  expect(button.hasAttribute("disabled")).toBe(true);
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(gardenButton.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText(/filtering is temporarily unavailable/)).toBeTruthy();
  expect(within(results).getByRole("heading", { name: "Other home" })).toBeTruthy();
  expect(within(results).queryByText("Reviewed listing claim · Not publisher identity verification")).toBeNull();

  view.rerender(<HouseFeed where="" demoSelected={false} feed={available} />);
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(within(results).getByRole("heading", { name: "Other home" })).toBeTruthy();
});

test("example homes cannot be filtered as verified", () => {
  render(<HouseFeed where="" demoSelected feed={{ mode: "sample", listings: [] }} />, { wrapper: SessionProvider });
  expect(screen.getByRole("button", { name: "Reviewed listing claim" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByText("Verification is not available for example homes.")).toBeTruthy();
});
