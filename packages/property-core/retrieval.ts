import type { Prepared } from "./normalise";

const radius = 6371000;
type Point = NonNullable<Prepared["coordinates"]>;

// Earth-centred metres keep neighbouring cells adjacent across the date line.
function position(point: Point) {
  const lat = (point.latitude * Math.PI) / 180,
    lon = (point.longitude * Math.PI) / 180;
  return [
    radius * Math.cos(lat) * Math.cos(lon),
    radius * Math.cos(lat) * Math.sin(lon),
    radius * Math.sin(lat),
  ];
}

export function distance(a: Point, b: Point) {
  const p = position(a),
    q = position(b);
  const chord = Math.hypot(...p.map((v, i) => v - q[i]));
  return 2 * radius * Math.asin(Math.min(1, chord / (2 * radius)));
}

function keys(r: Prepared, query: boolean) {
  const result = new Set<string>();
  function add(...parts: (string | number)[]) {
    result.add(JSON.stringify([r.partition, ...parts]));
  }
  for (const key of r.identifiers) add("id", key.kind, key.namespace, key.value);
  if (r.buildingIdentifier) add("buildingId", r.buildingIdentifier);
  if (r.street) {
    for (const building of [r.buildingNumber, r.buildingName]) {
      if (building && r.unit) add("unit", r.street, building, r.unit);
      if (building) add("building", r.street, building);
    }
    if (r.locality) add("street", r.street, r.locality);
  }
  if (r.postcode) add("postcode", r.postcode);
  if (r.coordinates) {
    const [x, y, z] = position(r.coordinates).map((v) => Math.floor(v / 100));
    const offsets = query ? [-1, 0, 1] : [0];
    for (const i of offsets)
      for (const j of offsets) for (const k of offsets) add("geo", x + i, y + j, z + k);
  }
  return result;
}

export function buildIndex(records: Prepared[]) {
  const buckets = new Map<string, Prepared[]>();
  const seen = new Set<string>();
  for (const row of [...records].sort((a, b) => (a.id < b.id ? -1 : a.id === b.id ? 0 : 1))) {
    if (seen.has(row.id)) throw new Error("Duplicate identity ID");
    seen.add(row.id);
    for (const key of keys(row, false)) {
      const bucket = buckets.get(key) ?? [];
      bucket.push(row);
      buckets.set(key, bucket);
    }
  }
  return (query: Prepared) => {
    const hits = new Set<Prepared>();
    const lists = [...keys(query, true)]
      .map((k) => buckets.get(k))
      .filter((list) => list !== undefined)
      .sort((a, b) => a.length - b.length);
    for (const list of lists) {
      for (const row of list) {
        if (row.id === query.id || hits.has(row)) continue;
        if (hits.size === 100) return { hits, truncated: true };
        hits.add(row);
      }
    }
    return { hits, truncated: false };
  };
}
