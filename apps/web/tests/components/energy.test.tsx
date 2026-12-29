// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, it, expect } from "vitest";
import { encodeEpc, type PassportFact } from "@evolvaer/contracts";
import { Facts, PassportSections } from "@/app/houses/passport-view";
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

it("keeps verification limits visible before opening the section", () => {
  render(<PassportSections facts={[{ ...fact, status: "known" }]} />);
  const preview = screen.getByText("EPC D · Expired by age · Unverified");
  expect(preview.closest("summary")).toBeTruthy();
  expect(preview.getAttribute("data-warning")).toBe("true");
});

it("only highlights a current independently verified grade with stated validity", () => {
  const current = { ...fact, status: "known", verification: "independently_verified",
    value: encodeEpc([{ number: "0000-0000-0000-0000-0003", lodged: "2025-01-01",
      expires: "2035-01-01", grade: "B" }]) } as PassportFact;
  const view = render(<PassportSections facts={[current]} />);
  const highlighted = () => view.container.querySelector('.pp-grade-strip [data-active="true"]');
  expect(highlighted()?.textContent).toBe("B");
  view.rerender(<PassportSections facts={[{ ...current, verification: "disputed" }]} />);
  expect(highlighted()).toBeNull();
  view.rerender(<PassportSections facts={[]} />);
  expect(highlighted()).toBeNull();
});
