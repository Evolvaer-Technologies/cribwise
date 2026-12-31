// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { housingIntent, pulsePropertyGroup } from "@evolvaer/contracts";
import { pulseDiscoveryAdapter } from "@/app/pulse-discovery";
import { blankIntent } from "@/app/intentions/model";

beforeEach(() => sessionStorage.clear());

test("groups statuses by property and removes duplicate property matches", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = pulseDiscoveryAdapter(sessionStorage, () => now);
  const groups = adapter.groups(null, "for-you", "all", 20);
  expect(groups.map((group) => group.propertyKey)).toEqual(["oak", "mill", "maple", "quay"]);
  expect(groups.find((group) => group.propertyKey === "oak")?.statuses).toHaveLength(2);
  expect(groups.every((group) => pulsePropertyGroup.safeParse(group).success)).toBe(true);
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
  sessionStorage.setItem("kw.intents.v1." + process.env.NODE_ENV + "." + account, JSON.stringify([intent]));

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
