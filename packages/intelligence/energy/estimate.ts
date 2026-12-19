import { z } from "zod";
import {
  domesticCertificate,
  EvidenceReferenceSchema,
  moneyFromMinor,
  type EvidenceReference,
} from "@evolvaer/contracts";
import {
  band,
  decimal,
  fuel,
  label,
  millionths,
  selection,
  tariffKey,
  tariffObservation,
  type TariffObservation,
} from "./tariffs";

const scenarios = ["low", "central", "high"] as const;
type Scenario = (typeof scenarios)[number];
const range = z
  .strictObject({ low: decimal.optional(), central: decimal, high: decimal.optional() })
  .refine(
    (v) =>
      (!v.low || millionths(v.low) <= millionths(v.central)) &&
      (!v.high || millionths(v.high) >= millionths(v.central)),
    "Unordered consumption range",
  );
const usage = z
  .strictObject({
    kind: z.enum(["measured", "estimated", "benchmark", "assumption"]),
    applicable: z.boolean(),
    basis: z.enum(["household", "per_person", "per_m2"]),
    description: label,
    evidence: EvidenceReferenceSchema.optional(),
    annualKwh: z.record(band, range),
  })
  .refine((u) => u.kind === "assumption" || !!u.evidence, "Document consumption evidence")
  .refine((u) => u.kind !== "measured" || u.basis === "household", "Measured use must be household use")
  .refine((u) => Object.keys(u.annualKwh).length > 0);
export const energyInput = z.strictObject({
  start: z.iso.date(),
  floorAreaM2: z.number().positive().optional(),
  epc: domesticCertificate.optional(),
  epcEvidence: EvidenceReferenceSchema.optional(),
  occupants: z.int().nonnegative().optional(),
  heatingFuel: fuel.optional(),
  heatingSystem: label.optional(),
  supplies: z
    .array(
      z.strictObject({
        fuel,
        tariff: selection.omit({ fuel: true }).optional(),
        consumption: z.array(usage).default([]),
      }),
    )
    .max(7)
    .refine((a) => new Set(a.map((s) => s.fuel)).size === a.length, "Duplicate fuel"),
  tariffs: z.array(tariffObservation),
});
export type EnergyInput = z.input<typeof energyInput>;
type Input = z.output<typeof energyInput>;
type Supply = Input["supplies"][number];
type Usage = Supply["consumption"][number];
const day = 86400000;
const scale = BigInt(1000000);
const priority = ["measured", "estimated", "benchmark", "assumption"];
function period(start: string) {
  const end = new Date(start);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  return {
    endExclusive: end.toISOString().slice(0, 10),
    days: (end.getTime() - Date.parse(start)) / day,
  };
}
function applicableTariffs(s: Supply, list: TariffObservation[], start: string, end: string) {
  if (!s.tariff) return [];
  const key = tariffKey({ ...s.tariff, fuel: s.fuel });
  const latest = new Map<string, TariffObservation>();
  const seen = new Set<string>();
  for (const t of list) {
    if (tariffKey(t) !== key) continue;
    const id = t.effectiveFrom + "/" + t.version;
    if (seen.has(id)) throw Error("Duplicate tariff revision");
    seen.add(id);
    if ((latest.get(t.effectiveFrom)?.version ?? 0) < t.version) latest.set(t.effectiveFrom, t);
  }
  return [...latest.values()]
    .filter((t) => t.effectiveFrom < end && t.endExclusive > start)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}
function factor(u: Usage, input: Input) {
  if (u.basis === "household") return scale;
  const n = u.basis === "per_person" ? input.occupants : (input.floorAreaM2 ?? input.epc?.area);
  return n == null ? null : millionths(decimal.parse(String(n)));
}
function amount(numerator: bigint, days: number, months = 1) {
  const denominator = scale * scale * scale * BigInt(days * months);
  return moneyFromMinor("GBP", (numerator + denominator / BigInt(2)) / denominator);
}
function priceSupply(s: Supply, input: Input, days: number, end: string) {
  const missing: string[] = [];
  const assumptions: string[] = [];
  const evidence: EvidenceReference[] = [];
  const costs: Record<Scenario, bigint | null> = { low: null, central: null, high: null };
  const rates = applicableTariffs(s, input.tariffs, input.start, end);
  const options = s.consumption
    .filter((u) => u.applicable)
    .sort((a, b) => priority.indexOf(a.kind) - priority.indexOf(b.kind));
  const use = options.find((u) => factor(u, input) !== null);
  if (!use)
    missing.push(
      options.length ? "occupancy or floor area for consumption basis" : "applicable annual kWh",
    );
  if (!rates.length) missing.push("matching tariff");
  const segments = rates.map((t) => ({
    t,
    from: t.effectiveFrom < input.start ? input.start : t.effectiveFrom,
    to: t.endExclusive > end ? end : t.endExclusive,
  }));
  let cursor = input.start;
  for (const { t, from, to } of segments) {
    if (cursor !== from) missing.push(cursor < from ? "tariff gap" : "overlapping tariffs");
    cursor = to;
    evidence.push(t.evidence);
    if (t.standingPencePerDay === null) missing.push("daily standing charge");
    if (t.unitPencePerKwh === null) missing.push("unit rates");
    else if (use) {
      const bands = Object.keys(t.unitPencePerKwh);
      const supplied = Object.keys(use.annualKwh);
      if (bands.length !== supplied.length || bands.some((b) => !Object.hasOwn(use.annualKwh, b)))
        missing.push("consumption split matching tariff bands");
    }
  }
  if (segments.length && cursor !== end) missing.push("tariff gap");
  if (s.tariff?.kind === "price_cap")
    assumptions.push("Regulated cap rates used as a scenario. Actual supplier prices may differ.");
  if (use) {
    if (use.evidence) evidence.push(use.evidence);
    assumptions.push([use.kind, use.description, use.basis].join(" · "));
    if (use.basis === "per_m2" && input.floorAreaM2 == null && input.epc) {
      assumptions.push("Floor area from EPC " + input.epc.number + " lodged " + input.epc.lodged);
      if (input.epcEvidence) evidence.push(input.epcEvidence);
    }
    const multiplier = factor(use, input)!;
    if (use.basis !== "household")
      assumptions.push("Annual benchmark multiplier " + Number(multiplier) / 1e6);
    if (!missing.length) {
      for (const scenario of scenarios) {
        if (Object.values(use.annualKwh).some((v) => v[scenario] === undefined)) {
          missing.push(scenario + " consumption scenario");
          continue;
        }
        let total = BigInt(0);
        for (const { t, from, to } of segments) {
          const duration = BigInt((Date.parse(to) - Date.parse(from)) / day);
          // Retain the annual day denominator through all tariff and fuel sums.
          let daily = millionths(t.standingPencePerDay!) * scale * scale * BigInt(days);
          for (const [name, rate] of Object.entries(t.unitPencePerKwh!)) {
            daily += millionths(use.annualKwh[name][scenario]!) * multiplier * millionths(rate);
          }
          total += daily * duration;
        }
        costs[scenario] = total;
      }
    }
  }
  return { fuel: s.fuel, costs, missing: [...new Set(missing)], assumptions, evidence, tariffs: rates };
}
export function estimateEnergy(raw: EnergyInput) {
  const input = energyInput.parse(raw);
  const { days, endExclusive } = period(input.start);
  const fuels = input.supplies.map((s) => priceSupply(s, input, days, endExclusive));
  const missing = fuels.flatMap((f) => f.missing.map((m) => f.fuel + " · " + m));
  const incomplete =
    !fuels.length || (!!input.heatingFuel && !fuels.some((f) => f.fuel === input.heatingFuel));
  if (!fuels.length) missing.push("energy supplies");
  if (input.heatingFuel && incomplete) missing.push("heating supply for " + input.heatingFuel);
  const assumptions = [
    "Only the specified household supplies are included. Rates are final GBP prices.",
    "Annual kWh per band spread evenly over " + days + " days. Monthly amounts are annual averages.",
    ...fuels.flatMap((f) => f.assumptions.map((a) => f.fuel + " · " + a)),
  ];
  if (input.epc)
    assumptions.push("EPC grade and modelled energy use do not establish metered consumption.");
  if (input.heatingSystem)
    assumptions.push("Heating system reported as " + input.heatingSystem + ". No efficiency inferred.");
  function summarize(parts: typeof fuels, blocked = false) {
    function scenario(key: Scenario) {
      if (blocked || parts.some((f) => f.costs[key] === null)) return null;
      const total = parts.reduce((n, f) => n + f.costs[key]!, BigInt(0));
      return { annual: amount(total, days), monthly: amount(total, days, 12) };
    }
    return { low: scenario("low"), central: scenario("central"), high: scenario("high") };
  }
  return {
    start: input.start,
    endExclusive,
    days,
    ...summarize(fuels, incomplete),
    supplies: fuels.map(({ fuel, tariffs }, i) => ({ fuel, tariffs, ...summarize([fuels[i]]) })),
    assumptions,
    missing,
    evidence: [
      ...new Map(
        fuels.flatMap((f) => f.evidence).map((ref) => [ref.recordId + "/" + ref.revision, ref]),
      ).values(),
    ],
  };
}
