import { z } from "zod";
import { EvidenceReferenceSchema } from "@evolvaer/contracts";

export const label = z.string().trim().min(1).max(128);
// Decimal pence and kWh, converted to millionths before arithmetic.
export const decimal = z.string().regex(/^\d{1,9}(?:\.\d{1,6})?$/);
export function millionths(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(6, "0"));
}
export const fuel = z.enum(["electricity", "gas", "oil", "lpg", "district_heat", "biomass", "other"]);
export const selection = z.strictObject({
  plan: label,
  kind: z.enum(["supplier", "price_cap"]),
  fuel,
  region: label,
  paymentMethod: label,
  meterType: label,
});
export const band = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
export const tariffObservation = selection
  .extend({
    version: z.int().positive(),
    source: z.string().trim().min(1).max(500),
    evidence: EvidenceReferenceSchema,
    effectiveFrom: z.iso.date(),
    endExclusive: z.iso.date(),
    standingPencePerDay: decimal.nullable(),
    unitPencePerKwh: z.record(band, decimal).nullable(),
  })
  .refine(
    (t) =>
      t.effectiveFrom < t.endExclusive &&
      (t.unitPencePerKwh === null || Object.keys(t.unitPencePerKwh).length > 0),
    "Invalid tariff period or rates",
  );
export type TariffObservation = z.infer<typeof tariffObservation>;
type Selection = z.infer<typeof selection>;
export function tariffKey(t: Selection) {
  return JSON.stringify([t.plan, t.kind, t.fuel, t.region, t.paymentMethod, t.meterType]);
}
type Client = { query(sql: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
export function tariffStore(db: Client) {
  return {
    async append(input: TariffObservation) {
      const t = tariffObservation.parse(input);
      await db.query(
        "insert into private.cribwise_energy_tariffs (series,effective_from,version,observation) values ($1,$2,$3,$4::jsonb)",
        [tariffKey(t), t.effectiveFrom, t.version, JSON.stringify(t)],
      );
    },
    async history(input: Selection, asOf: Date) {
      const series = tariffKey(selection.parse(input));
      const { rows } = await db.query(
        "select observation from private.cribwise_energy_tariffs where series=$1 and recorded_at <= $2 order by effective_from,version",
        [series, asOf.toISOString()],
      );
      return rows.map((row) => tariffObservation.parse(row.observation));
    },
  };
}
