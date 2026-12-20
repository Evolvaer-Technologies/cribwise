import type { Prepared } from "./normalise";
import { distance } from "./retrieval";

type Signal = number | null;
function compare(a?: string | number, b?: string | number): Signal {
  return a === undefined || b === undefined ? null : Number(a === b);
}

// Multiset Dice similarity retains repeated bigrams without quadratic edit matrices.
function streetSimilarity(a?: string, b?: string): Signal {
  if (!a || !b) return null;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const pairs = new Map<string, number>();
  for (let i = 1; i < a.length; i++) {
    const key = a.slice(i - 1, i + 1);
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }
  let common = 0;
  for (let i = 1; i < b.length; i++) {
    const key = b.slice(i - 1, i + 1),
      count = pairs.get(key) ?? 0;
    if (count) {
      common++;
      pairs.set(key, count - 1);
    }
  }
  return (2 * common) / (a.length + b.length - 2);
}

function authority(a: Prepared, b: Prepared, trusted: ReadonlySet<string>): Signal {
  let agreement: Signal = null;
  for (const x of a.identifiers) {
    if (x.kind !== "registry" || !trusted.has(x.namespace)) continue;
    for (const y of b.identifiers) {
      if (y.kind !== x.kind || y.namespace !== x.namespace) continue;
      if (y.value !== x.value) return 0;
      agreement = 1;
    }
  }
  return agreement;
}

const precision = {
  unknown: 0,
  country: 0,
  region: 0,
  locality: 0,
  postcode: 0,
  street: 0.5,
  building: 1,
  unit: 1,
};
const reliability = { low: 0, medium: 0.5, high: 1, unknown: 0 };
function known(value?: string) {
  return value === "unknown" || value === "other" ? undefined : value;
}

export function extract(a: Prepared, b: Prepared, trusted: ReadonlySet<string>) {
  const geo =
    a.coordinates && b.coordinates
      ? distance(a.coordinates, b.coordinates) +
        (a.coordinates.accuracyMetres ?? 0) +
        (b.coordinates.accuracyMetres ?? 0)
      : null;
  return {
    registry: authority(a, b, trusted),
    buildingIdentifier: compare(a.buildingIdentifier, b.buildingIdentifier),
    buildingNumber: compare(a.buildingNumber, b.buildingNumber),
    buildingName: compare(a.buildingName, b.buildingName),
    street: streetSimilarity(a.street, b.street),
    postcode: compare(a.postcode, b.postcode),
    country: compare(a.country, b.country),
    locality: compare(a.locality, b.locality),
    unit: compare(a.unit, b.unit),
    confirmedUnit: !a.unitConfirmed || !b.unitConfirmed ? null : compare(a.unit, b.unit),
    floor: compare(a.floor, b.floor),
    parentUnit: compare(a.parentUnit, b.parentUnit),
    proximity: geo === null ? null : geo <= 25 ? 1 : geo <= 100 ? 0.5 : 0,
    physicalType: compare(known(a.physicalType), known(b.physicalType)),
    bedrooms: compare(a.bedrooms, b.bedrooms),
    bathrooms: compare(a.bathrooms, b.bathrooms),
    precision:
      !a.precision || !b.precision || a.precision === "unknown" || b.precision === "unknown"
        ? null
        : Math.min(precision[a.precision], precision[b.precision]),
    reliability:
      !a.reliability || !b.reliability || a.reliability === "unknown" || b.reliability === "unknown"
        ? null
        : Math.min(reliability[a.reliability], reliability[b.reliability]),
  };
}
export type Features = ReturnType<typeof extract>;
export type Feature = keyof Features;
