// @vitest-environment jsdom
import { FlatDemoProvider } from "@/app/flat-demo";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SessionProvider } from "@/app/account-session";
import { MyComparisons } from "@/app/my-comparisons/my-comparisons";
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

test("living costs accept zero and pennies but withhold totals for incomplete inputs", () => {
  render(<BudgetBoard />, { wrapper: SessionProvider });
  fireEvent.click(screen.getByText("Adjust living costs"));
  const food = screen.getByLabelText("Food (£/week)");
  const total = () => document.querySelector(".spend-ring")?.textContent;
  expect(total()).toContain("£211");
  for (const value of ["", "-5", "0.123", "not money"]) {
    fireEvent.change(food, { target: { value } });
    expect(total()).toBeUndefined();
    expect(food.getAttribute("aria-invalid")).toBe("true");
  }
  fireEvent.change(food, { target: { value: "0.00" } });
  expect(total()).toContain("£176");
  fireEvent.change(screen.getByLabelText("Other (£/week)"), { target: { value: "5.75" } });
  expect(total()).toContain("£181.75");
  fireEvent.click(screen.getByRole("button", { name: "Reset to example costs" }));
  expect(total()).toContain("£211");
});

test("income estimates distinguish a shortfall from a missed savings goal", () => {
  render(<BudgetBoard />, { wrapper: SessionProvider });
  fireEvent.click(screen.getByText("Income and savings"));
  const pay = screen.getByLabelText("Take-home pay (£)");
  const goal = screen.getByLabelText("Savings goal (£)");
  const result = () => document.querySelector(".income-result")!.textContent;
  expect(result()).toBe("");
  fireEvent.change(pay, { target: { value: "0" } });
  expect(result()).toContain("£211 short per week");
  fireEvent.change(pay, { target: { value: "250.50" } });
  fireEvent.change(goal, { target: { value: "40" } });
  expect(result()).toContain("£39.5");
  expect(result()).toContain("more needed per week");
  fireEvent.change(goal, { target: { value: "-10" } });
  expect(goal.getAttribute("aria-invalid")).toBe("true");
  expect(result()).not.toContain("after saving");
  fireEvent.change(pay, { target: { value: "1.234" } });
  expect(result()).toBe("");
  fireEvent.change(pay, { target: { value: "300" } });
  fireEvent.change(screen.getByLabelText("Food (£/week)"), { target: { value: "" } });
  expect(result()).toContain("Check your living costs");
});

test("home balances share costs, distinguish break-even and hide invalid estimates", () => {
  render(<BudgetBoard />, { wrapper: SessionProvider });
  fireEvent.click(screen.getByText("Income and savings"));
  const change = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change("Take-home pay (£)", "217");
  change("Savings goal (£)", "10");
  const chart = within(screen.getByRole("group", { name: "Compare remaining money" }));
  expect(chart.getByText("Break even")).toBeTruthy();
  expect(chart.getByText("£4 short")).toBeTruthy();
  expect(chart.getByText("£7 left")).toBeTruthy();
  change("Food (£/week)", "36.25");
  expect(chart.getByText("£1.25 short")).toBeTruthy();
  change("Savings goal (£)", "-1");
  expect(screen.queryByRole("group", { name: "Compare remaining money" })).toBeNull();
});

test("shortlist loads external previews only on request and handles a broken image", async () => {
  const photo = "https://example.invalid/room.jpg";
  library.mockReturnValue({ ready: true, work: {}, signedIn: false, comparisons: [{
    ...comparison, options: [{ ...oak, images: [photo] }, { ...mill, images: ["http://example.invalid/other.jpg"] }],
  }] });
  const { container } = render(<MyComparisons />);
  expect(container.querySelector(".shortlist-rows img")).toBeNull();
  await userEvent.click(screen.getByText("Show listing photos"));
  const images = container.querySelectorAll(".shortlist-rows img");
  expect(images).toHaveLength(1);
  expect(images[0].getAttribute("src")).toBe(photo);
  expect(images[0].getAttribute("referrerpolicy")).toBe("no-referrer");
  fireEvent.error(images[0]);
  expect(await screen.findByText("Photo unavailable")).toBeTruthy();
});

test("hidden housemate limits do not affect the shared comparison", () => {
  render(<FlatDemoProvider hideBudget sharedBudget={81}><BudgetBoard /></FlatDemoProvider>,
    { wrapper: SessionProvider });
  const panel = screen.getByRole("region", { name: "Example housemate limits" });
  expect(panel.textContent).toContain("Private");
  expect(panel.textContent).not.toContain("£81");
  expect(panel.textContent).toContain("£125/wk");
  expect(panel.textContent).toContain("of 3 shared budgets fit");
  const choices = within(panel).getByRole("group", { name: "Compare shared budgets" });
  for (const button of within(choices).getAllByRole("button")) {
    expect(button.textContent).toContain("of 3");
  }
  expect(within(panel).getAllByRole("listitem")[0].querySelector("div")).toBeNull();
});
