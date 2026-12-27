// @vitest-environment jsdom
import { afterEach, it, expect } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import {
  councilTaxEstimate,
  encodeCouncilTax,
  type CouncilTaxSnapshot,
  type PassportFact,
} from "@evolvaer/contracts";
import { Facts, PassportSections } from "@/app/houses/passport-view";

afterEach(cleanup);
const record = {
  source: "Synthetic council",
  reference: "Demonstration 26",
  verification: "unverified" as const,
  from: "2026-04-01",
  until: "2027-04-01",
};
const data: CouncilTaxSnapshot = {
  authority: "Demo District",
  precept: "Example parish",
  band: "C",
  jurisdiction: "England",
  year: 2026,
  bandRecord: record,
  charge: { ...record, annual: { currency: "GBP", minorUnits: 180000 } },
};
const fact = {
  attribute: "council_tax",
  source: "official",
  value: encodeCouncilTax(data),
  freshness: "current",
  verification: "unverified",
  retrievedAt: "2026-04-01",
} as PassportFact;

it("starts unknown, shows scenario assumptions and links without persisting household data", () => {
  render(<Facts items={[fact]} />);
  expect(screen.getByText(/Band C/)).toBeTruthy();
  expect(screen.getByText(/Separate cost unknown/)).toBeTruthy();
  const picker = screen.getByRole("combobox", { name: "Explore a household scenario" });
  fireEvent.change(picker, { target: { value: "single" } });
  expect(screen.getByText(/£1,350.00 a year · £112.50/)).toBeTruthy();
  expect(screen.getByText(/council approval/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Check the official band" })).toBeTruthy();
  fireEvent.change(picker, { target: { value: "included" } });
  expect(screen.getByText(/Separate cost £0.00/)).toBeTruthy();
  expect(screen.getByText(/Standard annual charge £1,800/)).toBeTruthy();
});
it("blocks stale scenarios", () => {
  render(<Facts items={[{ ...fact, freshness: "stale" }]} />);
  expect(screen.queryByRole("combobox")).toBeNull();
});
it.each([
  ["single", 135000],
  ["oneCounted", 135000],
  ["allDisregarded", 90000],
  ["students", 0],
  ["standard", 180000],
  ["landlord", 0],
  ["included", 0],
] as const)("models %s only on request", (scenario, expected) => {
  expect(councilTaxEstimate(data, { scenario }).annual?.minorUnits).toBe(expected);
});
it("rejects unreviewed discounts and avoids projecting incomplete data", () => {
  const old = { ...record, from: "2025-04-01", until: "2026-04-01" };
  const previous = { ...data, year: 2025, charge: { ...data.charge!, ...old }, bandRecord: old };
  expect(councilTaxEstimate(previous, { scenario: "single" }).annual).toBeNull();
  expect(councilTaxEstimate(previous, { scenario: "standard" }).annual?.minorUnits).toBe(180000);
  for (const input of [
    null,
    { ...data, charge: null },
    { ...data, bandRecord: { ...record, verification: "disputed" as const } },
    { ...data, bandRecord: { ...record, from: "2026-05-01" } },
  ]) {
    expect(councilTaxEstimate(input, { scenario: "standard" }).annual).toBeNull();
  }
  expect(
    councilTaxEstimate({ ...data, jurisdiction: "Wales", band: "I" }, { scenario: "students" })
      .ruleVersion,
  ).toBe("wls-2026-27-v1");
  expect(() => councilTaxEstimate({ ...data, band: "I" }, { scenario: "standard" })).toThrow();
});
it("retains actual bill instalments independently of average months and allocates household shares", () => {
  const a = "00000000-0000-4000-8000-000000000001",
    b = "00000000-0000-4000-8000-000000000002";
  const bill = {
    source: { recordId: a, revision: 1 },
    instalments: Array.from({ length: 10 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 3 + i, 1)).toISOString().slice(0, 10),
      amount: { currency: "GBP" as const, minorUnits: 18000 },
    })),
  };
  const r = councilTaxEstimate(data, {
    scenario: "standard",
    bill,
    shares: [
      { memberId: a, weight: 1 },
      { memberId: b, weight: 2 },
    ],
  });
  expect(r.monthly?.minorUnits).toBe(15000);
  expect(r.bill).toEqual(bill);
  expect(r.contributions?.map((c) => c.amount.minorUnits)).toEqual([60000, 120000]);
  expect(() => councilTaxEstimate(data, { scenario: "single", bill })).toThrow();
});

it("keeps verification limits visible before opening the section", () => {
  render(<PassportSections facts={[{ ...fact, status: "known" }]} />);
  const preview = screen.getByText("Recorded band C · 2026–2027 · Unverified");
  expect(preview.closest("summary")).toBeTruthy();
  expect(preview.getAttribute("data-warning")).toBe("true");
});
