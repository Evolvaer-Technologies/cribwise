import { it, expect, vi } from "vitest";
import { certificateStatus, decodeEpc } from "@evolvaer/contracts";
import {
  domesticEpc,
  ProviderRegistry,
  enrich,
  type Identity,
  type Lookup,
  type EvidenceWrite,
} from "../../../../packages/intelligence";
import { randomUUID } from "node:crypto";

const query: Lookup = {
  reference: "123456",
  unit: "2",
  address: "10 Example Street AB1 2CD",
  level: "dwelling",
  namespace: "uprn",
  country: "GB-ENG",
  attribute: "epc",
};
const row = {
  uprn: 123456,
  addressLine1: "Flat 2",
  addressLine2: "10 Example Street",
  postcode: "AB1+2CD",
  certificateNumber: "0000-0000-0000-0000-0001",
  registrationDate: "2024-03-01",
};
const older = { ...row, registrationDate: "2010-03-01", certificateNumber: "0000-0000-0000-0000-0002" };
const detail = {
  assessment_type: "RdSAP",
  uprn: 123456,
  address_line_1: row.addressLine1,
  address_line_2: row.addressLine2,
  postcode: "AB12CD",
  registration_date: row.registrationDate,
  inspection_date: "2024-02-29",
  energy_rating_current: 70,
  current_energy_efficiency_band: "C",
  energy_rating_potential: 85,
  potential_energy_efficiency_band: "B",
  total_floor_area: 60,
  dwelling_type: "Flat",
  main_heating: [{ description: { value: "Heat pump" } }],
  walls: [{ description: { value: "Insulated" } }],
  window: { description: "Double glazed" },
  suggested_improvements: [{ improvement_details: { improvement_number: 7 } }],
  energy_consumption_current: 90,
  energy_consumption_potential: 60,
  heating_cost_current: 55555,
};
function setup(rows: unknown[] = [row], patch = {}) {
  const transport = vi.fn<typeof fetch>(async (url) => {
    if (String(url).includes("/search?")) return Response.json({ data: rows });
    return Response.json({
      data: String(url).endsWith(older.certificateNumber)
        ? {
            ...detail,
            registration_date: older.registrationDate,
            inspection_date: null,
            current_energy_efficiency_band: "E",
          }
        : { ...detail, ...patch },
    });
  });
  const provider = domesticEpc("fixture", transport);
  const run = (target = query) => provider.fetch(target, new AbortController().signal);
  return { run, provider, transport };
}
it("maps the latest certificate and historical records through KW-501 with no address or bills", async () => {
  const { provider, transport } = setup([older, row]);
  const registry = new ProviderRegistry("synthetic");
  provider.definition.licence = {
    ...provider.definition.licence,
    review: "synthetic",
    requiresDisplayCredit: false,
    retention: "unlimited",
  };
  registry.register(provider, { available: true, configured: true, priority: 1 });
  const writes: EvidenceWrite[] = [];
  const identity: Identity = {
    reference: query.reference,
    unit: query.unit,
    address: query.address,
    country: query.country,
    namespace: "uprn",
    precision: "unit",
    visibility: "private",
  };
  await enrich(
    {
      target: { id: randomUUID(), level: "dwelling" },
      eventId: randomUUID(),
      registryId: randomUUID(),
      addressId: randomUUID(),
      scopeId: randomUUID(),
      attribute: "epc",
    },
    {
      registry,
      authorize: async () => [provider.definition.id],
      store: {
        identify: async () => identity,
        lookup: async () => null,
        async ingest(w) {
          writes.push(w);
          return { status: "stored", evidenceId: w.request.eventId };
        },
      },
    },
  );
  expect(transport).toHaveBeenCalledTimes(3);
  expect(transport.mock.calls[0][1]).toMatchObject({
    redirect: "error",
    headers: { Authorization: "Bearer fixture" },
  });
  expect(transport.mock.calls[0][0]).not.toContain("Example");
  const claim = writes[0].result;
  expect(JSON.stringify(claim)).not.toMatch(/Example|55555|AB1/);
  expect(claim.original).toHaveLength(2);
  const snapshot = decodeEpc(claim.normalised.status === "known" ? claim.normalised.value : null);
  expect(snapshot?.latest).toMatchObject({
    grade: "C",
    potential: "B",
    score: 70,
    area: 60,
    consumption: 90,
    heating: ["Heat pump"],
    glazing: ["Double glazed"],
    insulation: ["Insulated"],
    recommendations: ["Improvement code 7"],
  });
  expect(snapshot?.history[0].grade).toBe("E");
});
it.each([
  { unit: "3" },
  { level: "room" as const },
  { address: undefined },
  { address: "AB1 2CD" },
  { address: "11 Example Street AB1 2CD" },
  { country: "Scotland" },
])("fails closed on target %#", async (patch) => {
  const { run } = setup();
  await expect(run({ ...query, ...patch })).rejects.toThrow();
});
it.each([
  { address_line_1: "Flat 12" },
  { uprn: 654321 },
  { assessment_type: "CEPC" },
  { current_energy_efficiency_band: "H" },
  { registration_date: "2009-01-01" },
])("rejects contradictory details %#", async (patch) => {
  await expect(setup([row], patch).run()).rejects.toThrow();
});
it("distinguishes no matches, ambiguous dates and provider failure", async () => {
  expect((await setup([]).run()).status).toBe(404);
  await expect(
    setup([row, { ...older, registrationDate: row.registrationDate }]).run(),
  ).rejects.toThrow();
  const { run, transport } = setup();
  transport.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(run()).rejects.toThrow();
  expect(() => domesticEpc("")).toThrow();
});
it("keeps validity separate from retrieval", () => {
  expect(certificateStatus({ lodged: "2010-01-01" }, "2025-01-01")).toContain("Expired");
  expect(certificateStatus({ lodged: "2024-01-01", expires: "2024-12-31" }, "2025-01-01")).toBe(
    "Expired",
  );
  expect(certificateStatus({ lodged: "2024-01-01" }, "2025-01-01")).toContain("unconfirmed");
});
it("matches a whole house with SAP glazing, rejecting a flat at building level", async () => {
  const building = { ...query, level: "building" as const, unit: null };
  const search = [{ ...row, addressLine1: row.addressLine2, addressLine2: null }];
  const patch = {
    assessment_type: "SAP",
    address_line_1: detail.address_line_2,
    address_line_2: null,
    window: null,
    windows: { description: "Triple glazed" },
  };
  await expect(setup(search, patch).run(building)).rejects.toThrow();
  const { run } = setup(search, { ...patch, dwelling_type: "Detached house" });
  const result = await (await run(building)).json();
  expect(result.certificates[0].glazing).toEqual(["Triple glazed"]);
});
it("leaves the adapter disabled in production", () => {
  const { provider } = setup();
  const registry = new ProviderRegistry();
  registry.register(provider, { available: true, configured: true, priority: 1 });
  expect(
    registry.eligible(
      {
        eventId: randomUUID(),
        scopeId: randomUUID(),
        registryId: randomUUID(),
        addressId: randomUUID(),
        target: { level: "dwelling", id: randomUUID() },
        attribute: "epc",
      },
      { ...query, precision: "unit", visibility: "private" },
      [provider.definition.id],
    ),
  ).toHaveLength(0);
});
