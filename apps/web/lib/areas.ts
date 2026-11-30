export const areas = [
  "Hulme",
  "Rusholme",
  "Fallowfield",
  "Manchester city centre",
  "Salford",
  "Salford Quays",
  "Withington",
  "Oxford Road",
  "Moss Side",
] as const;

export type Area = (typeof areas)[number];

export const areaStorageKey = "cribwise-areas";

export function normalizeAreas(value: unknown): Area[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is Area => areas.includes(item as Area)))].slice(0, 5)
    : [];
}
