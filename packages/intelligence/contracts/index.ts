import { z } from "zod";
import {
  EntityIdSchema as id,
  PropertyTargetSchema,
  PropertyAddressSchema,
  EvidenceTimeSchema,
  PassportFieldSchema,
  EvidenceClaimSchema,
  MoneySchema,
} from "@evolvaer/contracts";

const slug = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/);
const precision = PropertyAddressSchema.shape.precision;
const required = z.string().trim().min(1).max(300);

export const requestSchema = z.strictObject({
  eventId: id,
  scopeId: id,
  target: PropertyTargetSchema,
  attribute: PassportFieldSchema,
  registryId: id,
  addressId: id,
});
export type EnrichmentRequest = z.infer<typeof requestSchema>;
export const identitySchema = z.strictObject({
  address: required.optional(),
  reference: required,
  namespace: slug,
  country: required,
  precision,
  unit: required.nullable(),
  visibility: z.enum(["private", "public", "group_shared", "restricted"]),
});
export type Identity = z.infer<typeof identitySchema>;
export const providerSchema = z.strictObject({
  id: slug,
  version: slug,
  source: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("personal"), origin: z.literal("user_private") }),
    z.strictObject({ type: z.literal("official"), origin: z.literal("official_source") }),
    z.strictObject({ type: z.literal("community"), origin: z.literal("community_public") }),
    z.strictObject({ type: z.literal("listing"), origin: z.literal("published_listing") }),
  ]),
  jurisdictions: z.array(required).min(1),
  attributes: z.array(PassportFieldSchema).min(1),
  namespace: slug,
  precision,
  privateScopeId: id.optional(),
  matchAddress: z.boolean().optional(),
  authentication: z.enum(["none", "api_key", "oauth", "bearer"]),
  limits: z.strictObject({
    perMinute: z.int().positive(),
    concurrent: z.int().min(1).max(8),
    timeoutMs: z.int().min(1).max(10000),
    attempts: z.int().min(1).max(3),
    maxBytes: z.int().positive().max(262144),
  }),
  licence: z.strictObject({
    review: z.enum(["pending", "synthetic", "approved"]),
    commercial: z.boolean(),
    storage: z.boolean(),
    redistribution: z.boolean(),
    derived: z.boolean(),
    cache: z.boolean(),
    requiresDisplayCredit: z.boolean(),
    attribution: required,
    retention: z.enum(["restricted", "unlimited"]),
    terms: required,
  }),
  refreshSeconds: z.int().positive().max(31536000),
  cost: MoneySchema,
  validation: required,
  normalisation: required,
});
export type ProviderDefinition = z.infer<typeof providerSchema>;
export type Lookup = Pick<Identity, "reference" | "namespace" | "unit" | "country" | "address"> & {
  level: EnrichmentRequest["target"]["level"];
  attribute: EnrichmentRequest["attribute"];
};
export const resultSchema = z.strictObject({
  reference: required,
  unit: required.nullable(),
  level: PropertyTargetSchema.shape.level,
  attribute: PassportFieldSchema,
  observedAt: EvidenceTimeSchema,
  expiresAt: EvidenceTimeSchema.optional(),
  original: z.json(),
  normalised: EvidenceClaimSchema.shape.normalised,
});
export type ProviderResult = z.infer<typeof resultSchema>;
export interface Provider {
  definition: ProviderDefinition;
  fetch(query: Readonly<Lookup>, signal: AbortSignal): Promise<Response>;
  validate(raw: unknown): unknown;
  normalise(validated: unknown): ProviderResult;
}
export type EvidenceWrite = {
  request: EnrichmentRequest;
  identity: Identity;
  provider: ProviderDefinition;
  result: ProviderResult;
  retrievedAt: string;
  validUntil: string;
};
export type Receipt = { status: "stored" | "cached" | "replayed"; evidenceId: string };
export interface EvidenceStore {
  identify(request: EnrichmentRequest): Promise<Identity | null>;
  lookup(
    request: EnrichmentRequest,
    identity: Identity,
    providers: ProviderDefinition[],
  ): Promise<Receipt | null>;
  ingest(write: EvidenceWrite): Promise<Receipt>;
}
