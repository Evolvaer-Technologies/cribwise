import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import {
  feasibilityAssessment,
  capability,
  currentMarket,
  marketContract,
  marketCapability,
  ukFormat,
  convertRentRate,
  formatAddress,
  displayMoney,
  formatAmount,
  regionalMeasurement,
  regionalCatalogue,
  rentalQuote,
  tenancyEvidence,
  translator,
  normaliseCosts, normaliseScheduledCosts,
  commerceContractVersion,
} from "@evolvaer/contracts";
import { localIdentity, supportsAttribute } from "@evolvaer/intelligence";

const gb = ukFormat();
it("KW-2601 separates contract validation from operational approval", () => {
  const candidate = { ...currentMarket("GB"), jurisdiction: "FR", assessment: "approved" };
  expect(marketContract.safeParse(candidate).success).toBe(true);
  expect(currentMarket("FR")).toBeNull();
  expect(currentMarket("England")?.jurisdiction).toBe("GB-ENG");
  expect(marketContract.safeParse({ ...candidate, capabilities: {} }).success).toBe(false);
});
it("KW-2602 denies unknown markets for every capability", () => {
  for (const name of marketCapability.options)
    for (const market of ["", "GB-XYZ", "FR", "en-GB", "constructor"])
      expect(capability(market, name)).toBe("unavailable");
});
it("KW-2603 displays zero, two and three digits and preserves large minor amounts", () => {
  const format = (currency: string, minorUnits: number, locale = "en-GB") =>
    displayMoney({ currency, minorUnits }, locale);
  expect(format("GBP", Number.MAX_SAFE_INTEGER)).toBe("£90,071,992,547,409.91");
  expect(format("EUR", 123456, "de-DE")).toContain("1.234,56");
  expect(format("JPY", 1234, "ja-JP")).toContain("1,234");
  expect(format("JPY", 1234)).not.toContain(".00");
  expect(format("KWD", 1234)).toContain("1.234");
  expect(format("GBP", -1)).toBe("Unavailable");
  expect(() => formatAmount({ currency: "EUR", minorUnits: 100 }, gb)).toThrow();
});
it("KW-2604 preserves local address order, partial data and privacy", () => {
  const input = {
    precision: "building",
    buildingNumber: "8",
    street: "Example",
    locality: "Town",
    postcode: "00123",
    original: { secret: "private" },
  };
  expect(formatAddress(input, gb)).toEqual({ status: "available", value: ["8 Example", "Town", "00123"] });
  expect(
    formatAddress(input, {
      ...gb,
      address: {
        lines: [
          ["postcode", "locality"],
          ["street", "buildingNumber"],
        ],
        required: ["postcode"],
      },
    }),
  ).toEqual({ status: "available", value: ["00123 Town", "Example 8"] });
  expect(formatAddress({ ...input, postcode: undefined }, gb).status).toBe("limited");
  expect(formatAddress({ precision: "unknown" }, gb).status).toBe("unavailable");
  expect(formatAddress(null, gb).status).toBe("unavailable");
});
it("KW-2605 converts only compatible dimensions", () => {
  expect(regionalMeasurement({ amount: 1000, unit: "m" }, gb)).toEqual({
    status: "available",
    value: { amount: 1, unit: "km" },
  });
  const area = regionalMeasurement({ amount: 100, unit: "ft2" }, gb);
  expect(area.status !== "unavailable" && area.value.amount).toBeCloseTo(9.290304);
  expect(regionalMeasurement({ amount: 1, unit: "kWh" }, gb).status).toBe("unavailable");
});
it("KW-2606 converts advertised rates directly with explicit periods", () => {
  const price = { currency: "EUR", minorUnits: 12345 };
  expect(convertRentRate(price, "fortnight", "month", { fortnight: 26, month: 12 })).toEqual({
    currency: "EUR",
    minorUnits: 26748,
  });
  expect(convertRentRate(price, "day", "year", gb.periods)).toBeNull();
  expect(() => convertRentRate(price, "month", "year", { month: 0, year: 1 })).toThrow();
  expect(rentalQuote("GB", "150", "week", "month")).toEqual({
    status: "available",
    value: { currency: "GBP", minorUnits: 65000 },
  });
  expect(rentalQuote("GB", "150", "day", "month").status).toBe("unavailable");
  expect(rentalQuote("FR", "150", "week", "month").status).toBe("unavailable");
  expect(
    normaliseCosts("GBP", [{ period: "week", amount: { currency: "GBP", minorUnits: 15000 } }]).monthly
      .minorUnits,
  ).toBe(65000);
});
it("KW-2607 never guesses identity from a postcode", () => {
  const property = {
    reference: "123",
    precision: "building",
    unit: null,
    visibility: "private",
    namespace: "uprn",
  };
  expect(localIdentity({ ...property, country: "GB" }).status).toBe("limited");
  expect(localIdentity({ ...property, country: "FR" }).status).toBe("unavailable");
  expect(localIdentity(property).status).toBe("unavailable");
});
it.each([
  ["KW-2608", "epc"],
  ["KW-2609", "council_tax"],
] as const)("%s requires provider coverage for %s", (_, attribute) => {
  expect(supportsAttribute("GB-WLS", attribute)).toBe(true);
  expect(supportsAttribute("England", attribute)).toBe(true);
  for (const input of ["GB", "Scotland", "GB-NIR", "FR"])
    expect(supportsAttribute(input, attribute)).toBe(false);
});
it("KW-2611 keeps tenancy text separate from verified evidence", () => {
  const input = { filename: "example.txt", content: "An example." };
  expect(tenancyEvidence("GB", input).status).toBe("limited");
  expect(tenancyEvidence("FR", input).status).toBe("unavailable");
  expect(tenancyEvidence("GB", null).status).toBe("unavailable");
});
it("KW-2612 falls back by language then explicitly flags English", () => {
  const t = translator("fr-CA", new Map([["fr", { contractWeeks: "Semaines du contrat" }]]));
  expect(t("contractWeeks").value).toBe("Semaines du contrat");
  expect(t("contractRent").status).toBe("limited");
  expect(currentMarket("CA")).toBeNull();
});
it("KW-2613 filters prices without conversion or activating markets", () => {
  const prices = ["GBP", "EUR"].map((currency) => ({
    currency,
    id: randomUUID(),
    amountMinor: 100,
    billingInterval: "month",
    intervalCount: 1,
    terms: "Example",
    termsVersion: "1",
  }));
  const catalogue = [
    {
      contractVersion: commerceContractVersion,
      key: "example",
      name: "Example",
      id: randomUUID(),
      description: "Example",
      prices,
    },
  ];
  const result = regionalCatalogue("GB", catalogue);
  expect(result.status).toBe("limited");
  expect(result.status !== "unavailable" && result.value[0].prices).toEqual([prices[0]]);
  expect(regionalCatalogue("FR", catalogue).status).toBe("unavailable");
  expect(regionalCatalogue("GB", []).status).toBe("unavailable");
});

it("KW-2614 requires all reviews and keeps feasibility records separate from activation", () => {
  const record = {
    jurisdiction: "FR",
    decision: "approved",
    reviewedAt: "2026-01-01T00:00:00Z",
    reviewer: "fixture",
    coverageReview: "fixture",
    commercialReview: "fixture",
    licensingReview: "fixture",
    complianceReview: "fixture",
    approvedCapabilities: ["rent"],
  };
  expect(feasibilityAssessment.safeParse(record).success).toBe(true);
  expect(feasibilityAssessment.safeParse({ ...record, licensingReview: "" }).success).toBe(false);
  expect(feasibilityAssessment.safeParse({ ...record, decision: "pending" }).success).toBe(false);
  expect(capability(record.jurisdiction, "rent")).toBe("unavailable");
});

it("uses only supplied comparison factors for synthetic schedules", () => {
  const lines = [{ period: "week" as const, amount: { currency: "EUR", minorUnits: 10000 } }];
  const quote = normaliseScheduledCosts("EUR", lines, { week: 50, month: 12, year: 1 });
  expect(quote.annual.minorUnits).toBe(500000);
  expect(quote.monthly.minorUnits).toBe(41667);
  expect(formatAmount({ currency: "GBP", minorUnits: 0 }, gb)).toBe("£0.00");
});
