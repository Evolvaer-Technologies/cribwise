// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { pulseFeedPosition } from "@evolvaer/contracts";
import { pulsePositionAdapter, pulsePositionKey } from "@/app/pulse-position";

beforeEach(() => sessionStorage.clear());

test("feed and property positions are account-scoped", () => {
  const feed = {
    scroll: 720,
    propertyKey: "oak",
    statusId: "00000000-0000-4000-8000-000000000601",
    filter: "for-you" as const,
    intentionId: "00000000-0000-4000-8000-000000000701",
    limit: 12,
  };
  expect(pulseFeedPosition.safeParse(feed).success).toBe(true);
  const serviceA = pulsePositionAdapter("account-a", sessionStorage);
  serviceA.saveFeed(feed);
  serviceA.saveProperty("oak", feed.statusId);

  expect(serviceA.readFeed()).toEqual(feed);
  expect(serviceA.readProperty("oak")).toBe(feed.statusId);
  expect(pulsePositionAdapter("account-b", sessionStorage).readFeed()).toBeNull();
  expect(pulsePositionAdapter("account-b", sessionStorage).readProperty("oak")).toBeNull();
});

test("property position clears independently and feed storage failures stay non-blocking", () => {
  const service = pulsePositionAdapter("account-a", sessionStorage);
  service.saveProperty("oak", "00000000-0000-4000-8000-000000000601");
  service.saveProperty("mill", "00000000-0000-4000-8000-000000000603");
  service.clearProperty("oak");
  expect(service.readProperty("oak")).toBeNull();
  expect(service.readProperty("mill")).not.toBeNull();

  const failing = pulsePositionAdapter("account-a", {
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
    removeItem: () => { throw new Error("quota"); },
  });
  expect(() => failing.saveFeed({
    scroll: 100,
    propertyKey: null,
    statusId: null,
    filter: "for-you",
    intentionId: null,
    limit: 12,
  })).not.toThrow();
  expect(failing.readFeed()).toBeNull();
});

test("position key includes environment and account", () => {
  expect(pulsePositionKey("account-a")).toContain("account-a");
  expect(pulsePositionKey("account-a")).not.toBe(pulsePositionKey("account-b"));
});
