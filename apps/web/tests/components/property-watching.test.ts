// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { propertyWatchPreferences } from "@evolvaer/contracts";
import { mockWatchService, defaultWatchPreferences } from "@/app/property-watching";

beforeEach(() => sessionStorage.clear());

test("watching is account-scoped and saved separately from listing records", () => {
  const now = () => Date.UTC(2027, 0, 4, 12);
  const serviceA = mockWatchService("account-a", sessionStorage, now);
  serviceA.watch("oak", "oak", null);

  expect(serviceA.list()).toHaveLength(1);
  expect(serviceA.get("oak")).toMatchObject({ propertyKey: "oak", listingId: "oak", propertyId: null });
  expect(mockWatchService("account-b", sessionStorage, now).list()).toEqual([]);

  serviceA.watch("oak", "oak", null);
  expect(serviceA.list()).toHaveLength(1);
  serviceA.unwatch("oak");
  expect(serviceA.list()).toEqual([]);
});

test("watch preferences validate and mute retains account data", () => {
  const preferences = { ...defaultWatchPreferences, frequency: "weekly" as const };
  expect(propertyWatchPreferences.safeParse(preferences).success).toBe(true);
  const service = mockWatchService("account-a", sessionStorage);
  service.watch("oak", "oak", null, preferences);
  service.mute("oak");
  expect(service.get("oak")?.preferences).toMatchObject({ frequency: "weekly", muted: true });
  service.update("oak", { ...preferences, muted: false, categories: ["price"] });
  expect(service.get("oak")?.preferences.categories).toEqual(["price"]);
});

test("storage failures do not claim watching succeeded", () => {
  const service = mockWatchService("account-a", {
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
  });
  expect(() => service.watch("oak", "oak", null)).toThrow("quota");
  expect(service.list()).toEqual([]);
});
