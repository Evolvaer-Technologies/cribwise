import { z } from "zod";
import { EntityIdSchema } from "./property";

export const tenancyClause = z.strictObject({
  paragraph: z.int().positive(),
  heading: z.string().trim().min(1).max(64),
  excerpt: z.string().trim().min(1).max(800),
});
export const tenancyDocumentUpload = z.strictObject({
  filename: z.string().trim().min(1).max(160).regex(/^[\p{L}\p{N} ._()-]+$/u)
    .refine(name => /\.(txt|md)$/i.test(name), "Upload a text or Markdown file."),
  content: z.string().trim().min(1).max(50000)
    .refine(text => new TextEncoder().encode(text).byteLength <= 100000,
      "The document must be no larger than 100 KB when encoded.")
    .refine(text => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text),
      "The document contains unsupported control characters."),
});
export const tenancyDocument = z.strictObject({
  id: EntityIdSchema,
  filename: z.string().min(1).max(160),
  clauses: z.array(tenancyClause).max(32),
  expires_at: z.iso.datetime(),
});
export type TenancyClause = z.infer<typeof tenancyClause>;
export type TenancyDocument = z.infer<typeof tenancyDocument>;

const categories: [RegExp, string, string][] = [
  [/\bbreak clause\b|\bearly termination\b/i, "Ending the tenancy", "What notice and conditions does the agreement specify for ending early?"],
  [/\bdeposit\b|\btenancy deposit\b/i, "Deposit", "Which deposit scheme and return process does the agreement name?"],
  [/\brepair\b|\bmaintenance\b|\bdisrepair\b/i, "Repairs and maintenance", "Who is responsible for this repair, and how should it be reported?"],
  [/\bnotice\b|\bnotice period\b/i, "Notice", "Which dates, method and notice period does the agreement specify?"],
  [/\brent\b|\brent increase\b/i, "Rent", "What amount, payment date and review process does the agreement specify?"],
  [/\baccess\b|\binspect(?:ion)?\b/i, "Access to the property", "What notice and access arrangements does the agreement describe?"],
  [/\bbills\b|\butilities\b/i, "Bills and utilities", "Which bills are included, and are any limits or extra charges described?"],
  [/\bpets?\b/i, "Pets", "What permission or conditions does the agreement describe for pets?"],
  [/\bfee\b|\bcharge\b/i, "Fees and charges", "What service or event does this charge relate to, and how is it calculated?"],
];

export function extractTenancyClauses(text: string): TenancyClause[] {
  const paragraphs = text.replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  const matches: TenancyClause[] = [];
  for (const [index, raw] of paragraphs.entries()) {
    const paragraph = raw.replace(/[ \t]+/g, " ").trim();
    if (!paragraph) continue;
    const category = categories.find(([pattern]) => pattern.test(paragraph));
    if (!category) continue;
    matches.push(tenancyClause.parse({
      paragraph: index + 1,
      heading: category[1],
      excerpt: paragraph.slice(0, 800),
    }));
    if (matches.length >= 32) break;
  }
  return matches;
}

export function explainTenancyClause(clause: TenancyClause) {
  const parsed = tenancyClause.parse(clause);
  return {
    heading: parsed.heading,
    documentStatement: `This passage from paragraph ${parsed.paragraph} discusses ${parsed.heading.toLowerCase()}.`,
    questions: [categories.find(([, heading]) => heading === parsed.heading)?.[2] ??
      "Which part of this agreement should the landlord or a qualified adviser clarify?"],
    legalNotice:
      "This identifies wording in your document; it does not determine whether the clause is lawful or enforceable. Check current rules for your jurisdiction or ask a qualified adviser.",
  };
}
