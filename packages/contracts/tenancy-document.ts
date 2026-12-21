import { z } from "zod";
import { EntityIdSchema } from "./property";

export const tenancyClause = z.strictObject({
  paragraph: z.int().positive(),
  page: z.int().positive().nullable().optional(),
  section: z.string().trim().min(1).max(120).nullable().optional(),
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
  expires_at: z.iso.datetime({ offset: true }),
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
  const normalised = text.replace(/\r\n?/g, "\n");
  const hasPageReferences = normalised.includes("\f") ||
    /^(?:<!--\s*page\s*[:#]?\s*\d+\s*-->|-{2,}\s*page\s+\d+\s*-{2,})$/im.test(normalised);
  const pageChunks = normalised.split("\f");
  const matches: TenancyClause[] = [];
  let paragraphNumber = 0;
  let section: string | null = null;
  for (const [chunkIndex, chunk] of pageChunks.entries()) {
    let page = hasPageReferences ? chunkIndex + 1 : null;
    for (const raw of chunk.split(/\n\s*\n/)) {
      const contentLines: string[] = [];
      for (const line of raw.split("\n")) {
        const pageMarker = line.trim().match(
          /^(?:<!--\s*page\s*[:#]?\s*(\d+)\s*-->|-{2,}\s*page\s+(\d+)\s*-{2,})$/i,
        );
        if (pageMarker) {
          page = Number(pageMarker[1] ?? pageMarker[2]);
          continue;
        }
        const headingMarker = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
        if (headingMarker) {
          section = headingMarker[1].slice(0, 120);
          continue;
        }
        contentLines.push(line);
      }
      const paragraph = contentLines.join(" ").replace(/[ \t]+/g, " ").trim();
      if (!paragraph) continue;
      paragraphNumber++;
      const category = categories.find(([pattern]) => pattern.test(paragraph));
      if (!category) continue;
      matches.push(tenancyClause.parse({
        paragraph: paragraphNumber,
        page,
        section,
        heading: category[1],
        excerpt: paragraph.slice(0, 800),
      }));
      if (matches.length >= 32) return matches;
    }
  }
  return matches;
}

export function explainTenancyClause(clause: TenancyClause) {
  const parsed = tenancyClause.parse(clause);
  const references = [
    parsed.page ? `page ${parsed.page}` : null,
    parsed.section ? `section "${parsed.section}"` : null,
    `paragraph ${parsed.paragraph}`,
  ].filter(Boolean);
  return {
    heading: parsed.heading,
    sourceReference: references.join(", "),
    documentStatement: `This passage from ${references.join(", ")} discusses ${parsed.heading.toLowerCase()}.`,
    questions: [categories.find(([, heading]) => heading === parsed.heading)?.[2] ??
      "Which part of this agreement should the landlord or a qualified adviser clarify?"],
    legalNotice:
      "This identifies wording in your document; it does not determine whether the clause is lawful or enforceable. Check current rules for your jurisdiction or ask a qualified adviser.",
  };
}
