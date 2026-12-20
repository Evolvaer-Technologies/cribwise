import { z } from "zod";
import {
  EvidenceTimeSchema,
  councilTaxSnapshot,
  encodeCouncilTax,
  taxArea,
  taxYearDates,
  type CouncilTaxSnapshot,
} from "@evolvaer/contracts";
import type { Lookup, Provider, ProviderDefinition } from "../contracts";

const identity = z.strictObject({
  reference: z.string().regex(/^[1-9]\d{0,11}$/),
  level: z.enum(["building", "dwelling"]),
  unit: z.string().trim().min(1).nullable(),
  address: z.string().trim().min(1),
});
const bandRow = taxArea.extend({ identity, bandRecord: councilTaxSnapshot.shape.bandRecord });
const chargeRow = taxArea.extend({
  year: councilTaxSnapshot.shape.year,
  charge: councilTaxSnapshot.shape.charge.unwrap(),
});
export type BandRow = z.input<typeof bandRow>;
export type ChargeRow = z.input<typeof chargeRow>;
const clean = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim();
const active = (r: BandRow["bandRecord"]) => !["withdrawn", "superseded"].includes(r.verification);
const jurisdiction = (country: string) =>
  country === "GB-ENG" ? "England" : country === "GB-WLS" ? "Wales" : country;
function one<T>(matches: T[]) {
  if (matches.length > 1) throw Error("Conflicting council tax records");
  return matches[0] ?? null;
}
export function lookupBand(q: Lookup, year: number, rows: readonly BandRow[]) {
  const key = identity.safeParse({
    reference: q.reference,
    level: q.level,
    unit: q.unit,
    address: q.address,
  });
  if (
    !key.success ||
    q.namespace !== "uprn" ||
    q.attribute !== "council_tax" ||
    !/^.+ [A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/.test(clean(key.data.address)) ||
    (q.level === "dwelling") !== !!q.unit
  )
    return null;
  const period = taxYearDates(year);
  return one(
    rows
      .map((row) => bandRow.parse(row))
      .filter(
        (r) =>
          r.jurisdiction === jurisdiction(q.country) &&
          r.identity.reference === q.reference &&
          r.identity.level === q.level &&
          r.identity.unit === q.unit &&
          clean(r.identity.address) === clean(key.data.address) &&
          active(r.bandRecord) &&
          r.bandRecord.from < period.until &&
          r.bandRecord.until > period.from,
      ),
  );
}
export function lookupCharge(property: BandRow, year: number, rows: readonly ChargeRow[]) {
  if (!property.precept) return null;
  return (
    one(
      rows
        .map((row) => chargeRow.parse(row))
        .filter(
          (r) =>
            active(r.charge) &&
            r.year === year &&
            r.jurisdiction === property.jurisdiction &&
            r.authority === property.authority &&
            r.precept === property.precept &&
            r.band === property.band,
        ),
    )?.charge ?? null
  );
}
const batch = identity.omit({ address: true }).extend({ snapshot: councilTaxSnapshot });
type Dataset = {
  observedAt: string;
  year: number;
  version: string;
  licence: ProviderDefinition["licence"];
  bands: readonly BandRow[];
  charges: readonly ChargeRow[];
};
// Only authorised, scoped official extracts. No network access or address scraping.
export function councilTaxProvider(dataset: Dataset): Provider {
  const year = councilTaxSnapshot.shape.year.parse(dataset.year);
  const observedAt = EvidenceTimeSchema.parse(dataset.observedAt);
  return {
    definition: {
      id: "council-tax-" + year,
      version: dataset.version,
      licence: dataset.licence,
      source: { type: "official", origin: "official_source" },
      jurisdictions: ["England", "Wales", "GB-ENG", "GB-WLS"],
      namespace: "uprn",
      matchAddress: true,
      attributes: ["council_tax"],
      precision: "building",
      authentication: "none",
      limits: { perMinute: 120, concurrent: 4, timeoutMs: 1000, attempts: 1, maxBytes: 8192 },
      refreshSeconds: 86400,
      cost: { currency: "GBP", minorUnits: 0 },
      validation: "Match property identity and charge area separately",
      normalisation: "Whole financial year inclusive of applicable local precepts",
    },
    async fetch(q, signal) {
      signal.throwIfAborted();
      const property = lookupBand(q, year, dataset.bands);
      if (!property) return new Response(null, { status: 404 });
      const {
        identity: { reference, unit, level },
        ...fields
      } = property;
      const snapshot: CouncilTaxSnapshot = {
        ...fields,
        year,
        charge: lookupCharge(property, year, dataset.charges),
      };
      return Response.json(batch.parse({ reference, unit, level, snapshot }));
    },
    validate: (input) => batch.parse(input),
    normalise(input) {
      const { snapshot, ...target } = batch.parse(input);
      return {
        ...target,
        attribute: "council_tax",
        observedAt,
        original: snapshot,
        normalised: { status: "known", value: encodeCouncilTax(snapshot) },
      };
    },
  };
}
