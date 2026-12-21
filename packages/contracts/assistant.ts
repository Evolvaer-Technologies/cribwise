import { z } from "zod";
import { EntityIdSchema } from "./property";
import { explanation } from "./explanation-response";
import { MoneySchema } from "./financial";
import { trueCostInput } from "./true-cost/engine";

export const assistantFinancialCalculation = z.strictObject({
  version: z.string().min(1),
  monthlyCost: MoneySchema.nullable(),
  annualisedCost: MoneySchema.nullable(),
  contractCost: MoneySchema.nullable(),
  upfrontCashRequirement: MoneySchema.nullable(),
  refundableDeposit: MoneySchema.nullable(),
  unknownExpenseCategories: z.array(z.string().min(1)),
  assumptions: z.array(z.string().min(1)),
});

export const assistantToolName = z.enum([
  "explain_housing",
  "viewing_checklist",
  "property_intelligence",
  "financial_calculation",
  "transport",
  "community_observations",
  "comparison",
  "evidence_retrieval",
]);
export const assistantContext = z.strictObject({
  propertyId: EntityIdSchema.optional(),
  comparisonId: EntityIdSchema.optional(),
  groupId: EntityIdSchema.optional(),
  locationComparisonId: EntityIdSchema.optional(),
  housingProfileId: EntityIdSchema.optional(),
  housingProfileVersion: z.number().int().positive().optional(),
  includeHousingPreferences: z.literal(true).optional(),
  topic: z.string().min(1).max(64).optional(),
}).refine(context => !context.groupId || (!!context.comparisonId && !context.propertyId))
  .refine(context => !context.housingProfileId ||
    (context.includeHousingPreferences === true && context.housingProfileVersion !== undefined))
  .refine(context => !context.housingProfileVersion || !!context.housingProfileId)
  .refine(context => !context.includeHousingPreferences || !!context.housingProfileId);
export const assistantRequest = z.strictObject({
  tool: assistantToolName,
  context: assistantContext,
  question: z.string().trim().min(1).max(500),
  allowAI: z.boolean().default(false),
  financialInput: trueCostInput.optional(),
}).refine((request) => request.tool === "financial_calculation" || !request.financialInput);
const assistantClaim = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1),
  evidenceIds: z.array(z.string().min(1)).max(100),
  calculationVersion: z.string().min(1).optional(),
});
const assistantEvidence = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
});
const assistantCalculation = z.strictObject({
  id: z.string().min(1),
  version: z.string().min(1),
  statement: z.string().min(1),
});
const assistantContextReference = z.strictObject({
  propertyId: EntityIdSchema.nullable(),
  comparisonId: EntityIdSchema.nullable(),
  groupId: EntityIdSchema.nullable(),
  locationComparisonId: EntityIdSchema.nullable(),
  housingProfileId: EntityIdSchema.nullable(),
  housingProfileVersion: z.number().int().positive().nullable(),
});
const assistantSuggestedAction = z.strictObject({
  id: z.string().min(1),
  kind: z.literal("ask_question"),
  label: z.string().min(1),
  requiresConfirmation: z.literal(false),
});
export const assistantResponse = z.strictObject({
  tool: assistantToolName,
  answer: explanation,
  financialCalculation: assistantFinancialCalculation.nullable(),
  claims: z.array(assistantClaim).max(100),
  evidence: z.array(assistantEvidence).max(100),
  calculations: z.array(assistantCalculation).max(100),
  context: assistantContextReference,
  suggestedActions: z.array(assistantSuggestedAction).max(20),
});
export const assistantMessage = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("user"), content: z.string().trim().min(1).max(500) }),
  z.strictObject({
    role: z.literal("assistant"),
    content: explanation,
    financialCalculation: assistantFinancialCalculation.optional(),
    claims: assistantResponse.shape.claims.optional(),
    evidence: assistantResponse.shape.evidence.optional(),
    calculations: assistantResponse.shape.calculations.optional(),
    context: assistantContextReference.optional(),
    suggestedActions: assistantResponse.shape.suggestedActions.optional(),
  }),
]);
export const assistantConversation = z.strictObject({
  id: EntityIdSchema,
  groupId: EntityIdSchema.nullable(),
  messages: z.array(assistantMessage).max(20),
  expiresAt: z.iso.datetime(),
});
export type AssistantToolName = z.infer<typeof assistantToolName>;
export type AssistantContext = z.infer<typeof assistantContext>;
export type AssistantMessage = z.infer<typeof assistantMessage>;
export type AssistantRequest = z.infer<typeof assistantRequest>;
export type AssistantResponse = z.infer<typeof assistantResponse>;
