import { z } from "zod";
import { knowledgeContent } from "@evolvaer/contracts";
const text = z.string().min(1);
export const statement = z.strictObject({
  text,
  evidenceIds: z.array(text),
  calculationVersion: text.optional(),
});
export const explanation = z.strictObject({
  title: text,
  summary: text,
  supportingFacts: z.array(statement),
  personalImplications: z.array(text).min(1),
  uncertainties: z.array(text),
  recommendedQuestions: z.array(text).min(1),
  evidenceIds: z.array(text),
  knowledgeReferences: z.array(knowledgeContent.pick({ id: true, version: true, sources: true })),
  mode: z.enum(["deterministic", "assisted"]),
});

export type Answer = z.infer<typeof explanation>;
