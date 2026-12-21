import { z } from "zod";

export const housingSearchFilters = z.strictObject({
  location: z.string().trim().min(1).max(64).nullable(),
  minBedrooms: z.number().int().min(0).max(12).nullable(),
  maxWeeklyRentMinor: z.number().int().positive().max(100_000_000).nullable(),
});

export const housingSearchInterpretation = z.strictObject({
  filters: housingSearchFilters,
  missingEssential: z.array(z.enum(["location", "max_weekly_rent"])).max(2),
  clarification: z.string().min(1).max(300).nullable(),
  notice: z.literal("These are interpreted filters, not search results. The listing catalogue is checked separately."),
});
export type HousingSearchInterpretation = z.infer<typeof housingSearchInterpretation>;

export function interpretHousingSearch(question: string) {
  const text = question.trim().replace(/\s+/g, " ");
  const rentMatch = text.match(
    /(?:under|below|up to|max(?:imum)?|less than)?\s*£\s*([\d,]+(?:\.\d{1,2})?)\s*(?:\/|per\s+|a\s+)?(week|wk|month|mo)\b/i,
  );
  const rentValue = rentMatch ? Number(rentMatch[1].replaceAll(",", "")) : Number.NaN;
  const maxWeeklyRentMinor = Number.isFinite(rentValue) && rentValue > 0
    ? Math.round((rentMatch?.[2].toLowerCase().startsWith("m") ? rentValue / 4.345 : rentValue) * 100)
    : null;
  const bedroomMatch = text.match(/\b(\d{1,2})\s*\+?\s*(?:bed(?:room)?s?)\b/i);
  const minBedrooms = bedroomMatch ? Number(bedroomMatch[1]) : null;
  const locations = [...text.matchAll(
    /\b(?:in|near|around)\s+([a-z][a-z' -]{1,48}?)(?=\s+(?:under|below|up to|max(?:imum)?|with|for|\d{1,2}\s*-?\s*bed(?:room)?s?)\b|[,;.]|$)/gi,
  )].map((match) => match[1].trim().replace(/\s+/g, " "));
  const location = locations.reverse().find((candidate) =>
    !/^(?:a|an|the|flat|house|home|property)$/i.test(candidate),
  ) ?? null;
  const filters = housingSearchFilters.parse({ location, minBedrooms, maxWeeklyRentMinor });
  const missingEssential = [
    ...(!filters.location ? ["location" as const] : []),
    ...(filters.maxWeeklyRentMinor === null ? ["max_weekly_rent" as const] : []),
  ];
  const clarification = missingEssential.length
    ? `To narrow the search, please add ${missingEssential.map((item) =>
        item === "location" ? "a city, area or postcode" : "a maximum weekly rent",
      ).join(" and ")}.`
    : null;
  return housingSearchInterpretation.parse({
    filters,
    missingEssential,
    clarification,
    notice: "These are interpreted filters, not search results. The listing catalogue is checked separately.",
  });
}
