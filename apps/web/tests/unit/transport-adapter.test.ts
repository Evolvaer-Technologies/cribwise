import { describe, expect, it } from "vitest";
import {
  validateTransportJourney,
  validateTransportSchedule,
} from "@/lib/server/transport-adapter";

describe("KW-1105 transport provider adapters",()=>{
  it("validates scheduled and real-time schedules separately",()=>{
    expect(validateTransportSchedule({
      providerId:"synthetic",
      routeReference:"1",
      direction:"outbound",
      status:"real_time",
      stops:[{id:"stop-1",name:"Central",latitude:53.48,longitude:-2.24}],
      departures:{},
      observedAt:"2026-01-05T12:00:00Z",
      validFrom:"2026-01-05T00:00:00Z",
      validUntil:"2026-01-06T00:00:00Z",
      sourceReference:"synthetic-data",
    })?.status).toBe("real_time");
  });
  it("rejects inconsistent confirmed fares and reversed journeys",()=>{
    expect(validateTransportJourney({
      providerId:"synthetic",
      status:"available",
      modes:["transit"],
      departureAt:"2026-01-05T18:00:00Z",
      arrivalAt:"2026-01-05T17:00:00Z",
      transfers:1,
      walkingMinutes:5,
      fareStatus:"confirmed",
      fareMinor:275,
      currency:"GBP",
      sourceReference:null,
    })).toBeNull();
    expect(validateTransportJourney({
      providerId:"synthetic",
      status:"available",
      modes:["transit"],
      departureAt:null,
      arrivalAt:null,
      transfers:null,
      walkingMinutes:null,
      fareStatus:"confirmed",
      fareMinor:null,
      currency:"GBP",
      sourceReference:null,
    })).toBeNull();
  });
  it("allows missing and estimated fares to remain explicit",()=>{
    expect(validateTransportJourney({
      providerId:"synthetic",
      status:"unknown",
      modes:["walk","transit"],
      departureAt:null,
      arrivalAt:null,
      transfers:null,
      walkingMinutes:null,
      fareStatus:"missing",
      fareMinor:null,
      currency:null,
      sourceReference:null,
    })?.fareStatus).toBe("missing");
  });
});
