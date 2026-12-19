import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runnerImport } from "vite";

export async function providerDatabase(t, { admin, alice, anon, bob, personal, room, flat, connect }) {
  const load = async (file) =>
    (await runnerImport("./packages/intelligence/" + file, { configFile: false, envDir: false })).module;
  const { enrich, ProviderRegistry, postgresStore } = await load("index.ts");
  const { mockEnergy } = await load("providers/mock.ts");
  const addressId = randomUUID(),
    registryId = randomUUID();
  await admin.query(
    "insert into cribwise_property_addresses(id,scope_id,property_id,precision,country,unit_identifier) values($1,$2,$3,'unit','GB','001')",
    [addressId, personal, room],
  );
  await admin.query(
    "insert into cribwise_property_identifiers(id,scope_id,property_id,kind,namespace,value) values($1,$2,$3,'registry','fixture-registry','private-reference')",
    [registryId, personal, room],
  );
  const request = {
    eventId: randomUUID(),
    scopeId: personal,
    target: { id: room, level: "room" },
    attribute: "epc",
    addressId,
    registryId,
  };
  const registry = new ProviderRegistry("synthetic");
  let calls = 0;
  for (const [name, rating] of [
    ["first", "c"],
    ["second", "b"],
  ]) {
    const provider = mockEnergy(name, rating);
    const fetch = provider.fetch;
    provider.fetch = (...args) => {
      calls++;
      return fetch(...args);
    };
    registry.register(provider, { available: true, configured: true, priority: 10 });
  }
  const run = (input, provider = "first", db = admin) =>
    enrich(input, { registry, store: postgresStore(db), authorize: async () => [provider] });
  const passport = async (client) =>
    (await client.query("select public.cribwise_passport($1,'passport',0,20,'','') as data", [room]))
      .rows[0].data;
  const peer = await connect();
  await t.test("synthetic writes require a fixture and target identity must still match", async () => {
    await assert.rejects(run(request), /isolated fixture/);
    for (const client of [admin, peer])
      await client.query("create temporary table kw501_synthetic(marker boolean)");
    assert.equal((await run({ ...request, scopeId: randomUUID() })).status, "unresolved");
    await admin.query(
      "update cribwise_derived_intelligence set invalidated_at=null where property_id=$1",
      [room],
    );
  });
  await t.test(
    "concurrent delivery commits one observation and invalidates the existing insight",
    async () => {
      const results = await Promise.all([run(request), run(request, "first", peer)]);
      assert.deepEqual(results.map((x) => x.status).sort(), ["replayed", "stored"]);
      assert.equal(
        (
          await admin.query("select id from cribwise_property_observations where evidence_id=$1", [
            request.eventId,
          ])
        ).rowCount,
        1,
      );
      const stale = await admin.query(
        "select invalidated_at from cribwise_derived_intelligence where property_id=$1",
        [room],
      );
      assert.ok(stale.rowCount && stale.rows.every((r) => r.invalidated_at));
      const before = calls;
      assert.equal((await run({ ...request, eventId: randomUUID() })).status, "cached");
      assert.equal(calls, before);
      const result = await passport(alice);
      assert.equal(result.facts.find((f) => f.attribute === "epc").value, "C");
      assert.ok(!JSON.stringify(result).includes("private-reference"));
      assert.equal(await passport(anon), null);
      assert.equal(await passport(bob), null);
    },
  );
  await t.test("expired claims refresh, disagreements retain originals and are linked", async () => {
    await admin.query(
      "update cribwise_evidence_records set valid_from=now()-interval '1 day',valid_until=now()-interval '1 hour' where id=$1",
      [request.eventId],
    );
    const refresh = { ...request, eventId: randomUUID() };
    assert.equal((await run(refresh)).status, "stored");
    const conflict = { ...request, eventId: randomUUID() };
    assert.equal((await run(conflict, "second")).status, "stored");
    assert.equal(
      (
        await admin.query(
          "select * from cribwise_evidence_links where record_id=$1 and related_id=$2 and relation='conflicts_with'",
          [conflict.eventId, refresh.eventId],
        )
      ).rowCount,
      1,
    );
    assert.equal(
      (
        await admin.query("select original from cribwise_evidence_records where id=$1", [
          refresh.eventId,
        ])
      ).rows[0].original,
      "c",
    );
    assert.equal(
      (await passport(alice)).facts.find((f) => f.attribute === "epc").verification,
      "disputed",
    );
  });
  await t.test("private utility snapshots coexist in the Passport and its history", async () => {
    const { waterProvider, broadbandProvider, mobileProvider, expenseProvider } = await load("index.ts");
    const addressId = randomUUID(),
      registryId = randomUUID();
    await admin.query(
      "insert into cribwise_property_addresses(id,scope_id,property_id,precision,country,unit_identifier,building_number,street,postcode) values($1,$2,$3,'unit','GB','5','12','Demo Road','XY1 2ZZ')",
      [addressId, personal, flat],
    );
    await admin.query(
      "insert into cribwise_property_identifiers(id,scope_id,property_id,kind,namespace,value) values($1,$2,$3,'registry','uprn','123456')",
      [registryId, personal, flat],
    );
    const args = {
      target: {
        reference: "123456",
        address: "12 Demo Road XY1 2ZZ",
        unit: "5",
        country: "GB",
        level: "dwelling",
      },
      version: "fixture",
      licence: mockEnergy().definition.licence,
      privateScopeId: personal,
    };
    const base = {
      source: "Synthetic",
      reference: "Test",
      precision: "dwelling",
      observedAt: "2025-01-01T00:00:00Z",
      expiresAt: "2099-01-01T00:00:00Z",
    };
    const amount = { currency: "GBP", minorUnits: 1000 };
    const providers = [
      waterProvider({
        ...args,
        data: {
          ...base,
          water: null,
          wastewater: null,
          region: "Demo",
          payment: "unknown",
          meter: "unknown",
          meterBasis: "unknown",
          reportedBill: { amount, period: "month" },
        },
      }),
      broadbandProvider({
        ...args,
        data: {
          ...base,
          kind: "infrastructure",
          technology: "Fibre",
          downloadMbps: null,
          uploadMbps: null,
          fullFibre: true,
          gigabit: null,
          providers: null,
        },
      }),
      mobileProvider({
        ...args,
        data: {
          ...base,
          observations: [
            { operator: "Demo", generation: "5G", indoor: null, outdoor: "good", kind: "modelled" },
          ],
        },
      }),
      expenseProvider({
        ...args,
        data: {
          ...base,
          charges: [
            {
              id: randomUUID(),
              label: "Parking",
              category: "parking",
              amount,
              period: "month",
              payment: "separate",
              liability: "renter_confirmed",
              includesWater: false,
            },
          ],
        },
      }),
    ];
    for (const p of providers) {
      registry.register(p, { configured: true, available: true, priority: 1 });
      const result = await run(
        {
          ...request,
          target: { id: flat, level: "dwelling" },
          attribute: p.definition.attributes[0],
          eventId: randomUUID(),
          registryId,
          addressId,
        },
        p.definition.id,
      );
      assert.equal(result.status, "stored");
    }
    const read = async (client, section) =>
      (await client.query("select public.cribwise_passport($1,$2,0,50,'','') as data", [flat, section]))
        .rows[0].data;
    for (const section of ["passport", "history"]) {
      const view = await read(alice, section);
      for (const p of providers)
        assert.ok(
          view.facts.some(
            (f) => f.attribute === p.definition.attributes[0] && f.value.startsWith("KWU1:"),
          ),
        );
      assert.ok(!JSON.stringify(view).includes("Demo Road"));
      assert.equal(await read(anon, section), null);
      assert.equal(await read(bob, section), null);
    }
  });
}
