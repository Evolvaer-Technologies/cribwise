import { boundedProviderJson } from "./ai/input";
import "server-only";
import { normaliseUKPostcode, type AddressProvider } from "@evolvaer/property-core";
import { z } from "zod";

const field = z
  .string()
  .trim()
  .max(512)
  .nullish()
  .transform((value) => value || undefined);
const responseSchema = z.object({
  code: z.literal(2000),
  result: z
    .array(
      z.object({
        postcode: z.string(),
        building_number: field,
        building_name: field,
        sub_building_name: field,
        thoroughfare: field,
        post_town: field,
        uprn: field,
      }),
    )
    .max(1000),
});

export function idealPostcodes(
  config: { apiKey: string; licensed: boolean },
  request: typeof fetch = fetch,
): AddressProvider {
  return {
    source: "ideal-postcodes/v1/postcodes",
    async lookup(value, signal) {
      const postcode = normaliseUKPostcode(value);
      if (!postcode || !config.licensed || !config.apiKey.trim()) return "unavailable";
      try {
        const deadline=AbortSignal.any([signal,AbortSignal.timeout(5000)]);
        const response = await request(
          "https://api.ideal-postcodes.co.uk/v1/postcodes/" + postcode.replace(" ", ""),
          {
            headers: { Authorization: "Bearer " + config.apiKey },
            signal:deadline,
            cache: "no-store",
            redirect: "error",
            credentials: "omit",
          },
        );
        if ([402, 429].includes(response.status)) return "quota_exhausted";
        if (response.status === 404) return (await boundedProviderJson(response,4096,deadline) as {code:number}).code === 4040 ? [] : "unavailable";
        if (!response.ok) return "unavailable";
        return responseSchema.parse(await boundedProviderJson(response,512_000,deadline)).result.map((row) => ({
          level: "postal" as const,
          uprn: row.uprn,
          address: {
            postcode: row.postcode,
            buildingNumber: row.building_number,
            buildingName: row.building_name,
            unitIdentifier: row.sub_building_name,
            street: row.thoroughfare,
            locality: row.post_town,
            precision: row.sub_building_name
              ? ("unit" as const)
              : row.building_number || row.building_name
                ? ("building" as const)
                : ("postcode" as const),
          },
        }));
      } catch {
        return "unavailable";
      }
    },
  };
}
