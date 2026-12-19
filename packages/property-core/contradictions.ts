import { distance } from "./retrieval";
import type { Features, Feature } from "./features";
import type { Prepared } from "./normalise";

export function detectContradictions(f: Features, a: Prepared, b: Prepared) {
  const issues: { feature: Feature; blocking: boolean }[] = [];
  for (const feature of [
    "registry",
    "country",
    "buildingIdentifier",
    "buildingNumber",
    "parentUnit",
    "unit",
    "postcode",
    "floor",
    "locality",
    "physicalType",
    "bedrooms",
    "bathrooms",
    "buildingName",
  ] as const) {
    if (f[feature] !== 0) continue;
    const blocking =
      feature === "registry" ||
      feature === "country" ||
      feature === "buildingNumber" ||
      feature === "parentUnit" ||
      (feature === "unit" && !!a.unitConfirmed && !!b.unitConfirmed);
    issues.push({ feature, blocking });
  }
  if (
    a.coordinates &&
    b.coordinates &&
    distance(a.coordinates, b.coordinates) >
      500 + (a.coordinates.accuracyMetres ?? 0) + (b.coordinates.accuracyMetres ?? 0)
  )
    issues.push({ feature: "proximity", blocking: false });
  if (f.street !== null && f.street < 0.65) issues.push({ feature: "street", blocking: false });
  return issues;
}
export type Contradiction = ReturnType<typeof detectContradictions>[number];
