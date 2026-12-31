// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { publicPulseStatus } from "@evolvaer/contracts";
import { propertyPulseAdapter } from "@/app/houses/property-pulse";

beforeEach(() => sessionStorage.clear());

test("property statuses remain account-scoped and are restricted to linked examples", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = propertyPulseAdapter(sessionStorage, () => now);
  expect(adapter.forProperty("oak", "account-a", now)).toHaveLength(2);
  expect(adapter.forProperty("mill", "account-a", now)).toHaveLength(1);
  expect(adapter.forProperty("maple", "account-a", now)).toHaveLength(0);

  const rows = adapter.forProperty("oak", "account-a", now);
  expect(adapter.seen("oak", "account-a", rows.map((row) => row.id))).toEqual([false, false]);
  adapter.markSeen("oak", "account-a", rows[0].id);
  expect(adapter.seen("oak", "account-a", rows.map((row) => row.id))).toEqual([true, false]);
  expect(adapter.seen("oak", "account-b", rows.map((row) => row.id))).toEqual([false, false]);
});

test("public Pulse projections are validated and synthetic", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = propertyPulseAdapter(sessionStorage, () => now);
  const [status] = adapter.forProperty("oak", null, now);
  expect(publicPulseStatus.safeParse(status).success).toBe(true);
  expect(status.synthetic).toBe(true);
  expect(status.propertyId).toBeNull();
});

test("seen state fails safely when browser storage rejects writes", () => {
  const now = Date.UTC(2027, 0, 4, 12);
  const adapter = propertyPulseAdapter({
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
  }, () => now);
  const rows = adapter.forProperty("oak", "account-a", now);
  expect(() => adapter.markSeen("oak", "account-a", rows[0].id)).not.toThrow();
  expect(adapter.seen("oak", "account-a", rows.map((row) => row.id))).toEqual([false, false]);
});
