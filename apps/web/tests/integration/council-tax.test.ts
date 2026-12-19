import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { decodeCouncilTax } from "@evolvaer/contracts";
import {
  lookupBand,
  lookupCharge,
  councilTaxProvider,
  ProviderRegistry,
  enrich,
  type BandRow,
  type ChargeRow,
  type Lookup,
  type EvidenceWrite,
} from "../../../../packages/intelligence";
import { mockEnergy } from "../../../../packages/intelligence/providers/mock";
const identity = {
  reference: "120001",
  unit: "4",
  address: "12 Demo Lane AB1 2CD",
  level: "dwelling" as const,
};
const q: Lookup = { ...identity, namespace: "uprn", country: "England", attribute: "council_tax" };
const area = {
  authority: "Synthetic district",
  precept: "Synthetic parish",
  jurisdiction: "England" as const,
  band: "B" as const,
};
const source = {
  source: "Synthetic published data",
  reference: "Fixture 1",
  verification: "corroborated" as const,
  from: "2026-04-01",
  until: "2027-04-01",
};
const band: BandRow = { identity, ...area, bandRecord: source };
const rate: ChargeRow = {
  ...area,
  year: 2026,
  charge: { ...source, annual: { currency: "GBP", minorUnits: 120000 } },
};
it("selects only the specified council, parish, year and band", () => {
  const other: ChargeRow[] = [
    { ...rate, year: 2025 },
    { ...rate, authority: "Elsewhere" },
    { ...rate, band: "A" },
    { ...rate, precept: "Different parish" },
    { ...rate, jurisdiction: "Wales" },
  ];
  expect(lookupCharge(band, 2026, other)).toBeNull();
  expect(lookupCharge(band, 2026, [...other, rate])).toEqual(rate.charge);
  expect(lookupCharge({ ...band, precept: null }, 2026, [rate])).toBeNull();
  expect(() => lookupCharge(band, 2026, [rate, rate])).toThrow();
});
it("does not guess a band from partial or wrong identities", () => {
  for (const patch of [
    { unit: "5" },
    { reference: "1101" },
    { address: "AB1 2CD" },
    { address: undefined },
    { country: "Scotland" },
    { level: "room" as const },
  ])
    expect(lookupBand({ ...q, ...patch }, 2026, [band])).toBeNull();
  expect(lookupBand(q, 2026, [])).toBeNull();
  expect(lookupBand(q, 2025, [band])).toBeNull();
  expect(() => lookupBand(q, 2026, [band, band])).toThrow();
});
it("retains a band without a charge and ingests an authorised pair without the address", async () => {
  const dataset = {
    year: 2026,
    observedAt: "2025-01-01T00:00:00Z",
    version: "fixture",
    licence: mockEnergy().definition.licence,
    bands: [band],
    charges: [rate],
  };
  const partial = await councilTaxProvider({ ...dataset, charges: [] }).fetch(
    q,
    new AbortController().signal,
  );
  expect((await partial.json()).snapshot.charge).toBeNull();
  const provider = councilTaxProvider(dataset);
  const registry = new ProviderRegistry("synthetic");
  registry.register(provider, { available: true, configured: true, priority: 1 });
  const writes: EvidenceWrite[] = [];
  const receipt = await enrich(
    {
      scopeId: randomUUID(),
      eventId: randomUUID(),
      target: { level: "dwelling", id: randomUUID() },
      registryId: randomUUID(),
      addressId: randomUUID(),
      attribute: "council_tax",
    },
    {
      registry,
      authorize: async () => [provider.definition.id],
      store: {
        identify: async () => ({
          reference: identity.reference,
          namespace: "uprn",
          precision: "unit",
          country: "England",
          unit: "4",
          address: identity.address,
          visibility: "private",
        }),
        lookup: async () => null,
        async ingest(w) {
          writes.push(w);
          return { status: "stored", evidenceId: w.request.eventId };
        },
      },
    },
  );
  expect(receipt.status).toBe("stored");
  const claim = writes[0].result.normalised;
  expect(JSON.stringify(claim)).not.toMatch(/Demo Lane|120001/);
  expect(decodeCouncilTax(claim.status === "known" ? claim.value : null)?.charge).toEqual(rate.charge);
});
