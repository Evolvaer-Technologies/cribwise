import { expect, test } from "vitest";
import { extractListing } from "@/lib/server/extract-listing";

test.each([
  ["£145 per week per room", 145, "weekly", "room", 145],
  ["Whole property £520 pw", 520, "weekly", "property", undefined],
  ["£1,425.50 pcm for the entire flat", 1425.5, "monthly", "property", undefined],
  ["£900 per room per calendar month", 900, "monthly", "room", undefined],
  ["£128 pppw", 128, "weekly", "person", 128],
  ["GBP 980/month", 980, "monthly", "unknown", undefined],
] as const)("recognize %s without conversion", (text, amount, period, basis, weekly) => {
  const result = extractListing("<main>" + text + "</main>");
  expect(result.price).toEqual({ amount, period, basis });
  expect(result.weeklyRent).toBe(weekly);
  expect(result.bills).toBeUndefined();
  expect(result.deposit).toBeUndefined();
});
test.each([
  "£140 pw and £800 pcm",
  "£130–£150 per week",
  "from £150 pw",
  "£130 pw per room or £130 pw whole property",
])("ambiguous %s", (text) => {
  const result = extractListing("<main>" + text + "</main>");
  expect(result.ambiguous).toBe(true);
  expect(result.weeklyRent).toBeUndefined();
  expect(result.price).toBeUndefined();
});
test("conflicting metadata and visible rent remain unfilled", () => {
  expect(
    extractListing('<meta name="description" content="£150 pw"><main>£180 pw</main>').ambiguous,
  ).toBe(true);
});
test("structured monthly price and competing offers", () => {
  const offer = { price: 900, priceCurrency: "GBP", unitText: "month" };
  const parse = (offers: unknown) =>
    extractListing(
      '<script type="application/ld+json">' +
        JSON.stringify({ "@type": "Apartment", offers }) +
        "</script>",
    );
  expect(parse(offer).price).toEqual({ amount: 900, period: "monthly", basis: "unknown" });
  expect(parse([offer, { ...offer, price: 980 }]).ambiguous).toBe(true);
  expect(parse({ ...offer, priceCurrency: "USD" }).price).toBeUndefined();
});

test("conflicting bills are unknown and separate text nodes preserve a price", () => {
  const fields = extractListing(
    '<meta name="description" content="Bills included. Utilities excluded."><main><span>£142</span><span>pw</span></main>',
  );
  expect(fields.weeklyRent).toBe(142);
  expect(fields.bills).toBeUndefined();
});
test("a challenge in the body overrides advertising metadata", () => {
  expect(() =>
    extractListing('<meta name="description" content="£180 pw"><main>Verify you are human</main>'),
  ).toThrow(/public page/);
});
test("starting price qualification takes precedence over structured value", () => {
  expect(
    extractListing(
      '<script type="application/ld+json">{"offers":{"price":142,"unitText":"week","priceCurrency":"GBP"}}</script><main>From: £142 pw</main>',
    ).ambiguous,
  ).toBe(true);
});
test("an explicit whole property label applies to structured weekly pricing", () => {
  const data = {
    "@type": "Apartment",
    description: "Entire property",
    offers: { price: 425, priceCurrency: "GBP", unitText: "week" },
  };
  const result = extractListing(
    '<script type="application/ld+json">' + JSON.stringify(data) + "</script>",
  );
  expect(result.price).toEqual({ basis: "property", period: "weekly", amount: 425 });
  expect(result.weeklyRent).toBeUndefined();
});
