import { it, expect } from "vitest";
import { knowledgeEntry, type KnowledgeEntry } from "@evolvaer/contracts";
import {
  createKnowledgeBase,
  housingKnowledge,
  knowledgeHash,
} from "../../../../packages/intelligence/knowledge/service";
import { initialKnowledge } from "../../../../packages/intelligence/knowledge/v1";

const context = { jurisdiction: "England" as const, asOf: "2026-12-20" };
const entry = (id: string) => initialKnowledge.find((e) => e.id === id)!;
// Synthetic approvals are never stored in the catalogue.
function approve(
  e: KnowledgeEntry,
  role: NonNullable<KnowledgeEntry["approval"]>["role"] = "editor",
): KnowledgeEntry {
  return {
    ...e,
    status: "published",
    approval: {
      role,
      reviewer: "Test only",
      approvedOn: e.effectiveDate,
      reviewReference: "fixture",
      contentHash: knowledgeHash(e),
    },
  };
}
it("validates every source-checked topic and keeps the initial corpus unpublished", () => {
  expect(initialKnowledge.map((e) => e.id)).toEqual([
    "epc",
    "energy-tariffs",
    "kwh",
    "standing-charges",
    "council-tax",
    "deposits",
    "tenancies",
    "bills-included",
    "water-meters",
    "broadband",
    "hmo",
    "affordability",
  ]);
  for (const e of initialKnowledge) {
    expect(knowledgeEntry.parse(e).status).toBe("source_checked");
    expect(housingKnowledge.lookup(e.topic, context)).toBeNull();
    expect(housingKnowledge.relevant({ ...context, attributes: e.attributes })).toEqual([]);
  }
});
it("requires specialist review and binds approval to the exact text", () => {
  for (const id of ["deposits", "affordability"]) {
    expect(() => createKnowledgeBase([approve(entry(id))])).toThrow();
    const e = approve(entry(id), id === "deposits" ? "legal" : "financial");
    expect(() => createKnowledgeBase([{ ...e, definition: "Changed" }])).toThrow();
    expect(createKnowledgeBase([e]).lookup(id, context)).not.toHaveProperty("approval");
  }
  expect(() => createKnowledgeBase([{ ...entry("hmo"), status: "published" }])).toThrow();
});
it("retrieves exact topics within geographic and date bounds, isolating returned values", () => {
  const e = approve(entry("epc")),
    kb = createKnowledgeBase([e]);
  expect(kb.lookup(" EPC   RATINGS ", context)?.id).toBe("epc");
  expect(kb.lookup("ep", context)).toBeNull();
  expect(kb.lookup("epc", { ...context, jurisdiction: "Scotland" })).toBeNull();
  expect(kb.lookup("epc", { ...context, asOf: "2026-12-18" })).toBeNull();
  kb.lookup("epc", context)!.sources.length = 0;
  expect(kb.lookup("epc", context)?.sources.length).toBe(1);
});
it("orders by distinct attribute overlap then id regardless of input order", () => {
  const rows = ["standing-charges", "kwh", "energy-tariffs"].map((id) => approve(entry(id)));
  for (const list of [rows, [...rows].reverse()]) {
    const kb = createKnowledgeBase(list);
    expect(
      kb
        .relevant({ ...context, category: "energy", attributes: ["energy", "energy", "standingCharge"] })
        .map((e) => e.id),
    ).toEqual(["standing-charges", "energy-tariffs", "kwh"]);
    expect(kb.relevant({ ...context, category: "energy", limit: 1 })).toHaveLength(1);
    expect(kb.relevant({ ...context, category: "budget" })).toEqual([]);
    expect(kb.relevant(context)).toEqual([]);
  }
});
it("uses curated concept aliases for semantic retrieval without bypassing review scopes", () => {
  const kb = createKnowledgeBase([
    approve(entry("energy-tariffs")),
    approve(entry("kwh")),
    approve(entry("council-tax"), "legal"),
  ]);
  expect(kb.relevant({ ...context, attributes: ["electricity"] }).map((e) => e.id))
    .toEqual(["energy-tariffs", "kwh"]);
  expect(kb.relevant({
    ...context,
    jurisdiction: "Scotland",
    attributes: ["electricity"],
  }).map((e) => e.id)).toEqual(["energy-tariffs", "kwh"]);
  expect(kb.relevant({
    ...context,
    asOf: "2026-12-18",
    attributes: ["electricity"],
  })).toEqual([]);
});
it("ignores drafts and never revives older publications after expiry or withdrawal", () => {
  const a = approve(entry("kwh"));
  const b = approve({
    ...entry("kwh"),
    version: 2,
    effectiveDate: "2027-01-01",
    reviewDate: "2027-02-01",
  });
  const c = { ...entry("kwh"), version: 3, status: "draft" as const, effectiveDate: "2027-01-02" };
  const kb = createKnowledgeBase([c, b, a]);
  expect(kb.lookup("kwh", context)?.version).toBe(1);
  expect(kb.lookup("kwh", { ...context, asOf: "2027-01-02" })?.version).toBe(2);
  expect(kb.lookup("kwh", { ...context, asOf: b.reviewDate })).toBeNull();
  expect(
    createKnowledgeBase([a, b, { ...c, status: "withdrawn" }]).lookup("kwh", {
      ...context,
      asOf: c.effectiveDate,
    }),
  ).toBeNull();
});
it("rejects ambiguous histories, unsafe sources and invalid review windows", () => {
  const a = entry("kwh");
  expect(() => createKnowledgeBase([a, a])).toThrow();
  expect(() => createKnowledgeBase([a, { ...entry("epc"), topic: "kwh" }])).toThrow();
  expect(() =>
    createKnowledgeBase([{ ...a, sources: [{ ...a.sources[0], url: "javascript:void(0)" }] }]),
  ).toThrow();
  expect(() => createKnowledgeBase([{ ...a, reviewDate: a.effectiveDate }])).toThrow();
});
