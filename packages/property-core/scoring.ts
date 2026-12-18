import type { Features, Feature } from "./features";
import type { Contradiction } from "./contradictions";

const weights: Record<Feature, number> = {
  registry: 85,
  buildingIdentifier: 10,
  buildingNumber: 20,
  buildingName: 10,
  street: 25,
  postcode: 15,
  country: 0,
  locality: 5,
  unit: 15,
  confirmedUnit: 0,
  parentUnit: 5,
  floor: 4,
  proximity: 7,
  physicalType: 4,
  bedrooms: 2,
  bathrooms: 2,
  precision: 5,
  reliability: 5,
};

export function score(features: Features, issues: Contradiction[]) {
  const points = (Object.keys(weights) as Feature[]).reduce(
    (sum, key) => sum + weights[key] * (features[key] ?? 0),
    0,
  );
  return Math.max(0, Math.min(100, Math.round(points) - issues.length * 12));
}
