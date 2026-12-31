export const claimStates = ["pending", "verified", "rejected", "revoked"] as const;
export type ClaimSummary = Record<typeof claimStates[number], number> & { total: number };

export type Claim = { listingId: string; status: typeof claimStates[number]; reviewedAt: string | null };

// Keep only validated fields. An unavailable or malformed response is never an empty portfolio.
export function claimHistory(value: unknown) {
  const records: Claim[] = [];
  if (!value || typeof value !== "object" || !("claims" in value) || !Array.isArray(value.claims)) return null;
  const ids = new Set<string>();
  const counts = { total: value.claims.length, pending: 0, verified: 0, rejected: 0, revoked: 0 };
  for (const claim of value.claims) {
    if (!claim || typeof claim !== "object") return null;
    const { listingId, status, reviewedAt } = claim;
    const state = claimStates.find(key => key === status);
    if (!state || typeof listingId !== "string" ||
      !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(listingId) ||
      ids.has(listingId.toLowerCase()) ||
      (reviewedAt !== null && (typeof reviewedAt !== "string" || !Number.isFinite(Date.parse(reviewedAt))))) return null;
    ids.add(listingId.toLowerCase());
    records.push({ listingId: listingId.toLowerCase(), status: state, reviewedAt });
    counts[state]++;
  }
  return { claims: counts, records };
}

export function claimSummary(value: unknown): ClaimSummary | null {
  return claimHistory(value)?.claims ?? null;
}
