// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  passportServiceCosts,
  propertyExpensesSchema,
  type PropertyExpenses,
} from "@evolvaer/contracts";
import { AdditionalCosts, ServiceDetail } from "@/app/houses/services";
import { context, fact } from "./utility-fixtures";
const charge: PropertyExpenses["charges"][number] = {
  id: "00000000-0000-4000-8000-000000000508",
  label: "Demo parking",
  category: "parking",
  period: "month",
  amount: { currency: "GBP", minorUnits: 2000 },
  payment: "separate",
  liability: "renter_confirmed",
  includesWater: false,
};
function record(patch: Partial<typeof charge> = {}) {
  return {
    ...fact("recurring_expenses", { ...context, charges: [{ ...charge, ...patch }] }),
    source: "personal" as const,
  };
}
it.each(["parking", "parking_permit", "communal_utilities", "service_charge", "other"] as const)(
  "returns one confirmed recurring expense per %s obligation",
  (category) => {
    const f = record({ category });
    const result = passportServiceCosts([f, f], context.observedAt);
    expect(result.annual?.minorUnits).toBe(24000);
    expect(result.expenses).toHaveLength(1);
    expect(passportServiceCosts([f], context.observedAt, [charge.id]).annual).toBeNull();
  },
);
it("prevents including advertisements, conflicting or unknown charges", () => {
  const f = record();
  for (const item of [
    record({ payment: "included" }),
    record({ liability: "landlord" }),
    record({ amount: null }),
    record({ liability: "unconfirmed" }),
    { ...f, source: "listing" as const },
    { ...f, freshness: "stale" as const },
  ]) {
    expect(passportServiceCosts([item], context.observedAt).annual).toBeNull();
  }
  expect(passportServiceCosts([f, record({ period: "week" })], context.observedAt).conflicts).toEqual([
    charge.id,
  ]);
  expect(propertyExpensesSchema.safeParse({ ...context, charges: [charge, charge] }).success).toBe(
    false,
  );
});
it("excludes water already covered by a communal charge", () => {
  const supplier = { name: "Demo", annualFixed: charge.amount, annualLitres: null, pencePerM3: null };
  const water = fact("water", {
    ...context,
    region: "Demo",
    water: supplier,
    wastewater: supplier,
    meter: "unmetered",
    meterBasis: "property_confirmed",
    payment: "separate",
  });
  const costs = passportServiceCosts(
    [water, record({ includesWater: true, category: "communal_utilities" })],
    context.observedAt,
  );
  expect(costs.annual?.minorUnits).toBe(24000);
});
it("explains uncertainty in the Passport", () => {
  const f = record({ liability: "unconfirmed" });
  render(
    <>
      <ServiceDetail fact={f} />
      <AdditionalCosts facts={[f]} />
    </>,
  );
  expect(screen.getByText(/Advertising a charge/)).toBeTruthy();
  expect(screen.getByText(/need confirmation/)).toBeTruthy();
});
it("retains five distinct obligations within the Passport projection limit", async () => {
  const { encodeExpenses } = await import("@evolvaer/contracts");
  const charges = (
    ["parking", "parking_permit", "communal_utilities", "service_charge", "other"] as const
  ).map((category, i) => ({ ...charge, category, id: charge.id.slice(0, -1) + i }));
  const value = encodeExpenses({ ...context, charges });
  expect(passportServiceCosts([{ ...record(), value }], context.observedAt).expenses).toHaveLength(5);
});

it("does not carry an expense beyond the evidence refresh deadline", () => {
  const f = { ...record(), expiresAt: "2025-01-03T00:00:00Z" };
  expect(passportServiceCosts([f], "2025-01-04T00:00:00Z").annual).toBeNull();
});
