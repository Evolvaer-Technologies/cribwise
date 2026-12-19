import { z } from "zod";
import {
  EntityIdSchema,
  EvidenceVisibilitySchema,
  PropertyAddressSchema,
  PropertyIdentifierSchema,
  PropertyTargetSchema,
  RentalOfferSchema,
} from "@evolvaer/contracts";
import { IdentityRecordSchema, type IdentityRecord } from "@evolvaer/property-core";
import { privateInput, publishedId } from "./data-origin";
import { normalizeLocalComparisons, optionSide } from "./local-comparisons";

export class LegacyInputError extends Error {}
export class LegacyScopeError extends LegacyInputError {}
const text = z.string().refine((value) => !!value.trim());
const number = z.number().nonnegative();
const inputNumber = z
  .union([
    number,
    z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .transform(Number)
      .pipe(number),
    z.literal("").transform(() => null),
  ])
  .nullish();
const fields = z.object({
  address: PropertyAddressSchema.optional(),
  name: z.string().optional(),
  displayName: z.string().optional(),
  area: z.string().optional(),
  rent: number.nullish(),
  weeklyRent: inputNumber,
  contractWeeks: inputNumber,
  weeks: number.nullish(),
  deposit: inputNumber,
  bills: z.union([z.string(), number]).nullish(),
  sourceUrl: z.string().optional(),
  listingUrl: z.string().optional(),
  listing_url: z.string().optional(),
  ambiguous: z.boolean().optional(),
  price: z
    .object({
      amount: number,
      period: z.enum(["weekly", "monthly"]),
      basis: z.enum(["person", "room", "property", "unknown"]),
    })
    .optional(),
});
export const LegacyScopeSchema = z.strictObject({
  scopeId: EntityIdSchema,
  visibility: z.union([EvidenceVisibilitySchema, z.strictObject({ scope: z.literal("guest") })]),
});
export type LegacyScope = z.infer<typeof LegacyScopeSchema>;
const source = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("published"),
    record: z
      .object({
        id: text,
        published: z.boolean().optional(),
        origin: z.literal("published_listing").optional(),
      })
      .passthrough(),
  }),
  z.object({ kind: z.enum(["manual", "import"]), id: text, record: z.record(z.string(), z.unknown()) }),
  z.object({ kind: z.literal("comparison"), record: z.unknown() }),
  z.object({
    kind: z.literal("backup"),
    record: z.object({
      format: z.literal("cribwise-comparisons-v1"),
      origin: z.literal("user_private").optional(),
      comparisons: z.array(z.unknown()).min(1).max(200),
    }),
  }),
  z.object({
    kind: z.literal("library"),
    record: z.object({
      kind: z.enum(["house", "tray", "comparison"]),
      item_id: text,
      user_id: EntityIdSchema.optional(),
      payload: z.unknown(),
    }),
  }),
  z.object({
    kind: z.literal("group"),
    record: z.object({
      id: text,
      group_id: EntityIdSchema.optional(),
      origin: z.literal("user_shared").optional(),
      option_a: z.unknown(),
      option_b: z.unknown(),
    }),
  }),
]);
const partialOffer = RentalOfferSchema.omit({ id: true, target: true, original: true });
function project(
  scope: LegacyScope,
  namespace: string,
  id: string,
  side: string | undefined,
  raw: unknown,
) {
  const group = namespace === "group",
    published = namespace === "published";
  const bookmark = namespace === "house" || namespace === "tray";
  const origin = published ? "published_listing" : group ? "user_shared" : "user_private";
  const f = fields.parse(raw);
  if (
    !bookmark &&
    !group &&
    !published &&
    !f.name?.trim() &&
    !f.area?.trim() &&
    !f.address &&
    !f.price &&
    f.weeklyRent == null &&
    !f.sourceUrl
  )
    throw new LegacyInputError("Empty property");
  if (!published && !group && !privateInput(raw)) throw new LegacyScopeError("Non-private input");
  if (
    group &&
    (!f.displayName?.trim() ||
      (raw && typeof raw === "object" && "origin" in raw && raw.origin !== "user_shared"))
  )
    throw new LegacyInputError("Invalid group option");
  if (published && (!f.name?.trim() || !f.rent)) throw new LegacyInputError("Invalid listing");
  const candidate =
    namespace === "import" &&
    !f.ambiguous &&
    (f.weeklyRent === undefined || (f.price?.period === "weekly" && f.price.amount === f.weeklyRent))
      ? f.price
      : undefined;
  const amount =
    group || published
      ? f.rent
      : namespace === "import"
        ? (candidate?.amount ?? f.weeklyRent)
        : f.weeklyRent;
  const weeks = published ? f.weeks : f.contractWeeks;
  const unknown = { status: "unknown" };
  const offer = bookmark
    ? null
    : partialOffer.parse({
        origin,
        offerType: "unknown",
        rent:
          amount == null
            ? unknown
            : {
                status: "known",
                value: {
                  amount,
                  currency: "GBP",
                  period: candidate?.period === "monthly" ? "month" : "week",
                  basis: candidate?.basis ?? "unknown",
                },
              },
        contract:
          weeks && Number.isInteger(weeks)
            ? { status: "known", value: { amount: weeks, unit: "week" } }
            : unknown,
        bills:
          published && typeof f.bills === "number"
            ? { status: "known", value: f.bills === 0 ? "included" : "excluded" }
            : ["included", "excluded", "partial"].includes(String(f.bills))
              ? { status: "known", value: f.bills }
              : unknown,
      });
  const area = f.area?.trim();
  const address =
    f.address ??
    PropertyAddressSchema.parse(
      area ? { precision: "locality", locality: area } : { precision: "unknown" },
    );
  const identifier = PropertyIdentifierSchema.parse({
    kind: "provider",
    namespace: "cribwise:" + namespace,
    value: JSON.stringify([id, side ?? null]),
  });
  return {
    scope,
    origin,
    legacy: { namespace, id, side },
    identifier,
    address,
    offer,
    deposit: f.deposit ?? null,
    name: group ? f.displayName : f.name,
    sourceUrl: published ? (f.listingUrl ?? f.listing_url) : f.sourceUrl,
    original: structuredClone(raw),
    target: null,
  };
}
export type LegacyProjection = ReturnType<typeof project>;

// The caller supplies the authorised scope independently of the untrusted payload.
export function adaptLegacy(input: unknown, authority: LegacyScope): LegacyProjection[] {
  const scope = LegacyScopeSchema.parse(authority),
    v = scope.visibility;
  const item = source.parse(input),
    r = item.record;
  if (item.kind === "published") {
    const row = item.record;
    if (
      v.scope !== "public" ||
      !publishedId(row.id) ||
      row.published === false ||
      (!row.published && !row.origin)
    )
      throw new LegacyScopeError("Unpublished listing");
    return [project(scope, item.kind, row.id, undefined, row)];
  }
  if (item.kind === "group") {
    const row = item.record;
    if (v.scope !== "group_shared" || (row.group_id && row.group_id !== v.groupId))
      throw new LegacyScopeError("Group mismatch");
    return [row.option_a, row.option_b].map((option, i) =>
      project(scope, item.kind, row.id, optionSide(i), option),
    );
  }
  if (v.scope !== "private" && v.scope !== "guest")
    throw new LegacyScopeError("Personal scope required");
  if (item.kind === "manual" || item.kind === "import")
    return [project(scope, item.kind, item.id, undefined, r)];
  function comparison(value: unknown, expectedId?: string) {
    const [record] = normalizeLocalComparisons([value]);
    if (!record?.id.trim() || (expectedId !== undefined && record.id !== expectedId))
      throw new LegacyInputError("Invalid comparison");
    return record.options.map((_, i) =>
      project(
        scope,
        "comparison",
        record.id,
        optionSide(i),
        (value as { options: unknown[] }).options[i],
      ),
    );
  }
  if (item.kind === "library") {
    const row = item.record;
    if (v.scope !== "private" || (row.user_id && row.user_id !== v.ownerId))
      throw new LegacyScopeError("Owner mismatch");
    if (row.kind === "comparison") return comparison(row.payload, row.item_id);
    if (!publishedId(row.item_id)) throw new LegacyScopeError("Invalid bookmark");
    return [project(scope, row.kind, row.item_id, undefined, {})];
  }
  if (item.kind === "backup") return item.record.comparisons.flatMap((c) => comparison(c));
  return comparison(r);
}

// Only a separately authorised, reviewed sidecar can produce a targeted offer.
export function linkLegacy(row: LegacyProjection, identity: IdentityRecord, offerId?: string) {
  const entity = IdentityRecordSchema.parse(identity);
  if (
    row.scope.visibility.scope === "guest" ||
    entity.scopeId !== row.scope.scopeId ||
    JSON.stringify(entity.visibility) !== JSON.stringify(row.scope.visibility) ||
    entity.origin === "demo"
  )
    throw new LegacyScopeError("Identity scope mismatch");
  if (
    !entity.identifiers?.some(
      (i) =>
        i.kind === row.identifier.kind &&
        i.namespace === row.identifier.namespace &&
        i.value === row.identifier.value,
    )
  )
    throw Error("Missing reviewed legacy identifier");
  const target = PropertyTargetSchema.parse({ level: entity.level, id: entity.id });
  return {
    ...row,
    target,
    linkedOffer:
      row.offer && offerId ? RentalOfferSchema.parse({ ...row.offer, target, id: offerId }) : null,
  };
}
