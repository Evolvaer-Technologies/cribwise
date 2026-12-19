import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import {
  enrich,
  ProviderRegistry,
  type EnrichmentRequest,
  type Identity,
  type EvidenceStore,
  type EvidenceWrite,
} from "../../../../packages/intelligence";
import { mockEnergy } from "../../../../packages/intelligence/providers/mock";

const q: EnrichmentRequest = {
  eventId: randomUUID(),
  scopeId: randomUUID(),
  target: { id: randomUUID(), level: "room" },
  attribute: "epc",
  registryId: randomUUID(),
  addressId: randomUUID(),
};
const target: Identity = {
  reference: "fixture",
  unit: "001",
  namespace: "fixture-registry",
  country: "GB",
  visibility: "private",
  precision: "unit",
};
const config = { available: true, configured: true, priority: 5 };
function setup(p = mockEnergy(), registry = new ProviderRegistry("synthetic")) {
  const fetch = vi.spyOn(p, "fetch");
  registry.register(p, config);
  const authorize = vi.fn(async () => [p.definition.id, "backup"]);
  const writes: EvidenceWrite[] = [];
  const store: EvidenceStore = {
    async identify() {
      return target;
    },
    async lookup() {
      return null;
    },
    async ingest(w) {
      writes.push(w);
      return { status: "stored", evidenceId: w.request.eventId };
    },
  };
  return {
    fetch,
    store,
    authorize,
    writes,
    registry,
    run: () => enrich(q, { registry, store, authorize }),
  };
}
it("preserves the raw claim and sends only the lookup fields", async () => {
  const s = setup(mockEnergy("grade", " c "));
  expect(await s.run()).toMatchObject({ status: "stored" });
  expect(s.fetch.mock.calls[0][0]).toEqual({
    reference: "fixture",
    namespace: "fixture-registry",
    country: "GB",
    level: "room",
    unit: "001",
    attribute: "epc",
  });
  expect(s.writes[0].result).toMatchObject({ original: " c ", normalised: { value: "C" } });
});
it.each([
  { review: "synthetic" },
  { review: "pending" },
  { review: "approved", storage: false },
  { review: "approved", requiresDisplayCredit: true },
  { review: "approved", retention: "restricted" },
])("blocks production for %j", async (rights) => {
  const p = mockEnergy();
  Object.assign(p.definition.licence, rights);
  const s = setup(p, new ProviderRegistry());
  expect((await s.run()).status).toBe("ineligible");
  expect(s.fetch).not.toHaveBeenCalled();
});
it("requires authorisation before lookup and again before storage", async () => {
  const s = setup();
  const lookup = vi.spyOn(s.store, "lookup");
  s.authorize.mockResolvedValueOnce([]);
  expect((await s.run()).status).toBe("denied");
  expect(lookup).not.toHaveBeenCalled();
  s.authorize.mockResolvedValueOnce(["synthetic-epc"]).mockResolvedValueOnce([]);
  expect((await s.run()).status).toBe("denied");
  expect(s.writes).toHaveLength(0);
});
it.each([{ unit: null }, { precision: "street" }, { country: "FR" }, { namespace: "other" }])(
  "rejects ineligible targets %j",
  async (patch) => {
    const s = setup();
    s.store.identify = async () => Object.assign({ ...target }, patch);
    expect(["unresolved", "ineligible"]).toContain((await s.run()).status);
    expect(s.fetch).not.toHaveBeenCalled();
  },
);
it.each([{ unit: "002" }, { reference: "wrong" }, { rating: "invalid" }, { rating: "A".repeat(5000) }])(
  "falls back without storing a bad response #%#",
  async (patch) => {
    const s = setup();
    s.registry.register(mockEnergy("backup"), { ...config, priority: 1 });
    s.fetch.mockResolvedValue(
      Response.json({
        reference: "fixture",
        unit: "001",
        level: "room",
        rating: "A",
        observedAt: "2025-01-01T00:00:00Z",
        ...patch,
      }),
    );
    await s.run();
    expect(s.fetch).toHaveBeenCalledOnce();
    expect(s.writes.map((w) => w.provider.id)).toEqual(["backup"]);
  },
);
it("counts retries towards quota", async ({ onTestFinished }) => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  onTestFinished(() => {
    clock.mockRestore();
  });
  const p = mockEnergy();
  p.definition.limits.perMinute = 2;
  const s = setup(p);
  s.fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await s.run()).status).toBe("stored");
  expect((await s.run()).status).toBe("unavailable");
  expect(s.fetch).toHaveBeenCalledTimes(2);
});
it("opens a circuit after repeated timeouts", async () => {
  const p = mockEnergy();
  Object.assign(p.definition.limits, { timeoutMs: 10, attempts: 1 });
  const s = setup(p);
  s.fetch.mockImplementation(
    (_, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(Error()))),
  );
  for (let i = 0; i < 4; i++) expect((await s.run()).status).toBe("unavailable");
  expect(s.fetch).toHaveBeenCalledTimes(3);
});
