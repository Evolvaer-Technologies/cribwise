import { areas } from "./areas";

export type Place = { name: string; detail: string; point: [number, number] };

// Approximate centres for the built-in shortcuts, available without a lookup.
const centres: Record<typeof areas[number], [number, number]> = {
  Hulme: [53.465, -2.251], Rusholme: [53.455, -2.225], Fallowfield: [53.445, -2.221],
  "Manchester city centre": [53.481, -2.243], Salford: [53.487, -2.29],
  "Salford Quays": [53.471, -2.294], Withington: [53.434, -2.23],
  "Oxford Road": [53.467, -2.234], "Moss Side": [53.456, -2.246],
};
export const shortcuts: Place[] = areas.map(name => ({
  name, detail: "Greater Manchester, UK", point: centres[name],
}));

type Feature = {
  properties?: { name?: string; city?: string; state?: string; country?: string };
  geometry?: { coordinates?: number[] };
};

export async function findPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "7");
  url.searchParams.set("lang", "en");
  for (const layer of ["city", "district", "locality", "county"]) url.searchParams.append("layer", layer);
  const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error("Area lookup unavailable");
  const { features }: { features: Feature[] } = await response.json();
  const places: Place[] = [];
  for (const feature of features) {
    const { name, city, state, country } = feature.properties ?? {};
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    if (typeof name !== "string" || !name.trim() || name.length > 100 ||
        !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const detail = [city && city !== name ? city : state, country].filter(Boolean).join(", ");
    if (!places.some(p => p.name === name && p.detail === detail)) places.push({ name, detail, point: [lat, lng] });
  }
  return places;
}
