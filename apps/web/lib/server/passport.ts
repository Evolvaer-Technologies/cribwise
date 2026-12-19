import "server-only";
import { z } from "zod";
import {
  EntityIdSchema,
  CorrectionSchema,
  CorrectionReceiptSchema,
  PassportSectionSchema,
  PassportSections,
  PropertyPassportSchema,
  PassportFactSchema,
  PassportInsightSchema,
  PassportOfferSchema,
  type PropertyPassport,
  type PassportSection,
  type Database,
} from "@evolvaer/contracts";
import { boundedJson, InvalidInput } from "./ai/input";

const raw = PropertyPassportSchema.pick({ identity: true, canonicalId: true, history: true }).extend({
  facts: z.array(z.unknown()).max(51),
  offers: z.array(z.unknown()).max(51),
  insights: z.array(z.unknown()).max(51),
});
const pageNumber = (min: number, max: number) =>
  z
    .string()
    .regex(/^(0|[1-9]\d{0,4})$/)
    .transform(Number)
    .pipe(z.int().min(min).max(max));
const params = z.strictObject({
  section: PassportSectionSchema.default("passport"),
  limit: pageNumber(1, 50).default(20),
  offset: pageNumber(0, 10000).default(0),
});

function safeRows<T>(rows: unknown[], schema: z.ZodType<T>) {
  return rows.flatMap((row) => {
    const parsed = schema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export function aggregatePassport(
  data: unknown,
  id: string,
  section: PassportSection,
  offset: number,
  limit: number,
): PropertyPassport {
  const input = raw.parse(data);
  if (input.identity.id !== id) throw Error("Unexpected property");
  const full = section === "passport";
  const factPage = section === "history" || section === "evidence";
  const facts =
    full || factPage
      ? safeRows(full ? input.facts : input.facts.slice(0, limit), PassportFactSchema)
      : [];
  const offers =
    full || section === "offers" ? safeRows(input.offers.slice(0, limit), PassportOfferSchema) : [];
  const insights =
    full || section === "insights"
      ? safeRows(input.insights.slice(0, limit), PassportInsightSchema)
      : [];
  const history = full ? input.history : [];
  const missing: PropertyPassport["missing"] = [];
  if (full) {
    for (const category of Object.keys(PassportSections) as (keyof typeof PassportSections)[]) {
      const keys: readonly string[] = PassportSections[category];
      if (
        category === "characteristics" &&
        (input.identity.physicalType !== "unknown" || input.identity.occupancy !== "unknown")
      )
        continue;
      if (category === "rent" && offers.some((x) => x.priceStatus === "known")) continue;
      if (
        !facts.some(
          (x) =>
            x.value !== null &&
            (keys.includes(x.attribute) || (category === "community" && x.source === "community")),
        )
      )
        missing.push(category);
    }
    if (!offers.length) missing.push("offers");
    if (!insights.length) missing.push("insights");
    if (!history.length) missing.push("history");
    if (!facts.length) missing.push("evidence");
  }
  const moreOffers = (full || section === "offers") && input.offers.length > limit;
  const moreInsights = (full || section === "insights") && input.insights.length > limit;
  const more = (factPage && input.facts.length > limit) || moreOffers || moreInsights;
  return PropertyPassportSchema.parse({
    identity: input.identity,
    canonicalId: input.canonicalId,
    section,
    facts,
    offers,
    history,
    insights,
    missing,
    nextOffset: !full && more && offset + limit <= 10000 ? offset + limit : null,
    moreOffers,
    moreInsights,
  });
}

function respond(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Vary: "Authorization",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
}
const fail = (status: number) =>
  respond(
    {
      error:
        status === 400
          ? "invalid_request"
          : status === 413
            ? "too_large"
            : status === 401
              ? "unauthorized"
              : status === 404
                ? "not_found"
                : status === 429
                  ? "rate_limited"
                  : "unavailable",
    },
    status,
  );

export async function passportRequest(request: Request, propertyId: string, submit = false) {
  const id = EntityIdSchema.safeParse(propertyId);
  const search = new URL(request.url).searchParams;
  const query = params.safeParse(Object.fromEntries(search));
  if (
    !id.success ||
    !query.success ||
    new Set(search.keys()).size !== search.size ||
    (submit && search.size)
  )
    return fail(400);
  const { section, limit, offset } = query.data;
  if (offset && ["overview", "identity", "passport"].includes(section)) return fail(400);
  const auth = request.headers.get("authorization");
  if ((auth !== null && !/^Bearer [^\s,]{1,8192}$/i.test(auth)) || (submit && !auth)) return fail(401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return fail(503);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
  try {
    const submission = submit
      ? CorrectionSchema.safeParse(await boundedJson(request, 4096, signal))
      : undefined;
    if (submission && !submission.success) return fail(400);
    const correction = submission?.data;
    const args: Database["public"]["Functions"]["cribwise_passport"]["Args"] = {
      p_id: id.data,
      p_section: submit ? "corrections" : section,
      p_offset: offset,
      p_limit: limit,
      p_field: correction?.attribute ?? "",
      p_note: correction?.note ?? "",
    };
    // Supabase validates the bearer JWT, sets auth.uid() and applies RLS in the same request.
    const result = await fetch(new URL("/rest/v1/rpc/cribwise_passport", url), {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal,
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        ...(auth ? { Authorization: auth } : {}),
      },
      body: JSON.stringify(args),
    });
    if (!result.ok) return fail([401, 429].includes(result.status) ? result.status : 503);
    const payload: unknown = await result.json();
    if (payload === null) return fail(404);
    if (z.strictObject({ limited: z.literal(true) }).safeParse(payload).success) return fail(429);
    if (submit) return respond(CorrectionReceiptSchema.parse(payload), 202);
    return respond(aggregatePassport(payload, id.data, section, offset, limit));
  } catch (error) {
    if (error instanceof InvalidInput) return fail(error.status);

    return fail(503);
  }
}
