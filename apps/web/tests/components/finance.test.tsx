// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { CostRange, PriceDisplay, HouseholdCost } from "@/app/intelligence/finance";

test.each([undefined, null, NaN, Infinity, -9])("missing or invalid price %s stays unknown", amount => {
  const markup = renderToStaticMarkup(<PriceDisplay amount={amount} />);
  expect(markup).toContain("Unknown");
  expect(markup).not.toContain("£");
});

test("shows genuine zero, preserves supplied period and never fills missing bounds", () => {
  const markup = renderToStaticMarkup(<>
    <PriceDisplay amount={0} period="week" />
    <HouseholdCost basis="person" amount={625.25} period="month" />
    <CostRange low={5} period="year" />
    <CostRange low={10} high={4} />
  </>);
  expect(markup).toContain("£0 per week");
  expect(markup).toContain("£625.25 per month");
  expect(markup).toContain("Per person");
  expect(markup).toContain("Range unknown");
  expect(markup).toContain("Check range limits");
});
