// @vitest-environment jsdom
import { it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContributionPlanner } from "@/app/contribution-planner";
const homes = [
  { name: "A", rent: 120, bills: 0, perPerson: true },
  { name: "B", rent: 150, bills: 0, perPerson: true },
];
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
it("defaults off", () => {
  vi.stubEnv("NEXT_PUBLIC_TRUE_COST_ENABLED", "");
  render(<ContributionPlanner homes={homes} />);
  expect(screen.queryByText(/Explore housing/)).toBeNull();
});
it("compares annualised charges and clears private amounts on close", async () => {
  vi.stubEnv("NEXT_PUBLIC_TRUE_COST_ENABLED", "true");
  const user = userEvent.setup();
  render(<ContributionPlanner homes={homes} />);
  const toggle = screen.getByText(/Explore housing/);
  await user.click(toggle);
  await screen.findByLabelText(/Monthly take-home/);
  const enter = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  enter(/Other monthly/, "0");
  enter(/Monthly take-home/, "2000");
  enter(/Monthly commitments/, "100");
  enter(/Monthly savings/, "200");
  expect(screen.getByRole("status").textContent).toContain("£1,180.00");
  expect(screen.getByText("Incomplete costs")).toBeTruthy();
  enter(/Housing estimate for/, "1");
  enter(/Other monthly/, "0");
  expect(screen.getByRole("status").textContent).toContain("-£130.00");
  await user.click(screen.getByRole("button", { name: "Annual" }));
  expect(screen.getByText("-£1,560.00 · Lower")).toBeTruthy();
  enter(/Housing price basis/, "property");
  expect(screen.getByText("Different price basis")).toBeTruthy();
  expect(screen.queryByText(/Lower/)).toBeNull();
  enter(/Housing price basis/, "person");
  enter(/Housing estimate for/, "0");
  expect(screen.getByText("+£1,560.00 · Higher")).toBeTruthy();
  enter(/Weekly rent/, "150");
  expect(screen.getByText("Same cost")).toBeTruthy();
  await user.click(toggle);
  await vi.waitFor(() => expect(screen.queryByLabelText(/Monthly take-home/)).toBeNull());
  await user.click(toggle);
  expect(((await screen.findByLabelText(/Monthly take-home/)) as HTMLInputElement).value).toBe("");
});

it("keeps upfront cash separate from a monthly shortfall", async () => {
  vi.stubEnv("NEXT_PUBLIC_TRUE_COST_ENABLED", "true");
  render(<ContributionPlanner homes={homes} />);
  await userEvent.click(screen.getByText(/Explore housing/));
  await userEvent.click(await screen.findByText("Plan move-in costs"));
  const enter = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  enter(/Other monthly/, "0");
  enter(/Monthly take-home/, "500");
  enter(/Monthly commitments/, "0");
  enter(/Monthly savings/, "0");
  enter(/Rent due/, "450.01");
  enter(/Refundable deposit/, "500.02");
  expect(screen.queryByText(/Cash needed/)).toBeNull();
  expect(screen.getByText("Still needed · Other upfront costs")).toBeTruthy();
  enter(/Other upfront/, "0");
  expect(screen.getByText("Excluding deposit").nextElementSibling?.textContent).toBe("£450.01");
  expect(screen.getByText("Cash needed by move-in · £950.03")).toBeTruthy();
  expect(screen.getByText("52.6%")).toBeTruthy();
  expect(screen.getByText(/Includes a refundable deposit of £500.02/)).toBeTruthy();
  expect(screen.getByText("Monthly shortfall after savings")).toBeTruthy();
  expect(screen.getByText("£20.00")).toBeTruthy();
  expect(screen.getByText(/104.00%/)).toBeTruthy();
  enter(/Refundable deposit/, "-1");
  expect(screen.getByText(/Check upfront amounts/)).toBeTruthy();
  expect(screen.queryByText("Excluding deposit")).toBeNull();
  enter(/Refundable deposit/, "0");
  enter(/Rent due/, "0");
  expect(screen.getByText("Cash needed by move-in · £0.00")).toBeTruthy();
  expect(document.querySelector(".move-ring")).toBeNull();
  expect(screen.queryByText(/Includes a refundable deposit/)).toBeNull();
  expect(screen.getByText("£20.00")).toBeTruthy();
});

it("shows only affordable savings and keeps missing amounts unknown", async () => {
  vi.stubEnv("NEXT_PUBLIC_TRUE_COST_ENABLED", "true");
  render(<ContributionPlanner homes={homes} />);
  await userEvent.click(screen.getByText(/Explore housing/));
  await screen.findByLabelText(/Monthly take-home/);
  const enter = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  enter(/Other monthly/, "0");
  enter(/Monthly take-home/, "800.05");
  enter(/Monthly savings/, "200");
  expect(screen.queryByText("Savings goal fits")).toBeNull();
  expect(screen.getByText("Incomplete")).toBeTruthy();
  expect(screen.queryByLabelText("Savings projection")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "No commitments" }));
  expect(screen.getAllByText("£1,200.00", { selector: "b" })).toHaveLength(2);
  enter(/Monthly commitments/, "100");
  expect(screen.getByText("£1,080.30")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "12 months" }));
  expect(screen.getByText("£2,160.60")).toBeTruthy();
  expect(screen.getByText("£180.05 of £200.00")).toBeTruthy();
  enter(/Adjust savings goal/, "150");
  expect(screen.getByText("Savings goal fits")).toBeTruthy();
  expect(screen.getByText("£30.05")).toBeTruthy();
  enter(/Adjust take-home pay/, "100");
  expect(screen.getByText("£0.00 of £150.00")).toBeTruthy();
  enter(/Monthly savings/, "0");
  expect(screen.queryByLabelText("Savings projection")).toBeNull();
  enter(/Monthly savings/, "");
  expect(screen.queryByLabelText("Adjust savings goal")).toBeNull();
  expect(screen.getByText("Incomplete")).toBeTruthy();
});
