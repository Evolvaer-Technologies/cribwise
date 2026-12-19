import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runnerImport } from "vite";

export async function energyTariffs(t, admin, alice, anon) {
  await t.test(
    "tariff observations retain revisions, respect the recorded cutoff and deny browser roles",
    async () => {
      const { tariffStore } = (
        await runnerImport("./packages/intelligence/energy/tariffs.ts", {
          configFile: false,
          envDir: false,
        })
      ).module;
      const store = tariffStore(admin);
      const selection = {
        plan: "Synthetic",
        fuel: "gas",
        kind: "supplier",
        region: "Test",
        meterType: "single",
        paymentMethod: "credit",
      };
      const input = {
        ...selection,
        version: 1,
        effectiveFrom: "2025-01-01",
        endExclusive: "2026-01-01",
        evidence: { recordId: randomUUID(), revision: 1 },
        source: "Synthetic rate sheet",
        standingPencePerDay: "21",
        unitPencePerKwh: { all: "6" },
      };
      await store.append(input);
      await store.append({ ...input, version: 2, standingPencePerDay: "25" });
      await assert.rejects(store.append(input), { code: "23505" });
      assert.deepEqual(await store.history(selection, new Date(0)), []);
      assert.deepEqual(
        (await store.history(selection, new Date("2100-01-01"))).map((r) => r.standingPencePerDay),
        ["21", "25"],
      );
      for (const actor of [alice, anon])
        await assert.rejects(actor.query("select * from private.cribwise_energy_tariffs"), {
          code: "42501",
        });
    },
  );
}
