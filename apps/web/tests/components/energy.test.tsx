// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, it, expect } from "vitest";
import { encodeEpc, type PassportFact } from "@evolvaer/contracts";
import { Facts } from "@/app/houses/passport-view";
afterEach(cleanup);
const value = encodeEpc([
  { number: "0000-0000-0000-0000-0001", lodged: "2011-01-01", grade: "D", score: 0 },
  { number: "0000-0000-0000-0000-0002", lodged: "2010-01-01" },
]);
const fact = {
  value,
  attribute: "epc",
  source: "official",
  verification: "unverified",
  retrievedAt: "2026-01-01",
  freshness: "current",
} as PassportFact;
it("shows expired grades, attribution and unknown values", () => {
  render(<Facts items={[fact]} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(8);
  expect(screen.getByText("D · Recorded").getAttribute("aria-current")).toBe("true");
  expect(screen.getByText("Expired by age")).toBeTruthy();
  expect(screen.getByText(/Score 0/)).toBeTruthy();
  expect(screen.getByText("Earlier certificates")).toBeTruthy();
  expect(screen.getByText(/MHCLG/)).toBeTruthy();
  expect(screen.getByText("Potential rating unavailable")).toBeTruthy();
});
it("does not imply a bare listing rating is official", () => {
  render(<Facts items={[{ ...fact, value: "A", source: "listing" }]} />);
  expect(screen.getByText(/validity unavailable/)).toBeTruthy();
  expect(screen.queryByText(/MHCLG/)).toBeNull();
});
