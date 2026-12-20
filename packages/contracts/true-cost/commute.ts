import { z } from "zod";
import { CurrencySchema, MoneySchema, RecurringPeriodSchema, type Money } from "../financial";
import { EntityIdSchema } from "../property";
import { convertPeriod, moneyFromMinor } from "../money";
import { sumMoney } from "./core";
import { calculateTrueCost, type TrueCostInput } from "./engine";

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const weekday = z.int().min(1).max(7);
const mode = z.enum(["walk", "cycle", "drive", "transit"]);
const source = z.enum(["user_entered", "provider_estimate"]);
const cost = z.strictObject({ amount: MoneySchema.nullable(), source });
const subscription = cost.extend({
  id: EntityIdSchema,
  kind: z.enum(["pass", "parking", "other"]),
  period: RecurringPeriodSchema,
});
const charge = cost.extend({ kind: z.enum(["fare", "fuel", "parking", "toll", "other"]) });
const departures = z.array(clock).max(1440);
const timetable = z.strictObject({
  weekly: z.record(z.string().regex(/^[1-7]$/), departures).default({}),
  dates: z.record(z.iso.date(), departures).default({}),
  source,
});
export const commuteJourney = z.strictObject({
  modes: z.array(mode).min(1),
  minutes: z.int().min(0).max(1440).nullable(),
  transfers: z.int().min(0).max(100).nullable(),
  charges: z.array(charge).nullable(),
  passId: EntityIdSchema.optional(),
  timetable: timetable.optional(),
  maxWaitMinutes: z.int().min(0).max(720).default(60),
});
const destination = z
  .strictObject({
    kind: z.enum(["work", "school", "university", "other"]),
    days: z
      .array(weekday)
      .min(1)
      .max(7)
      .refine((ds) => new Set(ds).size === ds.length),
    weeksPerYear: z.int().min(0).max(52),
    start: clock,
    end: clock,
    outbound: commuteJourney,
    return: commuteJourney,
  })
  .refine((v) => v.start !== v.end, "Ambiguous shift length");
export const commutePlan = z.strictObject({
  currency: CurrencySchema,
  weekOf: z.iso.date().refine((date) => new Date(date).getUTCDay() === 1, "Select Monday"),
  destinations: z.array(destination).min(1),
  recurring: z.array(subscription).default([]),
});
export type CommutePlan = z.input<typeof commutePlan>;
export type CommuteJourney = z.input<typeof commuteJourney>;
type Journey = z.output<typeof commuteJourney>;
type Status = "available" | "unknown" | "unavailable" | "impractical";
const minute = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const day = 1440;

// Door-to-door departures in the destination's local civil time. Monday is day zero.
function checkJourney(
  leg: Journey,
  weekOf: string,
  required: number,
  outbound: boolean,
): { status: Status; wait: number | null } {
  if (leg.minutes === null) return { status: "unknown", wait: null };
  if (!leg.modes.includes("transit")) return { status: "available", wait: 0 };
  if (!leg.timetable) return { status: "unknown", wait: null };
  const target = required - (outbound ? leg.minutes : 0);
  const earliest = outbound ? target - leg.maxWaitMinutes : target;
  const latest = outbound ? target : target + leg.maxWaitMinutes;
  let missing = false,
    listed = false,
    best = Infinity;
  for (let d = Math.floor(earliest / day); d <= Math.floor(latest / day); d++) {
    const date = new Date(Date.parse(weekOf) + d * 86400000).toISOString().slice(0, 10);
    const times = leg.timetable.dates[date] ?? leg.timetable.weekly[String((((d % 7) + 7) % 7) + 1)];
    if (!times) {
      missing = true;
      continue;
    }
    for (const time of times) {
      listed = true;
      const departure = d * day + minute(time);
      if (departure >= earliest && departure <= latest)
        best = Math.min(best, Math.abs(target - departure));
    }
  }
  if (Number.isFinite(best)) return { status: "available", wait: best };
  return { status: missing ? "unknown" : listed ? "impractical" : "unavailable", wait: null };
}

export function estimateCommute(input: CommutePlan) {
  const { currency, weekOf, destinations, recurring } = commutePlan.parse(input);
  const passes = new Set(recurring.filter((c) => c.kind === "pass").map((c) => c.id));
  if (new Set(recurring.map((c) => c.id)).size !== recurring.length)
    throw Error("Repeated recurring travel cost");
  const reasons = new Set<string>();
  let costsMissing = false;
  const trips: (ReturnType<typeof checkJourney> & {
    destinationIndex: number;
    direction: "outbound" | "return";
    occurrence: number;
    overnight: boolean;
  })[] = [];
  const annualCharges: { kind: string; source: z.infer<typeof source>; amount: Money | null }[] = [];
  const add = (c: z.infer<typeof charge> | z.infer<typeof subscription>, count: number) => {
    if (c.amount && c.amount.currency !== currency) throw Error("Travel currency mismatch");
    if (c.amount === null) reasons.add("Missing transport cost");
    if (c.source === "provider_estimate") reasons.add("Includes provider estimates");
    annualCharges.push({
      kind: c.kind,
      source: c.source,
      amount: c.amount && moneyFromMinor(currency, BigInt(c.amount.minorUnits) * BigInt(count)),
    });
  };
  for (const c of recurring) add(c, { week: 52, month: 12, year: 1 }[c.period]);
  let minutes: number | null = 0,
    transfers: number | null = 0,
    waiting: number | null = 0;
  for (const [index, visit] of destinations.entries()) {
    if (!visit.weeksPerYear) continue;
    const start = minute(visit.start),
      end = minute(visit.end);
    for (const direction of ["outbound", "return"] as const) {
      const leg = visit[direction],
        outbound = direction === "outbound";
      const count = visit.days.length * visit.weeksPerYear;
      if (leg.passId && (!passes.has(leg.passId) || leg.charges?.some((c) => c.kind === "fare")))
        throw Error("Use a valid pass or a fare per journey");
      if (leg.charges === null) {
        costsMissing = true;
        reasons.add("Incomplete journey costs");
      } else for (const c of leg.charges) add(c, count);
      if (leg.timetable?.source === "provider_estimate") reasons.add("Modelled departure times");
      if (leg.minutes === null) {
        minutes = null;
        reasons.add("Travel duration unknown");
      } else if (minutes !== null) minutes += leg.minutes * count;
      if (leg.transfers === null) {
        transfers = null;
        reasons.add("Transfer count unknown");
      } else if (transfers !== null) transfers += leg.transfers * count;
      for (const [occurrence, weekday] of visit.days.entries()) {
        const required = (weekday - 1) * day + (outbound ? start : end + (end < start ? day : 0));
        const check = checkJourney(leg, weekOf, required, outbound);
        if (check.wait === null) waiting = null;
        else if (waiting !== null) waiting += check.wait * visit.weeksPerYear;
        trips.push({
          destinationIndex: index,
          direction,
          occurrence: occurrence + 1,
          overnight: end < start,
          ...check,
        });
      }
    }
  }
  const availability: Status =
    (["unavailable", "impractical", "unknown"] as const).find((s) =>
      trips.some((t) => t.status === s),
    ) ?? "available";
  if (availability !== "available")
    reasons.add("Journey availability unresolved. Costs are conditional.");
  const annual = costsMissing
    ? null
    : sumMoney(
        currency,
        annualCharges.map((c) => c.amount),
      );
  return {
    annual,
    monthly: annual && convertPeriod(annual, "year", "month"),
    annualCharges,
    annualTravelMinutes: minutes,
    annualWaitingMinutes: waiting,
    annualTransfers: transfers,
    monthlyTravelMinutes: minutes === null ? null : minutes / 12,
    monthlyTransfers: transfers === null ? null : transfers / 12,
    availability,
    trips,
    uncertainty: [...reasons],
    assumptions: [
      "Each selected day has one outbound and one return journey. Hybrid days at home have no journey.",
      "The reference week repeats for each destination’s selected weeks. Times use local clocks without daylight-saving adjustments.",
      "Durations include connections. Early arrival and waiting after shifts are separate.",
      "Recurring passes and other subscriptions are paid year-round. Monthly costs are annual averages.",
    ],
  };
}
export type CommuteEstimate = ReturnType<typeof estimateCommute>;

// Only the aggregated annual amount enters the comparison. No locations, times or pass details.
export function trueCostWithCommute(input: TrueCostInput, plan: CommutePlan, expenseId: string) {
  const result = estimateCommute(plan);
  if (input.currency !== plan.currency) throw Error("Travel currency mismatch");
  const price = result.availability === "available" ? result.annual : null;
  return calculateTrueCost({
    ...input,
    expenses: [
      ...input.expenses,
      {
        category: "commute",
        expense: {
          id: expenseId,
          label: "Commuting",
          period: "year",
          basis: "property",
          source: result.annualCharges.some((c) => c.source === "provider_estimate")
            ? "estimated"
            : "user_reported",
          amount: price ? { status: "known", value: price } : { status: "unknown" },
        },
      },
    ],
  });
}
