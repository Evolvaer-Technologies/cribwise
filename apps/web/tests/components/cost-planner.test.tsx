// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CostPlanner } from "@/app/my-comparisons/[id]/cost-planner";
import { comparison } from "../fixtures";

afterEach(cleanup);

it("uses exact weekly pence and avoids comparing contracts of different lengths", () => {
  render(<CostPlanner options={comparison.options} />);
  expect(screen.getByText("£142.00 per week")).toBeTruthy();
  expect(screen.getByText("Add a bills estimate")).toBeTruthy();
  const bills = screen.getAllByLabelText(/Extra bills/)[1];
  fireEvent.change(bills, { target: { value: "18.01" } });
  fireEvent.change(screen.getByLabelText(/Weekly limit/), { target: { value: "146" } });
  expect(screen.getByText("£0.01 over your weekly limit")).toBeTruthy();
  expect(screen.getByText("Weekly difference · £4.01")).toBeTruthy();
  fireEvent.click(screen.getByText("Full contract"));
  expect(screen.getByText("£6,424.44 over 44 weeks")).toBeTruthy();
  expect(screen.queryByText(/Contract difference/)).toBeNull();
  expect(screen.getByText("£0.01 over your weekly limit")).toBeTruthy();
});

it("keeps zero distinct from blank, invalid and unknown amounts", () => {
  render(<CostPlanner options={[{ ...comparison.options[1], contractWeeks: null }]} />);
  const bills = screen.getByLabelText(/Extra bills/);
  fireEvent.change(bills, { target: { value: "0.001" } });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByText("£128.00 per week")).toBeNull();
  fireEvent.change(bills, { target: { value: "0" } });
  expect(screen.getByText("£128.00 per week")).toBeTruthy();
  fireEvent.click(screen.getByText("Full contract"));
  expect(screen.getByText("Contract length missing")).toBeTruthy();
});
