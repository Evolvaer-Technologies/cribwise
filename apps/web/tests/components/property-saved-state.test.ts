// @vitest-environment jsdom
import { expect, test } from "vitest";
import {
  canonicalSavedReference,
  propertySavedStateAdapter,
  savedPropertyReferenceFor,
} from "@/app/property-saved-state";

test("saved property references distinguish demo and published listings", () => {
  expect(canonicalSavedReference({ id:"oak", origin:"demo" })).toEqual({
    kind:"demo", listingId:"oak", propertyId:null,
  });
  expect(canonicalSavedReference({ id:"listed-id", origin:"published_listing" }, "property-id")).toEqual({
    kind:"published", listingId:"listed-id", propertyId:"property-id",
  });
});

test("saved state deduplicates canonical listing IDs across entry points", () => {
  const adapter = propertySavedStateAdapter(
    ["oak", "oak"],
    ["published-a"],
    ["oak", "mill"],
    ["published-b", "published-b"],
  );
  expect(adapter.saved).toEqual(["published-a", "oak"]);
  expect(adapter.tray).toEqual(["published-b", "oak", "mill"]);
  expect(adapter.isSaved(savedPropertyReferenceFor("demo","oak"))).toBe(true);
  expect(adapter.isSaved(savedPropertyReferenceFor("demo","mill"))).toBe(false);
  expect(adapter.isSaved(savedPropertyReferenceFor("published","published-a"))).toBe(true);
  expect(adapter.isCompared(savedPropertyReferenceFor("demo","oak"))).toBe(true);
  expect(adapter.isCompared(savedPropertyReferenceFor("published","published-b"))).toBe(true);
});
