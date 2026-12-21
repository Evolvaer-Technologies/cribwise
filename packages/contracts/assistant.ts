import { z } from "zod";
import { EntityIdSchema } from "./property";
import { explanation } from "./explanation-response";

export const assistantToolName = z.enum(["explain_housing", "viewing_checklist"]);
export const assistantContext = z.strictObject({
  propertyId: EntityIdSchema.optional(),
  comparisonId: EntityIdSchema.optional(),
  groupId: EntityIdSchema.optional(),
  topic: z.string().min(1).max(64).optional(),
}).refine(context => !context.groupId || (!!context.comparisonId && !context.propertyId));
export const assistantRequest = z.strictObject({
  tool: assistantToolName,
  context: assistantContext,
  question: z.string().trim().min(1).max(500),
  allowAI: z.boolean().default(false),
});
export const assistantResponse = z.strictObject({
  tool: assistantToolName,
  answer: explanation,
});
export const assistantMessage = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("user"), content: z.string().trim().min(1).max(500) }),
  z.strictObject({ role: z.literal("assistant"), content: explanation }),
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
