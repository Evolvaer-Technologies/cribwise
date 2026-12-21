import "server-only";
import { z } from "zod";
import { EntityIdSchema, PropertyPassportSchema, EvidenceTimeSchema } from "@evolvaer/contracts";
import { boundedJson } from "../ai/input";
import { passportRequest } from "../passport";

const price = z.number().nonnegative().max(100000000).nullish();
const option = z.object({
  weeklyRent: price,
  deposit: price,
  bills: z.enum(["included", "excluded", "partial", "unknown"]).optional(),
  contractWeeks: z.int().positive().max(104).nullish(),
  commuteMinutes: z.int().min(0).max(240).nullish(),
});
const comparison = z.object({
  item_id: EntityIdSchema,
  updated_at: EvidenceTimeSchema,
  options: z.array(option).min(2).max(50),
});
const groupComparison = z.object({
  id: EntityIdSchema,
  title: z.string().min(1).max(160),
  updated_at: EvidenceTimeSchema,
  option_a: z.object({
    displayName: z.string().min(1).max(100),
    rent: price,
    deposit: price,
    bills: z.enum(["included", "excluded", "partial", "unknown"]).optional(),
    contractWeeks: z.number().int().positive().max(104).nullish(),
    commuteMinutes: z.number().int().min(0).max(240).nullish(),
  }),
  option_b: z.object({
    displayName: z.string().min(1).max(100),
    rent: price,
    deposit: price,
    bills: z.enum(["included", "excluded", "partial", "unknown"]).optional(),
    contractWeeks: z.number().int().positive().max(104).nullish(),
    commuteMinutes: z.number().int().min(0).max(240).nullish(),
  }),
});
const access = z.object({ item_id: EntityIdSchema, origin: z.literal("user_private") });
const user = z.object({ id: EntityIdSchema, is_anonymous: z.literal(false).optional() });
const housingProfile = z.object({
  id: EntityIdSchema,
  version: z.number().int().positive(),
  household_type: z.enum([
    "individual", "couple", "family", "student", "professional", "shared_household", "custom",
  ]),
});
const locationComparison = z.object({
  id: EntityIdSchema,
  locationIds: z.array(EntityIdSchema).min(2).max(10),
});

export async function authorizedSources(
  request: Request,
  ids: {
    propertyId?: string;
    comparisonId?: string;
    groupId?: string;
    locationComparisonId?: string;
    housingProfileId?: string;
    housingProfileVersion?: number;
    includeHousingPreferences?: true;
  },
) {
  const authorization = request.headers.get("authorization");
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!authorization || !/^Bearer [^\s,]{1,8192}$/i.test(authorization) || !key || !url)
    throw Error("Unavailable");
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
  const headers = { authorization, apikey: key };
  async function read(endpoint: URL) {
    const response = await fetch(endpoint, { headers, signal, redirect: "error", cache: "no-store" });
    if (!response.ok) throw Error("Unavailable");
    return boundedJson(response, 131072, signal);
  }
  const principal = user.parse(await read(new URL("/auth/v1/user", url)));
  if (
    ids.housingProfileId &&
    (!ids.includeHousingPreferences || ids.housingProfileVersion === undefined)
  ) throw Error("Unavailable");
  async function profile() {
    if (!ids.housingProfileId) return null;
    const endpoint = new URL("/rest/v1/cribwise_housing_profiles", url);
    endpoint.search = new URLSearchParams({
      id: "eq." + ids.housingProfileId,
      account_id: "eq." + principal.id,
      version: "eq." + ids.housingProfileVersion,
      select: "id,version,household_type",
      limit: "1",
    }).toString();
    const rows = z.array(z.unknown()).length(1).parse(await read(endpoint));
    const row = housingProfile.parse(rows[0]);
    if (row.id !== ids.housingProfileId || row.version !== ids.housingProfileVersion)
      throw Error("Unavailable");
    return { id: row.id, version: row.version, householdType: row.household_type };
  }
  async function areaComparison() {
    if (!ids.locationComparisonId) return null;
    const response = await fetch(new URL("/rest/v1/rpc/cribwise_community_read", url), {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ p_query: { tab: "AreaComparisons" } }),
      signal,
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) throw Error("Unavailable");
    const rows = z.array(z.unknown()).max(1000).parse(await boundedJson(response, 131072, signal));
    const row = rows.find((item) =>
      item !== null && typeof item === "object" && "id" in item &&
      item.id === ids.locationComparisonId,
    );
    if (!row) throw Error("Unavailable");
    const parsed = locationComparison.parse(row);
    return { id: parsed.id, locationIds: parsed.locationIds };
  }
  async function library(details: boolean) {
    if (ids.groupId) {
      const endpoint = new URL("/rest/v1/cribwise_group_comparisons", url);
      endpoint.search = new URLSearchParams({
        id: "eq." + ids.comparisonId,
        group_id: "eq." + ids.groupId,
        select: "id,title,updated_at:created_at,option_a,option_b",
        limit: "1",
      }).toString();
      const rows = z.array(z.unknown()).length(1).parse(await read(endpoint));
      const row = groupComparison.parse(rows[0]);
      if (row.id !== ids.comparisonId) throw Error("Unavailable");
      if (!details) return { item_id: row.id, origin: "user_private" as const };
      return {
        item_id: row.id,
        updated_at: row.updated_at,
        options: [row.option_a, row.option_b].map(option => ({
          weeklyRent: option.rent ?? null,
          deposit: option.deposit ?? null,
          bills: option.bills,
          contractWeeks: option.contractWeeks ?? null,
          commuteMinutes: option.commuteMinutes ?? null,
        })),
      };
    }
    const endpoint = new URL("/rest/v1/cribwise_library", url);
    endpoint.search = new URLSearchParams({
      user_id: "eq." + principal.id,
      kind: "eq.comparison",
      item_id: "eq." + ids.comparisonId,
      "payload->>origin": "eq.user_private",
      select: details
        ? "item_id,updated_at,options:payload->options"
        : "item_id,origin:payload->>origin",
      limit: "1",
    }).toString();
    const rows = z
      .array(z.unknown())
      .length(1)
      .parse(await read(endpoint));
    const row = details ? comparison.parse(rows[0]) : access.parse(rows[0]);
    if (row.item_id !== ids.comparisonId) throw Error("Unavailable");
    return row;
  }
  async function passport(section: "identity" | "evidence" | "offers", offset = 0) {
    const input = new Request(
      "https://context.invalid/?section=" + section + "&limit=50&offset=" + offset,
      {
        headers,
        signal,
      },
    );
    const result = await passportRequest(input, ids.propertyId!);
    if (!result.ok) throw Error("Unavailable");
    const page = PropertyPassportSchema.parse(await result.json());
    if (page.identity.id !== ids.propertyId || page.section !== section) throw Error("Unavailable");
    return page;
  }
  // The RPC orders all attributes together, so later pages may contain competing claims.
  async function evidence() {
    const first = await passport("evidence");
    const records = [...first.facts];
    let offset = first.nextOffset;
    for (let pages = 1; offset !== null && pages < 3; pages++) {
      const next = await passport("evidence", offset);
      if (next.canonicalId !== first.canonicalId) throw Error("Unavailable");
      records.push(...next.facts);
      offset = next.nextOffset;
    }
    return { ...first, facts: records, nextOffset: offset };
  }
  // Authorize all targets before reading any detail. RLS runs again on every read.
  const [identity, , profileContext, locationContext] = await Promise.all([
    ids.propertyId ? passport("identity") : null,
    ids.comparisonId ? library(false) : null,
    profile(),
    areaComparison(),
  ]);
  return {
    principalId: principal.id,
    identity: identity
      ? { ...identity.identity, canonicalId: identity.canonicalId }
      : undefined,
    profile: profileContext,
    locationComparison: locationContext,
    evidence,
    offers: () => passport("offers"),
    comparison: async () => comparison.parse(await library(true)),
  };
}
