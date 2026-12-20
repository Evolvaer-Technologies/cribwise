import { describe, expect, it } from "vitest";

function temporalStatus(observedAt: Date, effectiveUntil: Date | null, availabilityOnly=false) {
  const now=new Date("2026-12-20T00:00:00Z");
  if(observedAt>now)return "future";
  if(effectiveUntil&&effectiveUntil<=now)return availabilityOnly?"expired":"stale";
  return "current";
}

describe("KW-907 temporal housing intelligence",()=>{
  it("does not show expired availability as current",()=>{
    expect(temporalStatus(new Date("2026-01-01T00:00:00Z"),new Date("2026-12-01T00:00:00Z"),true)).toBe("expired");
  });
  it("keeps historical information while marking stale",()=>{
    expect(temporalStatus(new Date("2025-01-01T00:00:00Z"),new Date("2026-01-01T00:00:00Z"),false)).toBe("stale");
  });
  it("marks future effective observations separately",()=>{
    expect(temporalStatus(new Date("2027-01-01T00:00:00Z"),null,false)).toBe("future");
  });
});
