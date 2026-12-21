// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SessionProvider } from "@/app/account-session";
import { ComparisonTable } from "@/app/my-comparisons/comparison-table";
import { LocalComparisonView } from "@/app/my-comparisons/[id]/local-comparison-view";
import { ComparisonInsight, type Focus } from "@/app/compare/comparison-insight";
import { BudgetBoard } from "@/app/budget/budget-board";
import { HouseFeed } from "@/app/houses/house-feed";
import { ThemeSwitch } from "@/app/theme-switch";
import { ListingEntry } from "@/app/listing-entry";
import { comparison, oak, mill, url } from "../fixtures";

const { push, library } = vi.hoisted(() => ({ push: vi.fn(), library: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/app/library", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/app/library")>();
  return { ...original, useLibrary: () => library() ?? original.useLibrary() };
});
afterEach(() => {
  cleanup();
  library.mockReset();
  push.mockReset();
  document.documentElement.removeAttribute("data-theme");
});

test("listing card toggles a guest bookmark", async () => {
  render(<HouseFeed where="Manchester" demoSelected feed={{ mode: "sample", listings: [] }} />, {
    wrapper: SessionProvider,
  });
  const save = screen.getByRole("button", { name: "Save Oak House" });
  await userEvent.click(save);
  expect(save.getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(save);
  expect(save.getAttribute("aria-pressed")).toBe("false");
});

test("listing entry rejects unsafe schemes and routes valid links", async () => {
  const user = userEvent.setup();
  render(<ListingEntry />, { wrapper: SessionProvider });
  const input = screen.getByLabelText("Public listing link");
  await user.type(input, "file:///tmp/room{Enter}");
  expect(screen.getByRole("alert").textContent).toContain("public listing");
  expect(push).not.toHaveBeenCalled();
  await user.clear(input);
  await user.type(input, url + "{Enter}");
  expect(push).toHaveBeenCalledWith("/create");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("private table distinguishes unknown deposit from known spend", () => {
  render(<ComparisonTable comparison={comparison} />);
  const table = within(screen.getByRole("table", { name: "Costs for Two homes" }));
  expect(table.getByRole("row", { name: /Deposit/ }).textContent).toBe("DepositUnknown£600");
  expect(table.getByRole("row", { name: /Total rent/ }).textContent).toBe("Total rent£7,242£5,632");
  expect(table.getByRole("row", { name: /Bills/ }).textContent).toBe("BillsIncludedUnknown");
});

test("budget includes exact weekly limit and counts extra bills", () => {
  render(<BudgetBoard />, { wrapper: SessionProvider });
  const slider = screen.getByRole("slider");
  for (const [value, count] of [
    [141, 1],
    [142, 2],
    [145, 2],
    [146, 3],
  ]) {
    fireEvent.change(slider, { target: { value } });
    expect(screen.getByText(count + " of 3 homes within budget")).toBeTruthy();
  }
});

test("loading precedes unavailable comparison", () => {
  library.mockReturnValue({ ready: false, comparisons: [] });
  const view = render(<LocalComparisonView id="missing" />, { wrapper: SessionProvider });
  expect(screen.getByText(/Loading comparison/)).toBeTruthy();
  library.mockReturnValue({ ready: true, comparisons: [] });
  view.rerender(<LocalComparisonView id="missing" />);
  expect(screen.getByText("Comparison unavailable")).toBeTruthy();
});

test.each([
  ["walk", 24, "12 minutes shorter by the same mode"],
  ["walk", 12, "take 12 minutes by the same mode"],
  ["transit", 24, "different or unknown travel modes"],
  ["walk", null, "journey time"],
] as const)("journey %s %s", (commuteMode, commuteMinutes, expected) => {
  const [a, b] = comparison.options;
  library.mockReturnValue({
    ready: true,
    comparisons: [{ ...comparison, options: [a, { ...b, commuteMode, commuteMinutes }] }],
  });
  render(<LocalComparisonView id="fixture" />, { wrapper: SessionProvider });
  expect(screen.getByRole("region", { name: "Comparison summary" }).textContent).toContain(expected);
});

test("comparison dashboard labels unavailable dimensions instead of inferring them", () => {
  library.mockReturnValue({ ready: true, comparisons: [comparison], signedIn: false });
  render(<LocalComparisonView id="fixture" />, { wrapper: SessionProvider });
  expect(screen.getByRole("heading", { name: "Comparison perspectives" })).toBeTruthy();
  expect(screen.getByText(/No energy certificate is linked/)).toBeTruthy();
  expect(screen.getByText(/No canonical property identity is attached/)).toBeTruthy();
  expect(screen.getByText(/Rent-baseline agreement:/)).toBeTruthy();
});

test("scenario inputs affect hypothetical per-person estimates without changing saved comparison facts", async () => {
  library.mockReturnValue({ ready: true, comparisons: [comparison], signedIn: false });
  render(<LocalComparisonView id="fixture" />, { wrapper: SessionProvider });
  await userEvent.click(screen.getByText("Simulate hypothetical changes"));
  fireEvent.change(screen.getByLabelText("Weekly utilities for Oak House"), { target: { value: "20" } });
  fireEvent.change(screen.getByLabelText("Household size for Oak House"), { target: { value: "2" } });
  expect(screen.getByText(/Hypothetical cost per person: £81(?:\.00)?\/week/)).toBeTruthy();
  expect(screen.getByRole("table").textContent).toContain("£7,242");
  expect(screen.getByText(/Scenario assumptions never replace saved listing facts/)).toBeTruthy();
});

test("comparison report withholds costs until explicitly authorized", async () => {
  library.mockReturnValue({ ready: true, comparisons: [comparison], signedIn: false });
  render(<LocalComparisonView id="fixture" />, { wrapper: SessionProvider });
  await userEvent.click(screen.getByText("Preview report"));
  const report = screen.getByRole("region", { name: "Accessible comparison report" });
  expect(report.querySelector(".printable-report")?.textContent).toContain("Weekly rent: withheld by default");
  await userEvent.click(screen.getByLabelText(/Include saved price details/));
  expect(report.querySelector(".printable-report")?.textContent).toContain("Weekly rent: £142");
});

test("saving a comparison snapshot persists profile and calculation versions", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  library.mockReturnValue({ ready: true, comparisons: [comparison], signedIn: false, save });
  const view = render(<LocalComparisonView id="fixture" />, { wrapper: SessionProvider });
  await userEvent.click(screen.getByRole("button", { name: "Save current snapshot" }));
  await screen.findByText("Historical snapshot saved to this private comparison.");
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const saved = save.mock.calls[0][0];
  expect(saved.history[0]).toMatchObject({
    engineVersion: "comparison-decision-v1",
    normalisationVersion: "housing-normalisation-v1",
    scenario: { version: "comparison-scenario-v1" },
  });
  library.mockReturnValue({ ready: true, comparisons: [saved], signedIn: false, save });
  view.rerender(<LocalComparisonView id="fixture" />);
  await userEvent.click(screen.getByText(/Historical ·/));
  expect(screen.getByText(/This is a historical result, not a current recommendation/)).toBeTruthy();
});

function insight(focus: Focus, houses = [oak, mill]) {
  render(
    <ComparisonInsight
      houses={houses}
      weekly={focus === "weekly"}
      focus={focus}
      enabled={false}
      onSelect={vi.fn()}
    />,
    { wrapper: SessionProvider },
  );
}
test.each([
  ["weekly", "Oak House costs the least"],
  ["contract", "The Mill costs the least"],
  ["bills", "Bills included at Oak House"],
] as const)("rank by %s", (focus, title) => {
  insight(focus);
  expect(screen.getByRole("heading", { name: title })).toBeTruthy();
});
test("equal totals report both winners", () => {
  insight("weekly", [oak, { ...mill, rent: 124 }]);
  expect(screen.getByText("Oak House and The Mill tie at £142 per week")).toBeTruthy();
});
test("missing deposit is never the cheapest", () => {
  insight("deposit", [{ ...oak, deposit: null }, mill]);
  expect(screen.getByText("The Mill has the lowest known deposit")).toBeTruthy();
  expect(screen.getByText(/Deposit unknown for Oak House/)).toBeTruthy();
});
test("no known deposits", () => {
  insight(
    "deposit",
    [oak, mill].map((h) => ({ ...h, deposit: null })),
  );
  expect(screen.getByText("No deposits listed")).toBeTruthy();
});
test("weekly cap restricts contract winner", () => {
  insight("contract");
  const cap = screen.getByLabelText(/Weekly limit/);
  fireEvent.change(cap, { target: { value: 142 } });
  expect(screen.getByText("Oak House fits your limit")).toBeTruthy();
  fireEvent.change(cap, { target: { value: 141 } });
  expect(screen.getByText("No homes fit this weekly limit")).toBeTruthy();
});
test("switching back to System removes override", async () => {
  render(<ThemeSwitch />);
  for (const mode of ["Dark", "Light", "System"]) {
    await userEvent.click(screen.getByRole("button", { name: /Appearance, currently/ }));
    await userEvent.click(screen.getByText(mode));
    expect(document.documentElement.dataset.theme).toBe(
      mode === "System" ? undefined : mode.toLowerCase(),
    );
  }
});
