// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { waterEstimate, waterCosts, type WaterData } from "@evolvaer/contracts";
import { ServiceDetail } from "@/app/houses/services";
import { context, fact } from "./utility-fixtures";
const supplier = {
  name: "Demo supply",
  annualFixed: { currency: "GBP" as const, minorUnits: 3000 },
  annualLitres: 100000,
  pencePerM3: "150",
};
const water: WaterData = {
  ...context,
  region: "Demo",
  water: supplier,
  wastewater: { ...supplier, name: "Demo drainage" },
  payment: "separate",
  meter: "metered",
  meterBasis: "property_confirmed",
};
it("uses both metered services, or the unmetered assessed annual charges", () => {
  expect(waterEstimate(water)?.monthly.minorUnits).toBe(3000);
  expect(waterEstimate({ ...water, meter: "unmetered" })?.annual.minorUnits).toBe(6000);
  expect(waterEstimate({ ...water, wastewater: null })).toBeNull();
  expect(waterCosts(fact("water", water), context.observedAt)).toHaveLength(1);
  expect(waterCosts(fact("water", water), context.expiresAt)).toEqual([]);
});
it("keeps assumptions and reported bills out of the automatic subtotal", () => {
  const regional = {
    ...water,
    meterBasis: "regional_assumption" as const,
    precision: "region" as const,
  };
  const f = fact("water", regional);
  render(<ServiceDetail fact={f} />);
  expect(screen.getByText(/Regional assumption/)).toBeTruthy();
  expect(screen.getByText(/Demo drainage/)).toBeTruthy();
  expect(waterCosts(f, context.observedAt)).toEqual([]);
  const report = { ...water, reportedBill: { period: "month" as const, amount: supplier.annualFixed } };
  expect(waterEstimate(report)?.annual.minorUnits).toBe(36000);
  expect(waterCosts(fact("water", report), context.observedAt)).toEqual([]);
});
