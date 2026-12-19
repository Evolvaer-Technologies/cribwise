import { it, expect } from "vitest";
import {
  estimateEnergy,
  type EnergyInput,
  type TariffObservation,
} from "../../../../packages/intelligence";

const evidence = { recordId: "77000000-0000-4000-8000-000000000001", revision: 1 };
const tariff = {
  kind: "supplier",
  plan: "Synthetic",
  region: "Test",
  meterType: "single",
  paymentMethod: "credit",
} as const;
const rate: TariffObservation = {
  ...tariff,
  version: 1,
  fuel: "electricity",
  source: "Synthetic fixture",
  evidence,
  effectiveFrom: "2024-01-01",
  endExclusive: "2026-01-01",
  unitPencePerKwh: { all: "25" },
  standingPencePerDay: "50",
};
type Supply = EnergyInput["supplies"][number];
const usage = {
  kind: "measured",
  applicable: true,
  basis: "household",
  description: "Annual reading",
  evidence,
  annualKwh: { all: { low: "800", central: "1000", high: "1300" } },
} as const;
const electric: Supply = { fuel: "electricity", tariff, consumption: [usage] };
const input: EnergyInput = { start: "2025-01-01", supplies: [electric], tariffs: [rate] };
function estimate(s: Partial<Supply> = {}, rates = [rate], extra: Partial<EnergyInput> = {}) {
  return estimateEnergy({ ...input, supplies: [{ ...electric, ...s }], tariffs: rates, ...extra });
}
it("prices single-fuel scenarios and average months", () => {
  const result = estimate();
  expect(result.central).toEqual({
    annual: { currency: "GBP", minorUnits: 43250 },
    monthly: { currency: "GBP", minorUnits: 3604 },
  });
  expect(result.low?.annual.minorUnits).toBe(38250);
  expect(result.high?.annual.minorUnits).toBe(50750);
  expect(result.missing).toEqual([]);
  expect(result.evidence).toContainEqual(evidence);
});
it("prices gas independently and never sums partial households", () => {
  const dual = { ...input, supplies: [electric, { ...electric, fuel: "gas" as const }] };
  expect(estimateEnergy(dual).central).toBeNull();
  const result = estimateEnergy({
    ...dual,
    tariffs: [rate, { ...rate, fuel: "gas", standingPencePerDay: "10", unitPencePerKwh: { all: "6" } }],
  });
  expect(result.central?.annual.minorUnits).toBe(52900);
  expect(estimate({}, [rate], { heatingFuel: "oil" }).central).toBeNull();
});
it("prices other heat in kWh", () => {
  expect(
    estimate({ fuel: "district_heat" }, [{ ...rate, fuel: "district_heat" }], {
      heatingFuel: "district_heat",
    }).central?.annual.minorUnits,
  ).toBe(43250);
});
it("prefers applicable measured zero and bills all leap-year days", () => {
  const r = estimate(
    {
      consumption: [
        { ...usage, kind: "benchmark" },
        { ...usage, annualKwh: { all: { central: "0" } } },
      ],
    },
    [rate],
    { start: "2024-01-01" },
  );
  expect(r.central?.annual.minorUnits).toBe(18300);
  expect(r.low).toBeNull();
  expect(r.missing).toContain("electricity · low consumption scenario");
});
it.each([
  ["per_person", 2],
  ["per_m2", 60],
] as const)("applies documented %s assumptions when measurement is inapplicable", (basis, factor) => {
  const r = estimate(
    {
      consumption: [
        { ...usage, applicable: false },
        { ...usage, kind: "benchmark", basis },
      ],
    },
    [rate],
    { occupants: 2, floorAreaM2: 60 },
  );
  expect(r.central?.annual.minorUnits).toBe(18250 + 25000 * factor);
});
it("requires consumption evidence beyond an EPC", () => {
  const r = estimate({ consumption: [] }, [rate], {
    epc: { number: "0000-0000-0000-0000-0001", lodged: "2025-01-01", grade: "A", consumption: 120 },
  });
  expect(r.central).toBeNull();
  expect(r.missing.length).toBeGreaterThan(0);
});
it("prices each band and charges standing only once", () => {
  const rates = [{ ...rate, unitPencePerKwh: { day: "30", night: "10" } }];
  expect(estimate({}, rates).central).toBeNull();
  const r = estimate(
    { consumption: [{ ...usage, annualKwh: { day: { central: "500" }, night: { central: "200" } } }] },
    rates,
  );
  expect(r.central?.annual.minorUnits).toBe(35250);
});
it("splits at effective dates and selects the latest revision independent of order", () => {
  const first = { ...rate, endExclusive: "2025-01-11" };
  const second = {
    ...rate,
    effectiveFrom: first.endExclusive,
    standingPencePerDay: "10",
    unitPencePerKwh: { all: "10" },
  };
  const revision = { ...second, version: 2, unitPencePerKwh: { all: "20" } };
  const r = estimate({ consumption: [{ ...usage, annualKwh: { all: { central: "365" } } }] }, [
    revision,
    first,
    second,
  ]);
  expect(r.central?.annual.minorUnits).toBe(10 * 75 + 355 * 30);
  expect(estimate({}, [first]).central).toBeNull();
  expect(estimate({}, [rate, second]).central).toBeNull();
});
it("keeps supplier, cap, region, meter and payment scopes separate", () => {
  for (const patch of [
    { kind: "price_cap" as const },
    { meterType: "smart" },
    { region: "Other" },
    { paymentMethod: "cash" },
    { plan: "Other" },
  ]) {
    expect(estimate({}, [{ ...rate, ...patch }]).central).toBeNull();
  }
  const cap = { kind: "price_cap" as const };
  expect(
    estimate({ tariff: { ...tariff, ...cap } }, [{ ...rate, ...cap }]).assumptions.join(" "),
  ).toContain("Regulated cap");
});
it("rounds half pennies up, monthly from exact values and household after summing", () => {
  const tiny = { ...rate, standingPencePerDay: "0", unitPencePerKwh: { all: "0.0055" } };
  const r = estimate({}, [tiny]);
  expect(r.central?.annual.minorUnits).toBe(6);
  expect(r.central?.monthly.minorUnits).toBe(0);
  expect(
    estimateEnergy({
      ...input,
      supplies: [electric, { ...electric, fuel: "gas" }],
      tariffs: [tiny, { ...tiny, fuel: "gas" }],
    }).central?.annual.minorUnits,
  ).toBe(11);
});
it("rejects ambiguous revisions, negative rates and reversed ranges", () => {
  expect(() => estimate({}, [rate, rate])).toThrow();
  expect(() => estimate({}, [{ ...rate, standingPencePerDay: "-1" }])).toThrow();
  expect(() =>
    estimate({ consumption: [{ ...usage, annualKwh: { all: { low: "10", central: "1" } } }] }),
  ).toThrow();
});
it("distinguishes unknown charges from explicitly free tariffs", () => {
  for (const patch of [{ standingPencePerDay: null }, { unitPencePerKwh: null }]) {
    const r = estimate({}, [{ ...rate, ...patch }]);
    expect(r.central).toBeNull();
    expect(r.missing.length).toBeGreaterThan(0);
  }
  expect(
    estimate({}, [{ ...rate, standingPencePerDay: "0", unitPencePerKwh: { all: "0" } }]).central?.annual
      .minorUnits,
  ).toBe(0);
});
it("uses EPC area only with explicit kWh per square metre and retains provenance", () => {
  const epcEvidence = { ...evidence, revision: 2 };
  const r = estimate(
    {
      consumption: [
        { ...usage, kind: "assumption", basis: "per_m2", annualKwh: { all: { central: "10" } } },
      ],
    },
    [rate],
    {
      epc: { number: "0000-0000-0000-0000-0001", lodged: "2024-01-01", area: 50, grade: "B" },
      epcEvidence,
    },
  );
  expect(r.central?.annual.minorUnits).toBe(30750);
  expect(r.evidence).toContainEqual(epcEvidence);
});
