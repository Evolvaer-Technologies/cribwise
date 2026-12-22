import { englandWalesProviders } from "@evolvaer/contracts";
import { z } from "zod";
import { certificateNumber, domesticCertificate, encodeEpc } from "@evolvaer/contracts";
import type { Provider, Lookup } from "../contracts";
import { readJson } from "../json";

const uprn = z
  .union([z.int().positive(), z.string().regex(/^\d{1,12}$/)])
  .transform(String)
  .pipe(z.string().regex(/^[1-9]\d{0,11}$/));
const line = z.string().nullish();
const searchRow = z.object({
  certificateNumber,
  uprn,
  registrationDate: z.string(),
  postcode: z.string(),
  addressLine1: z.string(),
  addressLine2: line,
  addressLine3: line,
  addressLine4: line,
});
const search = z.object({
  data: z.array(searchRow).max(50),
  pagination: z.object({ totalPages: z.int(), totalRecords: z.int() }).optional(),
});
const features = z.union([z.string(), z.object({ value: z.string() })]);
const element = z.object({ description: features.nullish() });
const elements = z.array(element).nullish();
const record = z.object({
  uprn,
  certificate_number: certificateNumber.nullish(),
  assessment_type: z.enum(["SAP", "RdSAP"]),
  address_line_1: z.string(),
  address_line_2: line,
  address_line_3: line,
  address_line_4: line,
  postcode: z.string(),
  registration_date: z.iso.date(),
  inspection_date: line,
  expiry_date: line,
  current_energy_efficiency_band: line,
  potential_energy_efficiency_band: line,
  energy_rating_current: z.number().nullish(),
  energy_rating_potential: z.number().nullish(),
  dwelling_type: line,
  property_type: z.union([z.number(), z.string()]).nullish(),
  total_floor_area: z.number().nullish(),
  main_heating: elements,
  secondary_heating: element.nullish(),
  walls: elements,
  roofs: elements,
  floors: elements,
  window: element.nullish(),
  windows: element.nullish(),
  energy_consumption_current: z.number().nullish(),
  energy_consumption_potential: z.number().nullish(),
  suggested_improvements: z
    .array(
      z.object({
        description: features.nullish(),
        improvement_details: z
          .object({ improvement_number: z.int().nullish(), description: features.nullish() })
          .nullish(),
      }),
    )
    .nullish(),
});
function describe(x: z.infer<typeof features> | null | undefined) {
  return typeof x === "string" ? x : x?.value;
}
function descriptions(...items: (z.infer<typeof element> | undefined | null)[]) {
  return items.flatMap((i) => describe(i?.description) ?? []);
}
function mapRecord(number: string, r: z.infer<typeof record>) {
  return domesticCertificate.parse({
    number,
    lodged: r.registration_date,
    inspected: r.inspection_date ?? undefined,
    expires: r.expiry_date ?? undefined,
    grade: r.current_energy_efficiency_band ?? undefined,
    potential: r.potential_energy_efficiency_band ?? undefined,
    score: r.energy_rating_current ?? undefined,
    potentialScore: r.energy_rating_potential ?? undefined,
    type: r.dwelling_type ?? (typeof r.property_type === "string" ? r.property_type : undefined),
    area: r.total_floor_area ?? undefined,
    heating: descriptions(...(r.main_heating ?? []), r.secondary_heating),
    insulation: descriptions(...(r.roofs ?? []), ...(r.walls ?? []), ...(r.floors ?? [])),
    glazing: descriptions(r.window ?? r.windows),
    consumption: r.energy_consumption_current ?? undefined,
    potentialConsumption: r.energy_consumption_potential ?? undefined,
    recommendations: r.suggested_improvements?.flatMap((i) => {
      const details = i.improvement_details;
      return (
        describe(i.description ?? details?.description) ??
        (details?.improvement_number != null ? ["Improvement code " + details.improvement_number] : [])
      );
    }),
  });
}
const clean = (s: string) =>
  s
    .toUpperCase()
    .replace(/[,\s+]+/g, " ")
    .trim();
function matches(q: Lookup, postcode: string, lines: (string | null | undefined)[]) {
  const address = clean(q.address ?? "");
  const parts = address.match(/^(.+) ([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})$/);
  if (
    !parts ||
    !lines[0]?.trim() ||
    clean(postcode).replaceAll(" ", "") !== parts[2].replaceAll(" ", "")
  )
    return false;
  const actual = clean(lines.filter(Boolean).join(" "));
  if (q.level === "building")
    return !q.unit && !/^(FLAT|APARTMENT|UNIT) /.test(actual) && actual === parts[1];
  if (q.level !== "dwelling" || !q.unit) return false;
  const unit = clean(q.unit).replace(/^(FLAT|APARTMENT|UNIT) /, "");
  return !!unit && actual.replace(/^(FLAT|APARTMENT|UNIT) /, "") === unit + " " + parts[1];
}
const batch = z.strictObject({
  reference: uprn,
  level: z.enum(["building", "dwelling"]),
  unit: z.string().nullable(),
  certificates: z.array(domesticCertificate).min(1).max(5),
});
const base = "https://api.get-energy-performance-data.communities.gov.uk/api/";
export function domesticEpc(token: string, transport: typeof fetch = fetch): Provider {
  if (!token.trim()) throw Error("EPC credentials missing");
  async function get(path: string, signal: AbortSignal) {
    signal.throwIfAborted();
    const response = await transport(base + path, {
      signal,
      redirect: "error",
      cache: "no-store",
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    });
    return readJson(response, 262144, signal);
  }
  return {
    definition: {
      id: "mhclg-domestic-epc",
      version: "v1",
      source: { type: "official", origin: "official_source" },
      namespace: "uprn",
      matchAddress: true,
      jurisdictions: [...englandWalesProviders],
      attributes: ["epc"],
      precision: "building",
      authentication: "bearer",
      limits: { perMinute: 20, concurrent: 2, timeoutMs: 6500, attempts: 1, maxBytes: 262144 },
      licence: {
        review: "pending",
        terms: "https://get-energy-performance-data.communities.gov.uk/guidance/licensing-restrictions",
        commercial: true,
        storage: true,
        redistribution: true,
        cache: true,
        derived: true,
        requiresDisplayCredit: true,
        attribution:
          "Contains public sector information licensed under the Open Government Licence v3.0.",
        retention: "restricted",
      },
      refreshSeconds: 86400,
      cost: { currency: "GBP", minorUnits: 0 },
      validation: "Domestic UPRN, postcode, building and unit must agree on search and detail",
      normalisation: "Allowlisted certificate fields by descending registration date",
    },
    async fetch(q, signal) {
      const reference = uprn.parse(q.reference);
      if (
        !q.address ||
        !/^.+ [A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/.test(clean(q.address)) ||
        q.level === "room" ||
        (q.level === "dwelling") !== !!q.unit ||
        q.namespace !== "uprn" ||
        q.attribute !== "epc" ||
        !this.definition.jurisdictions.includes(q.country)
      )
        throw Error("Unresolved EPC target");
      const page = search.parse(
        await get("domestic/search?uprn=" + reference + "&page_size=50", signal),
      );
      if (!page.data.length) return new Response(null, { status: 404 });
      if (
        (page.pagination &&
          (page.pagination.totalPages > 1 || page.pagination.totalRecords !== page.data.length)) ||
        (page.data.length === 50 && !page.pagination)
      )
        throw Error("Incomplete EPC search");
      const rows = page.data
        .map((row) => {
          if (
            row.uprn !== reference ||
            !matches(q, row.postcode, [
              row.addressLine1,
              row.addressLine2,
              row.addressLine3,
              row.addressLine4,
            ])
          )
            throw Error("Ambiguous EPC identity");
          return {
            number: row.certificateNumber,
            date: z.iso.date().parse(row.registrationDate.split("T")[0]),
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      if (new Set(rows.map((r) => r.number)).size !== rows.length || rows[0].date === rows[1]?.date)
        throw Error("Ambiguous EPC order");
      const certificates = [];
      for (const row of rows.slice(0, 5)) {
        const { data: r } = z
          .object({ data: record })
          .parse(await get("certificate?certificate_number=" + row.number, signal));
        if (
          r.uprn !== reference ||
          (q.level === "building" && /\b(flat|apartment|maisonette)\b/i.test(r.dwelling_type ?? "")) ||
          (r.certificate_number && r.certificate_number !== row.number) ||
          r.registration_date !== row.date ||
          !matches(q, r.postcode, [
            r.address_line_1,
            r.address_line_2,
            r.address_line_3,
            r.address_line_4,
          ])
        )
          throw Error("EPC identity mismatch");
        certificates.push(mapRecord(row.number, r));
      }
      return Response.json({ reference, level: q.level, unit: q.unit, certificates });
    },
    validate: (input) => batch.parse(input),
    normalise(input) {
      const { certificates, ...identity } = batch.parse(input);
      return {
        ...identity,
        attribute: "epc",
        observedAt: certificates[0].lodged + "T00:00:00Z",
        original: certificates,
        normalised: { status: "known", value: encodeEpc(certificates) },
      };
    },
  };
}
