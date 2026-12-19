import { z } from "zod";
import { normaliseAddress, normaliseUKPostcode } from "@evolvaer/property-core";
import { PropertyAddressSchema } from "@evolvaer/contracts";

export const kinds = {
  country: "Country",
  region: "Region",
  city: "City",
  town: "Town",
  neighbourhood: "Neighbourhood",
  district: "Postcode district",
  topic: "Housing topic",
};
export const slug = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const preference = z.strictObject({
  joined: z.boolean(),
  following: z.boolean(),
  notifications: z.enum(["off", "digest", "all"]),
});
export const space = preference.extend({
  slug,
  name: z.string().trim().min(1).max(90),
  kind: z.enum(Object.keys(kinds) as (keyof typeof kinds)[]),
  parent: slug.nullable(),
});
export type Space = z.infer<typeof space>;
export type SpaceChange =
  | { field: "joined" | "following"; value: boolean }
  | { field: "notifications"; value: Space["notifications"] };
export type FeedScope = { space?: Space; following?: boolean; descendants?: boolean };

export function ancestors(item: Space, directory: Space[]) {
  const result: Space[] = [];
  const seen = new Set([item.slug]);
  let parent = item.parent;
  while (parent && !seen.has(parent)) {
    const row = directory.find((s) => s.slug === parent);
    if (!row) break;
    result.unshift(row);
    seen.add(parent);
    parent = row.parent;
  }
  return result;
}

// Use the property resolver's address normalisation without querying a geocoder.
// The typed postcode never leaves the input component.
function key(name: string) {
  if (!name.trim()) return "";
  return (
    normaliseAddress(PropertyAddressSchema.parse({ precision: "locality", locality: name })).locality ??
    ""
  );
}
export function discover(directory: Space[], input: string, kind: string) {
  const code = normaliseUKPostcode(input)?.split(" ")[0];
  const search = key(input);
  return directory.filter((row) => {
    if (kind && row.kind !== kind) return false;
    if (code) return row.kind === "district" && row.name === code;
    if (!search) return true;
    if (row.kind === "district" && /^[a-z]{1,2}\d[\da-z]?$/.test(search))
      return key(row.name) === search;
    return (
      key(row.name).includes(search) ||
      ancestors(row, directory).some((s) => key(s.name).includes(search))
    );
  });
}
