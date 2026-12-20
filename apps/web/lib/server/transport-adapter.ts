import "server-only";
import { z } from "zod";

export type TransportServiceStatus =
  | "scheduled"
  | "real_time"
  | "estimated"
  | "unavailable"
  | "unknown";

const stop = z.strictObject({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const transportScheduleSchema = z.strictObject({
  providerId: z.string().min(1).max(80),
  routeReference: z.string().max(200).nullable(),
  direction: z.string().max(200).nullable(),
  status: z.enum(["scheduled", "real_time", "estimated", "unavailable", "unknown"]),
  stops: z.array(stop).max(500),
  departures: z.record(z.string(), z.array(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)).max(1440)).default({}),
  observedAt: z.iso.datetime({ offset: true }).nullable(),
  validFrom: z.iso.datetime({ offset: true }),
  validUntil: z.iso.datetime({ offset: true }).nullable(),
  sourceReference: z.string().max(500).nullable(),
});
export type TransportSchedule = z.infer<typeof transportScheduleSchema>;

export const transportJourneySchema = z.strictObject({
  providerId: z.string().min(1).max(80),
  status: z.enum(["available", "unknown", "unavailable", "impractical"]),
  modes: z.array(z.enum(["walk", "cycle", "drive", "transit"])).min(1).max(10),
  departureAt: z.iso.datetime({ offset: true }).nullable(),
  arrivalAt: z.iso.datetime({ offset: true }).nullable(),
  transfers: z.int().min(0).max(100).nullable(),
  walkingMinutes: z.int().min(0).max(1440).nullable(),
  fareStatus: z.enum(["confirmed", "estimated", "missing", "unknown"]),
  fareMinor: z.int().min(0).max(9007199254740991).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  sourceReference: z.string().max(500).nullable(),
});
export type TransportJourney = z.infer<typeof transportJourneySchema>;

export interface TransportAdapter {
  readonly providerId: string;
  schedules(query: {
    stopId: string;
    at: string;
  }, signal: AbortSignal): Promise<unknown>;
  journey(query: {
    origin: { latitude: number; longitude: number };
    destination: { latitude: number; longitude: number };
    departureAt?: string;
    arrivalAt?: string;
  }, signal: AbortSignal): Promise<unknown>;
  fare(query: {
    routeReference: string;
    journeyAt: string;
  }, signal: AbortSignal): Promise<unknown>;
}

export function validateTransportSchedule(value: unknown): TransportSchedule | null {
  const result = transportScheduleSchema.safeParse(value);
  if (!result.success) return null;
  if (result.data.validUntil &&
      Date.parse(result.data.validFrom) >= Date.parse(result.data.validUntil))
    return null;
  return result.data;
}

export function validateTransportJourney(value: unknown): TransportJourney | null {
  const result = transportJourneySchema.safeParse(value);
  if (!result.success) return null;
  if (result.data.departureAt && result.data.arrivalAt &&
      Date.parse(result.data.departureAt) > Date.parse(result.data.arrivalAt))
    return null;
  if (result.data.fareStatus === "confirmed" &&
      (result.data.fareMinor === null || result.data.currency === null))
    return null;
  if (result.data.fareStatus !== "confirmed" &&
      result.data.fareMinor !== null)
    return null;
  return result.data;
}
