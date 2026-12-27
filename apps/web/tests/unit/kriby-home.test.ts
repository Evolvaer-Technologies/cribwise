import { expect, test } from "vitest";
import { describeHome } from "@/lib/kriby-home";

test("Kriby suggests explicit amounts and keeps absent fields unknown", () => {
  expect(describeHome("Oak House, £140.50 a week for 44 weeks, £300 deposit")).toEqual({
    name: "Oak House", weeklyRent: "140.50", contractWeeks: "44", deposit: "300",
  });
  expect(describeHome("The Mill costs 145 pounds per week for 51 weeks.")).toEqual({
    name: "The Mill", weeklyRent: "145", contractWeeks: "51", deposit: "",
  });
  expect(describeHome("Park Road")).toEqual({name: "Park Road", weeklyRent: "", contractWeeks: "", deposit: ""});
});

test("Kriby avoids guessing ambiguous, monthly or invalid values", () => {
  for (const text of ["Flat, £800 monthly", "Flat, £130 or £150 per week", "Flat, €80 per week", "Flat, £900", "Flat, £140 weekly for the whole property"]) {
    expect(describeHome(text).weeklyRent).toBe("");
  }
  expect(describeHome("Flat, 150 weeks")).toMatchObject({ contractWeeks: "" });
});

test("charges and deposits in weeks are not rent or contract lengths", () => {
  expect(describeHome("Willow, bills £20 per week").weeklyRent).toBe("");
  expect(describeHome("Willow, deposit of 5 weeks")).toMatchObject({deposit: "", contractWeeks: ""});
});
