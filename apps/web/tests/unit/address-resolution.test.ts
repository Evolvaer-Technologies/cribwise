import { expect, test, vi } from "vitest";
import {
  normaliseUKPostcode,
  resolveUKAddress,
  type AddressCandidate,
  type AddressProvider,
} from "@evolvaer/property-core";
import { idealPostcodes } from "../../lib/server/ideal-postcodes";

const flat = { level: "dwelling" } as const;
const postcode = "SW1A 1AA";
const candidate = (unit: string, uprn: string): AddressCandidate => ({
  ...flat,
  uprn,
  address: {
    precision: "unit",
    postcode,
    street: "Test Road",
    buildingNumber: "8",
    unitIdentifier: unit,
  },
});
const provider = (...rows: AddressCandidate[]): AddressProvider => ({
  source: "synthetic",
  lookup: vi.fn(async () => rows),
});
const one = candidate("Flat 1", "101"),
  two = candidate("Flat 2", "102");
test("UK postcode formats and invalid combinations", () => {
  for (const code of [
    "EC1A 1BB",
    "W1A 0AX",
    "M1 1AE",
    "B33 8TH",
    "CR2 6XH",
    "DN55 1PT",
    "GIR 0AA",
    "BT1 1AA",
  ])
    expect(normaliseUKPostcode(code.toLowerCase().replace(" ", ""))).toBe(code);
  for (const code of ["", "Q1 1AA", "W1 1CI", "SW1A", "SW1A1AAA", "S W1A1AA"])
    expect(normaliseUKPostcode(code)).toBeUndefined();
});
test("incomplete and invalid inputs stay local", async () => {
  const p = provider(one);
  expect((await resolveUKAddress("Test Road", flat, p)).status).toBe("incomplete");
  expect((await resolveUKAddress({ postcode: "BAD", precision: "postcode" }, flat, p)).status).toBe(
    "invalid_postcode",
  );
  expect((await resolveUKAddress(postcode, { ...flat, uprn: "0" }, p)).status).toBe("invalid_uprn");
  expect(p.lookup).not.toHaveBeenCalled();
});
test("original and provenance survive local unit filtering", async () => {
  const input = "Flat 2, 8 Test Rd, sw1a1aa";
  const result = await resolveUKAddress(input, flat, provider(one, two));
  if (result.status !== "review") throw Error(result.status);
  expect(result.original).toBe(input);
  expect(result.candidates).toHaveLength(1);
  expect(result.candidates[0]).toMatchObject({
    source: "synthetic",
    retrievedAt: expect.stringMatching(/^\d{4}-/),
    address: { precision: "unit" },
  });
  result.candidates[0].uprn = "999";
  expect(result.confirm(0)?.identifier?.value).toBe("102");
  expect(result.confirm(1)).toBeUndefined();
  expect((await resolveUKAddress(input, { ...flat, uprn: "101" }, provider(one, two))).status).toBe(
    "no_match",
  );
});
test("ambiguous street and flat choices require selection", async () => {
  const result = await resolveUKAddress(
    postcode,
    flat,
    provider(one, two, { ...two, uprn: "103", address: { ...two.address, locality: "Elsewhere" } }),
  );
  if (result.status !== "ambiguous") throw Error(result.status);
  expect(result.candidates).toHaveLength(3);
  expect(result.confirm(1)?.confirmation).toBe("user_selected");
  expect(result).not.toHaveProperty("identifier");
});
test("shared UPRN cannot be attached to either flat even after filtering", async () => {
  const result = await resolveUKAddress(one.address, flat, provider(one, { ...two, uprn: "101" }));
  if (result.status !== "review") throw Error(result.status);
  expect(result.confirm(0)).toBeUndefined();
});
test("room requires a matching parent and room-level evidence", async () => {
  const room = { ...candidate("Room 1", "501"), level: "room" as const, parentUnit: "Flat 1" };
  const p = provider(one, room);
  for (const parentUnit of [undefined, "Flat 2", "Flat 1"]) {
    expect((await resolveUKAddress(room.address, { level: "room", parentUnit }, p)).status).toBe(
      parentUnit === "Flat 1" ? "review" : "no_match",
    );
  }
});
test("building identifiers and levels remain separate", async () => {
  const address = { precision: "building" as const, postcode, buildingIdentifier: "A" };
  const result = await resolveUKAddress(
    address,
    { level: "building" },
    provider(
      one,
      { level: "building", address, uprn: "70" },
      { level: "building", address: { ...address, buildingIdentifier: "B" } },
    ),
  );
  if (result.status !== "review") throw Error(result.status);
  expect(result.confirm(0)?.identifier?.value).toBe("70");
});
const config = { apiKey: "synthetic", licensed: true };
test("only postcode leaves server and no lookup without licence", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      code: 2000,
      result: [
        {
          postcode,
          sub_building_name: "Flat 1",
          uprn: "101",
          building_number: "8",
          thoroughfare: "Test Road",
        },
      ],
    }),
  );
  await resolveUKAddress(one.address, flat, idealPostcodes({ ...config, licensed: false }, request));
  expect(request).not.toHaveBeenCalled();
  const result = await resolveUKAddress(one.address, flat, idealPostcodes(config, request));
  expect(request).toHaveBeenCalledWith(
    "https://api.ideal-postcodes.co.uk/v1/postcodes/SW1A1AA",
    expect.objectContaining({ cache: "no-store", redirect: "error", signal: expect.any(AbortSignal) }),
  );
  if (result.status !== "review") throw Error(result.status);
  expect(result.confirm(0)?.identifier?.value).toBe("101");
});
test.each([402, 429, 503, 200])("quota, outage and malformed payload %i", async (status) => {
  const p = idealPostcodes(config, async () => Response.json({}, { status }));
  expect((await resolveUKAddress(postcode, flat, p)).status).toBe(
    [402, 429].includes(status) ? "quota_exhausted" : "unavailable",
  );
});
test("provider exceptions are sanitised", async () => {
  expect(
    await resolveUKAddress(postcode, flat, {
      source: "fake",
      lookup: async () => {
        throw Error("secret");
      },
    }),
  ).not.toHaveProperty("error");
});
test("unparsed unit labels cannot fall back to postcode-only selection", async () => {
  const p = provider(one);
  expect((await resolveUKAddress("8 Test Road, Flat 2, SW1A 1AA", flat, p)).status).toBe("incomplete");
  expect(p.lookup).not.toHaveBeenCalled();
});
test("postal address confirmation does not grant a building UPRN", async () => {
  const result = await resolveUKAddress(
    postcode,
    { level: "building" },
    provider({
      level: "postal",
      address: { postcode, buildingNumber: "8", precision: "building" },
      uprn: "101",
    }),
  );
  if (result.status !== "review") throw Error(result.status);
  expect(result.confirm(0)?.selection.level).toBe("postal");
  expect(result.confirm(0)?.identifier).toBeUndefined();
});
test("nearby postcode suggestions never become matches", async () => {
  const result = await resolveUKAddress(
    postcode,
    flat,
    idealPostcodes(config, async () =>
      Response.json({ code: 4040, result: ["SW1A 1AB"] }, { status: 404 }),
    ),
  );
  expect(result.status).toBe("no_match");
});

test("an explicit unsupported country blocks UK lookup even with a valid UK postcode", async () => {
  const p = provider(one);
  expect((await resolveUKAddress({...one.address, country:"FR"}, flat, p)).status).toBe("unavailable");
  expect(p.lookup).not.toHaveBeenCalled();
});
