// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { housingIntent, pulsePropertyGroup } from "@evolvaer/contracts";
import { pulseDiscoveryAdapter } from "@/app/pulse-discovery";
import { blankIntent } from "@/app/intentions/model";
import { housingIntentKey } from "@/app/intentions/model";
import { pulseViewedStateAdapter } from "@/app/pulse-viewed-state";
import { propertyPulseAdapter } from "@/app/houses/property-pulse";

beforeEach(() => sessionStorage.clear());

test("groups statuses by property and removes duplicate property matches", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = pulseDiscoveryAdapter(sessionStorage, () => now);
  const groups = adapter.groups(null, "for-you", "all", 20);
  expect(groups.slice(0,4).map((group) => group.propertyKey)).toEqual(["oak", "mill", "maple", "quay"]);
  expect(groups.find((group) => group.propertyKey === "oak")?.statuses).toHaveLength(2);
  expect(groups.every((group) => pulsePropertyGroup.safeParse(group).success)).toBe(true);
});

test("saved filter uses canonical demo IDs instead of a separate saved key", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = pulseDiscoveryAdapter(sessionStorage, () => now);
  expect(adapter.groups(null, "saved", "all", 20, ["oak"]).map((group) => group.propertyKey)).toEqual(["oak"]);
  expect(adapter.groups(null, "saved", "all", 20, []).map((group) => group.propertyKey)).toEqual([]);
});

test("strict intent matching blocks budget and bedroom mismatches", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const account = "account-a";
  const intent = blankIntent();
  intent.id = "00000000-0000-4000-8000-000000000701";
  intent.name = "Manchester rental";
  intent.state = "active";
  intent.location.primary = "";
  intent.budget.limit = "Strict";
  intent.budget.rentMinor = 52000;
  intent.requirements.bedrooms = { value: "4", priority: "Required" };
  sessionStorage.setItem(housingIntentKey(account), JSON.stringify([intent]));

  const groups = pulseDiscoveryAdapter(sessionStorage, () => now).groups(account, "for-you", intent.id, 20);
  expect(groups.some((group) => group.propertyKey === "oak")).toBe(false);
  expect(groups.some((group) => group.propertyKey === "mill")).toBe(false);
  expect(groups.some((group) => group.propertyKey === "maple")).toBe(true);
  expect(housingIntent.safeParse(intent).success).toBe(true);
});

test("seen, hidden and report state remain account-scoped and feedback is separated", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = pulseDiscoveryAdapter(sessionStorage, () => now);
  const group = adapter.groups("account-a", "for-you", "all", 20)[0];
  adapter.markSeen("account-a", group.propertyKey, group.statuses[0].id);
  adapter.feedback("account-a", group.propertyKey, group.statuses[0].id, "too_expensive");
  adapter.report("account-a", group.propertyKey, group.statuses[0].id, "Misleading fixture");
  adapter.hide("account-a", group.propertyKey);

  expect(adapter.groups("account-a", "for-you", "all", 20).some((row) => row.propertyKey === group.propertyKey)).toBe(false);
  expect(adapter.groups("account-b", "for-you", "all", 20).some((row) => row.propertyKey === group.propertyKey)).toBe(true);
});

test("Pulse Discovery and Property Passport share one seen-state adapter", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const account = "account-a";
  const discovery = pulseDiscoveryAdapter(sessionStorage, () => now);
  const property = propertyPulseAdapter(sessionStorage, () => now);
  const [status] = discovery.groups(account, "for-you", "all", 20)[0].statuses;

  expect(pulseViewedStateAdapter(account, sessionStorage).seenStatus(status.id)).toBe(false);
  property.markSeen(status.listingId, account, status.id);
  expect(pulseViewedStateAdapter(account, sessionStorage).seenStatus(status.id)).toBe(true);
  expect(discovery.groups(account, "for-you", "all", 20)[0].unseen).toBe(1);
  expect(property.seen(status.listingId, account, [status.id])).toEqual([true]);
  expect(property.seen(status.listingId, "account-b", [status.id])).toEqual([false]);
});

test("invalidation fixtures remove expired, withdrawn, restricted and deleted content", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const cases = [
    ["expired","oak"],
    ["withdrawn","mill"],
    ["restricted","maple"],
    ["revoked","oak"],
    ["property-unavailable","quay"],
    ["property-deleted","maple"],
  ] as const;
  for (const [scenario, propertyKey] of cases) {
    sessionStorage.setItem("kw.pulse.discovery.scenario", scenario);
    const groups = pulseDiscoveryAdapter(sessionStorage, () => now).groups(null, "for-you", "all", 20);
    expect(groups.some((group) => group.propertyKey === propertyKey)).toBe(false);
  }
});

test("cursor page contracts return bounded items and a terminal next cursor", () => {
  sessionStorage.setItem("kw.pulse.discovery.scenario", "active");
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = pulseDiscoveryAdapter(sessionStorage, () => now);
  const first = adapter.page(null, "for-you", "all", { cursor: null, limit: 2 });
  expect(first.items).toHaveLength(2);
  expect(first.nextCursor).toBe(first.items[1].propertyKey);
  expect(first.explanation).toEqual({ version:"deterministic-v1", mode:"deterministic" });
  const second = adapter.page(null, "for-you", "all", { cursor: first.nextCursor, limit: 2 });
  expect(second.items.length).toBeGreaterThan(0);
  expect(second.items.length).toBeLessThanOrEqual(2);
  expect(second.nextCursor).toBe(second.items[1].propertyKey);
  const keys = [...first.items,...second.items].map(item=>item.propertyKey);
  let cursor = second.nextCursor;
  while (cursor && keys.length < 20) {
    const next = adapter.page(null,"for-you","all",{cursor,limit:2});
    keys.push(...next.items.map(item=>item.propertyKey));
    cursor = next.nextCursor;
  }
  expect(cursor).toBeNull();
  expect(keys).toHaveLength(16);
  expect(new Set(keys).size).toBe(16);
});
