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

export type Area = string;

export function normalizeAreas(value: unknown): Area[] {
  if (!Array.isArray(value)) return [];
  const unique = new Map<string, string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const area = item.trim();
    const key = area.toLowerCase();
    if (!area || area.length > 100 || unique.has(key)) continue;
    unique.set(key, areas.find(name => name.toLowerCase() === key) ?? area);
    if (unique.size === 5) break;
  }
  return [...unique.values()];
}
