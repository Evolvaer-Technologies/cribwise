import "server-only";
import { capability } from "@evolvaer/contracts";
import { z } from "zod";
import { boundedJson } from "./ai/input";
import { validateTransportJourney } from "./transport-adapter";

export const occurrence = z.object({
  arriveBy: z.iso.datetime({ offset: true }),
  leaveAfter: z.iso.datetime({ offset: true }),
  destination: z.string().min(1),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
});
type Window = z.infer<typeof occurrence>;
const evidence = z.object({
  journey: z.unknown(),
  kind: z.enum(["scheduled", "real_time", "estimated"]),
  observedAt: z.iso.datetime({ offset: true }),
  validUntil: z.iso.datetime({ offset: true }),
});

export function assessLeg(raw: unknown, provider: string, at: string, inbound: boolean, now = Date.now()) {
  const parsed = evidence.safeParse(raw);
  if (!parsed.success) return null;
  const { journey, kind, observedAt, validUntil } = parsed.data;
  const trip = validateTransportJourney(journey);
  if (!trip || trip.providerId !== provider || !trip.sourceReference?.trim() ||
      trip.status !== "available" || !trip.departureAt || !trip.arrivalAt ||
      Date.parse(observedAt) > now || Date.parse(validUntil) <= now) return null;
  const start = Date.parse(trip.departureAt);
  const end = Date.parse(trip.arrivalAt);
  const boundary = Date.parse(at);
  if (start >= end || start < now || end > Date.parse(validUntil) ||
      Math.abs((inbound ? end : start) - boundary) > 6 * 3600000) return null;
  return {
    kind, provider, observedAt, departure: trip.departureAt, arrival: trip.arrivalAt,
    fits: inbound ? end <= boundary : start >= boundary,
  };
}

export async function matchShift(home: string, shift: Window, signal: AbortSignal) {
  if (capability(shift.countryCode,"transport") === "unavailable") return null;
  const url = process.env.RELOCATION_TRANSPORT_URL;
  const token = process.env.RELOCATION_TRANSPORT_TOKEN;
  const provider = process.env.RELOCATION_TRANSPORT_PROVIDER;
  if (!url || !token || !provider || new URL(url).protocol !== "https:") return null;
  async function leg(inbound: boolean) {
    const at = inbound ? shift.arriveBy : shift.leaveAfter;
    try {
      const response = await fetch(url!, {
        method: "POST", redirect: "error", cache: "no-store", signal,
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(inbound
          ? { origin: home, destination: shift.destination, arrivalAt: at }
          : { origin: shift.destination, destination: home, departureAt: at }),
      });
      if (!response.ok) return null;
      return assessLeg(await boundedJson(response, 16384, signal), provider!, at, inbound);
    } catch { return null; }
  }
  const [outward, returning] = await Promise.all([leg(true), leg(false)]);
  const status = !outward || !returning ? "Unknown" :
    outward.kind === "estimated" || returning.kind === "estimated" ? "Estimated" : "Verified";
  return { status, outward, returning };
}
