import "server-only";
import type { ProductName } from "@evolvaer/contracts";

const evidence = { source: "Kribwise synthetic", observedAt: "2026-01-01T00:00:00Z",
  validUntil: "2099-01-01T00:00:00Z", attribution: "Synthetic example only", retentionSeconds: 0,
  redistribution: true, display: true, commercialProcessing: true };
const fixtures = [1, 2].map(n => ({
  reference: "00000000-0000-4000-8000-00000000000" + n,
  area: "Example district " + n, basis: "property", weeklyMinor: 15000 * n, evidence,
}));
export function synthetic(name: ProductName | undefined, ref: string | undefined, after?: string) {
  return fixtures.filter(x => (!ref || x.reference === ref.toLowerCase()) &&
    (!after || x.reference > after.toLowerCase())).map(x => {
    if (!name || name === "true-cost") return x;
    const facts = name === "locations" ? { stepFree: null, stationWalkMinutes: 8, amenitiesWalkMinutes: 12 } :
      name === "community" ? { quietPercent: 60 } :
      { bedrooms: x.weeklyMinor / 15000, garden: x.weeklyMinor > 15000 };
    return { ...x, facts, additional: evidence };
  });
}
