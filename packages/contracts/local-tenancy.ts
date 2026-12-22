import { extractTenancyClauses, tenancyDocumentUpload, type TenancyClause } from "./tenancy-document";
import { capability } from "./uk-market";
import type { MarketResult } from "./markets";

export function tenancyEvidence(jurisdiction: string, input: unknown): MarketResult<TenancyClause[]> {
  if (capability(jurisdiction, "tenancy") === "unavailable")
    return { status: "unavailable", reason: "unsupported_market" };
  const document = tenancyDocumentUpload.safeParse(input);
  if (!document.success) return { status: "unavailable", reason: "missing_document" };
  const value = extractTenancyClauses(document.data.content);
  return { status: "limited", reason: value.length ? "document_wording_only" : "no_matching_clauses", value };
}
