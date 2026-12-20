import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import {
  waterProvider,
  expenseProvider,
  mobileProvider,
  broadbandProvider,
  ProviderRegistry,
  enrich,
  type Provider,
  type EvidenceWrite,
  type Identity,
} from "../../../../packages/intelligence";
import { mockEnergy } from "../../../../packages/intelligence/providers/mock";
import { context } from "../components/utility-fixtures";
const scopeId = randomUUID();
const target = {
  country: "GB",
  reference: "10101",
  address: "12 Demo Street XY1 1XY",
  level: "dwelling" as const,
  unit: "3",
};
const extract = { target, licence: mockEnergy().definition.licence, version: "fixture" };
const data = {
  ...context,
  region: "Synthetic",
  water: null,
  wastewater: null,
  meter: "unknown" as const,
  meterBasis: "unknown" as const,
  payment: "unknown" as const,
};
async function run(provider: Provider, patch: Partial<Identity> = {}) {
  const registry = new ProviderRegistry("synthetic");
  registry.register(provider, { available: true, configured: true, priority: 1 });
  const writes: EvidenceWrite[] = [];
  const { level, ...fields } = target;
  const receipt = await enrich(
    {
      scopeId,
      target: { id: randomUUID(), level },
      eventId: randomUUID(),
      attribute: provider.definition.attributes[0],
      addressId: randomUUID(),
      registryId: randomUUID(),
    },
    {
      registry,
      authorize: async () => [provider.definition.id],
      store: {
        identify: async () => ({
          ...fields,
          namespace: "uprn",
          visibility: "private",
          precision: "unit",
          ...patch,
        }),
        lookup: async () => null,
        async ingest(w) {
          writes.push(w);
          return { status: "stored", evidenceId: w.request.eventId };
        },
      },
    },
  );
  return { status: receipt.status, writes };
}
it("prevents resident bills entering other scopes", async () => {
  const bill = {
    ...data,
    reportedBill: { period: "month" as const, amount: { currency: "GBP" as const, minorUnits: 1000 } },
  };
  const provider = waterProvider({ ...extract, data: bill, privateScopeId: scopeId });
  expect((await run(provider)).status).toBe("stored");
  expect((await run(provider, { visibility: "public" })).status).toBe("ineligible");
  expect(
    (await run(waterProvider({ ...extract, data: bill, privateScopeId: randomUUID() }))).status,
  ).toBe("ineligible");
});
it("fails closed for a different flat, expired records and unavailable data", async () => {
  const p = waterProvider({ ...extract, data });
  expect((await run(p, { unit: "4" })).writes).toEqual([]);
  expect(
    (await run(waterProvider({ ...extract, data: { ...data, expiresAt: "2025-01-02T00:00:00Z" } })))
      .status,
  ).toBe("unavailable");
  vi.spyOn(p, "fetch").mockResolvedValue(new Response(null, { status: 503 }));
  expect((await run(p)).status).toBe("unavailable");
});
it("binds the authorised broadband extract to the correct postcode and preserves coarse precision", async () => {
  const input = {
    ...extract,
    sourcePostcode: "XY11XY",
    data: {
      ...context,
      precision: "postcode" as const,
      kind: "infrastructure" as const,
      technology: "FTTP",
      downloadMbps: 500,
      uploadMbps: null,
      fullFibre: true,
      gigabit: null,
      providers: null,
    },
  };
  expect(() => broadbandProvider({ ...input, sourcePostcode: "AB1 1ZZ" })).toThrow();
  const { writes } = await run(broadbandProvider(input));
  expect(writes[0].result.original).toMatchObject({ precision: "postcode", downloadMbps: 500 });
  expect(JSON.stringify(writes[0].result.original)).not.toContain("Demo Street");
});
it("limits a batch containing a resident observation to its original private scope", async () => {
  const model = {
    kind: "modelled" as const,
    operator: "Demo",
    generation: "4G" as const,
    indoor: null,
    outdoor: null,
  };
  const input = {
    ...extract,
    privateScopeId: scopeId,
    data: { ...context, observations: [model, { ...model, kind: "resident_reported" as const }] },
  };
  expect((await run(mobileProvider(input), { visibility: "group_shared" })).status).toBe("ineligible");
  expect((await run(mobileProvider(input))).status).toBe("stored");
});
it("keeps private charge decisions out of public evidence", async () => {
  const data = {
    ...context,
    charges: [
      {
        id: randomUUID(),
        category: "parking" as const,
        label: "Demo parking",
        amount: null,
        period: "month" as const,
        liability: "renter_confirmed" as const,
        payment: "separate" as const,
        includesWater: false,
      },
    ],
  };
  const provider = expenseProvider({ ...extract, privateScopeId: scopeId, data });
  expect((await run(provider, { visibility: "public" })).status).toBe("ineligible");
  expect((await run(provider)).status).toBe("stored");
});

it("keeps household consumption and bill inclusion private even without a reported amount", () => {
  for (const additional of [
    { payment: "included" as const },
    { water: { name: "Test", annualFixed: null, annualLitres: 0, pencePerM3: null } },
  ]) {
    expect(() => waterProvider({ ...extract, data: { ...data, ...additional } })).toThrow(
      "Private scope required",
    );
  }
});
