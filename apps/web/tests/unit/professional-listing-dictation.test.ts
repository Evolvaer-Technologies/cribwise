import { expect, test } from "vitest";
import { suggestListingDetails, suggestMonthlyRent } from "@/lib/professional-listing-dictation";

test.each([
  ["A flat for £1,200 per month", "1200"],
  ["1,200 pounds per month", "1200"],
  ["Room: £800 pcm", "800"],
  ["Rent is 975.50 pounds a month", "975.50"],
  ["£0.50 monthly", "0.50"],
])("suggests the explicit monthly amount in %s", (text, expected) => {
  expect(suggestMonthlyRent(text)).toBe(expected);
});

test.each([
  "", "£100 per week", "£1200", "€1200 per month", "$1200 per month",
  "About £1200 per month", "not £1200 per month", "from £1200 per month",
  "£1200 or £1400 per month", "£1200-£1400 per month",
  "£1200 per month and £300 deposit", "bills £1200 per month",
  "-500 pounds per month", "1.234 pounds per month", "1,20 pounds monthly", "minus 30 pounds monthly",
  "-£1200 per month", "£0 per month", "£10000000 per month",
])("does not suggest an ambiguous or unsupported price: %s", text => {
  expect(suggestMonthlyRent(text)).toBeUndefined();
});

test("suggests only unique explicitly labelled text fields", () => {
  const text = "Title: Oak House; Area: Bristol; £1,200 per month";
  expect(suggestListingDetails(text, false)).toEqual({ title: "Oak House", area: "Bristol", monthlyRent: "1200" });
  expect(suggestListingDetails(text, true)).toEqual({ title: "Oak House", area: "Bristol", monthlyRent: undefined });
  expect(suggestListingDetails("Title: One; Title: Two; Bristol", false)).toEqual({
    title: undefined, area: undefined, monthlyRent: undefined,
  });
  expect(suggestListingDetails("Title: " + "x".repeat(81), false).title).toBeUndefined();
});
