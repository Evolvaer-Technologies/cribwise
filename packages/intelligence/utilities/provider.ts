import { z } from "zod";
import { encodeService, type ServiceContext } from "@evolvaer/contracts";
import type { Provider, ProviderDefinition, Lookup } from "../contracts";

type Target = {
  country: string;
  reference: string;
  address: string;
  level: "building" | "dwelling";
  unit: string | null;
};
export type ServiceExtract<T> = {
  version: string;
  privateScopeId?: string;
  sourcePostcode?: string;
  licence: ProviderDefinition["licence"];
  target: Target;
  data: T;
};
const clean = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");
export function serviceProvider<T extends ServiceContext>(
  attribute: Lookup["attribute"],
  schema: z.ZodType<T>,
  extract: ServiceExtract<T>,
  resident: boolean,
  listing = false,
  project: (value: T) => string = encodeService,
): Provider {
  if (resident && !extract.privateScopeId) throw Error("Private scope required");
  const data = schema.parse(extract.data);
  const target = { ...extract.target };
  if (data.precision === "postcode") {
    const area = clean(extract.sourcePostcode ?? "").replaceAll(" ", "");
    const match = clean(target.address).match(/ ([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})$/);
    if (!match || area !== match[1].replaceAll(" ", "")) throw Error("Coverage postcode mismatch");
  }
  const result = z.strictObject({
    reference: z.string(),
    level: z.enum(["building", "dwelling"]),
    unit: z.string().nullable(),
    data: schema,
  });
  return {
    definition: {
      id: "service-" + attribute + (resident ? "-resident" : ""),
      version: extract.version,
      licence: extract.licence,
      privateScopeId: resident ? extract.privateScopeId : undefined,
      source: resident
        ? { type: "personal", origin: "user_private" }
        : listing
          ? { type: "listing", origin: "published_listing" }
          : { type: "official", origin: "official_source" },
      jurisdictions: [target.country],
      namespace: "uprn",
      matchAddress: true,
      attributes: [attribute],
      precision: "building",
      authentication: "none",
      limits: { perMinute: 120, concurrent: 4, timeoutMs: 1000, attempts: 1, maxBytes: 4096 },
      refreshSeconds: 86400,
      cost: { currency: "GBP", minorUnits: 0 },
      validation: "Authorised scoped extract with matching UPRN, building and unit",
      normalisation: "Retain geographic precision, dates and source attribution",
    },
    async fetch(q, signal) {
      signal.throwIfAborted();
      if (
        q.namespace !== "uprn" ||
        q.attribute !== attribute ||
        q.country !== target.country ||
        !q.address ||
        !/^.+ [A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/.test(clean(q.address)) ||
        clean(q.address) !== clean(target.address) ||
        !/^[1-9]\d{0,11}$/.test(q.reference) ||
        q.reference !== target.reference ||
        q.level !== target.level ||
        q.unit !== target.unit ||
        (q.level === "dwelling") !== !!q.unit ||
        (["building", "dwelling"].includes(data.precision) && q.level !== data.precision)
      )
        return new Response(null, { status: 404 });
      return Response.json({ reference: q.reference, level: q.level, unit: q.unit, data });
    },
    validate: (input) => result.parse(input),
    normalise(input) {
      const { data: record, ...target } = result.parse(input);
      return {
        ...target,
        attribute,
        observedAt: record.observedAt,
        expiresAt: record.expiresAt,
        original: JSON.parse(JSON.stringify(record)),
        normalised: { status: "known", value: project(record) },
      };
    },
  };
}
