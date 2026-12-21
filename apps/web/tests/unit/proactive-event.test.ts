import { describe, expect, it } from "vitest";
import { proactiveEvent } from "@evolvaer/contracts";

const event = {
  version: "kw1601.1",
  idempotencyKey: "b5a99f67-fc81-4f34-9b89-9d6a52de327d",
  category: "evidence",
  subjectType: "evidence",
  subjectId: "evidence-1",
  ownerId: null,
  groupId: null,
  propertyId: "2c73f28d-67a9-4165-98bb-18f71028b704",
  previousVersion: "1",
  currentVersion: "2",
  changedFields: ["verification"],
  occurredAt: "2025-01-01T10:00:00.000Z",
  provenance: {
    sourceType: "official",
    sourceId: null,
    sourceRevision: "revision-2",
    verification: "confirmed",
    observedAt: "2025-01-01T10:00:00.000Z",
    validUntil: null,
  },
  changes: { claimKey: "energy_rating", verification: "confirmed" },
};

describe("proactive event contract", () => {
  it("accepts versioned events with allowlisted scalar changes", () => {
    expect(proactiveEvent.safeParse(event).success).toBe(true);
  });

  it("rejects unknown fields and structured change payloads", () => {
    expect(proactiveEvent.safeParse({ ...event, extra: "unexpected" }).success).toBe(false);
    expect(proactiveEvent.safeParse({
      ...event,
      changes: { ...event.changes, arbitrary_text: "untrusted content" },
    }).success).toBe(false);
    expect(proactiveEvent.safeParse({
      ...event,
      changes: { ...event.changes, claimKey: { value: "not scalar" } },
    }).success).toBe(false);
  });

  it("rejects unsupported contract versions and malformed identifiers", () => {
    expect(proactiveEvent.safeParse({ ...event, version: "kw1601.2" }).success).toBe(false);
    expect(proactiveEvent.safeParse({ ...event, idempotencyKey: "not-a-uuid" }).success).toBe(false);
  });

  it("accepts transport changes only under the additive personalized contract version", () => {
    const transportEvent = {
      ...event,
      version: "kw1607.1",
      category: "transport",
      subjectType: "transport",
      changes: {
        serviceStatus: "available",
        dataCadence: "periodic",
        journeyMinutes: 30,
      },
    };
    expect(proactiveEvent.safeParse(transportEvent).success).toBe(true);
    expect(proactiveEvent.safeParse({ ...transportEvent, version: "kw1601.1" }).success).toBe(false);
    expect(proactiveEvent.safeParse({ ...transportEvent, subjectType: "listing" }).success).toBe(false);
  });
});
