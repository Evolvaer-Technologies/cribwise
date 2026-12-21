import { describe, expect, it } from "vitest";
import { interpretHousingSearch } from "@evolvaer/contracts";

describe("conversational housing search interpretation", () => {
  it("extracts explicit area, bedroom and weekly rent constraints deterministically", () => {
    expect(interpretHousingSearch("2 bedrooms near Bristol under £200 per week")).toMatchObject({
      filters: {
        location: "Bristol",
        minBedrooms: 2,
        maxWeeklyRentMinor: 20000,
      },
      missingEssential: [],
      clarification: null,
    });
  });

  it("normalises monthly rent to the search's weekly basis", () => {
    expect(interpretHousingSearch("A 1 bed home in Leeds up to £900/month").filters)
      .toMatchObject({ location: "Leeds", minBedrooms: 1, maxWeeklyRentMinor: 20713 });
  });

  it("asks for missing essentials rather than filling them in or inventing results", () => {
    const result = interpretHousingSearch("Somewhere pleasant with a garden");
    expect(result.filters).toEqual({ location: null, minBedrooms: null, maxWeeklyRentMinor: null });
    expect(result.missingEssential).toEqual(["location", "max_weekly_rent"]);
    expect(result.clarification).toContain("city, area or postcode");
    expect(result.notice).toContain("not search results");
  });
});
