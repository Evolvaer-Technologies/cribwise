import { z } from "zod";
import { NonBlankTextSchema as text } from "./property";

export const knowledgeJurisdiction = z.enum(["England", "Scotland", "Wales", "Northern Ireland"]);
export const knowledgeCategory = z.enum([
  "energy",
  "tax",
  "tenancy",
  "utilities",
  "connectivity",
  "budget",
]);
const date = z.iso.date();
const words = z.array(text).min(1);
const reference = z.strictObject({
  name: text,
  url: z.url({ protocol: /^https$/ }).refine((value) => {
    const u = new URL(value);
    return !u.username && !u.password;
  }),
  checkedOn: date,
});
export const knowledgeContent = z.strictObject({
  id: z.string().regex(/^[a-z]+(?:-[a-z]+)*$/),
  version: z.int().positive(),
  topic: text,
  category: knowledgeCategory,
  definition: text,
  explanation: text,
  jurisdiction: z.array(knowledgeJurisdiction).min(1),
  effectiveDate: date,
  reviewDate: date,
  sources: z.array(reference).min(1),
  misconceptions: words,
  attributes: words,
  questions: words,
  purpose: z.literal("general_information"),
});
export const knowledgeEntry = knowledgeContent
  .extend({
    status: z.enum(["draft", "source_checked", "published", "withdrawn"]),
    approval: z
      .strictObject({
        reviewer: text,
        role: z.enum(["editor", "legal", "financial"]),
        approvedOn: date,
        reviewReference: text,
        contentHash: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .optional(),
  })
  .superRefine((entry, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (entry.reviewDate <= entry.effectiveDate) fail("Review deadline must follow the effective date");
    if (entry.status !== "published") {
      if (entry.approval) fail("Only publications carry approval");
      return;
    }
    const approval = entry.approval;
    if (!approval) return fail("Publication requires approval");
    const role =
      entry.category === "tenancy" || entry.category === "tax"
        ? "legal"
        : entry.category === "budget"
          ? "financial"
          : "editor";
    if (approval.role !== role) fail("Incorrect reviewer role");
    if (
      approval.approvedOn > entry.effectiveDate ||
      entry.sources.some((s) => s.checkedOn > approval.approvedOn)
    )
      fail("Check sources before approval and approve before release");
  });
export type KnowledgeEntry = z.infer<typeof knowledgeEntry>;
export type KnowledgeContent = z.infer<typeof knowledgeContent>;
export const knowledgeContext = z.strictObject({ jurisdiction: knowledgeJurisdiction, asOf: date });
export const knowledgeQuery = knowledgeContext.extend({
  category: knowledgeCategory.optional(),
  attributes: z.array(text).default([]),
  limit: z.int().min(1).max(20).default(5),
});
