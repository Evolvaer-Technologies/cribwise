import { createHash } from "node:crypto";
import { z } from "zod";
import {
  knowledgeContent,
  knowledgeEntry,
  knowledgeContext,
  knowledgeQuery,
  type KnowledgeEntry,
} from "@evolvaer/contracts";
import { initialKnowledge } from "./v1";

export function knowledgeHash(entry: KnowledgeEntry) {
  const { approval, status, ...content } = entry;
  return createHash("sha256")
    .update(JSON.stringify(knowledgeContent.parse(content)))
    .digest("hex");
}
const key = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, " ");
const concepts = [
  ["energy", "energyrating", "epc", "electricity", "gas", "heating", "insulation", "kwh",
    "kilowatt", "consumption", "tariff", "unitrate", "standingcharge"],
  ["rent", "housingcost", "budget", "affordability", "householdbudget", "deposit",
    "tenancy", "contract", "lease", "fees"],
  ["counciltax", "council_tax", "tax", "band", "billingauthority"],
  ["water", "waterbill", "meter", "metered"],
  ["broadband", "internet", "wifi", "connectivity"],
];
function expandConcepts(values: Iterable<string>) {
  const expanded = new Set([...values].map(key));
  for (const concept of concepts)
    if (concept.some((alias) => expanded.has(key(alias))))
      for (const alias of concept) expanded.add(key(alias));
  return expanded;
}
type Context = z.input<typeof knowledgeContext>;

// Construct only from trusted version-controlled content. Review access is internal.
export function createKnowledgeBase(entries: readonly KnowledgeEntry[]) {
  const history = z
    .array(knowledgeEntry)
    .parse(entries)
    .sort((a, b) => a.version - b.version);
  const keys = new Map<string, string>(),
    previous = new Map<string, KnowledgeEntry>();
  for (const entry of history) {
    if (entry.approval && entry.approval.contentHash !== knowledgeHash(entry))
      throw Error("Approval does not match content");
    const old = previous.get(entry.id);
    if (
      old &&
      (old.version === entry.version ||
        old.effectiveDate > entry.effectiveDate ||
        old.category !== entry.category)
    )
      throw Error("Invalid knowledge revision");
    previous.set(entry.id, entry);
    for (const alias of [entry.id, entry.topic]) {
      const normalized = key(alias);
      if (keys.has(normalized) && keys.get(normalized) !== entry.id)
        throw Error("Ambiguous knowledge topic");
      keys.set(normalized, entry.id);
    }
  }
  function current(context: Context) {
    const { asOf, jurisdiction } = knowledgeContext.parse(context);
    const latest = new Map<string, KnowledgeEntry>();
    for (const e of history) {
      if (e.effectiveDate > asOf || e.status === "draft" || e.status === "source_checked") continue;
      latest.set(e.id, e);
    }
    return [...latest.values()].filter(
      (e) => e.status === "published" && e.reviewDate > asOf && e.jurisdiction.includes(jurisdiction),
    );
  }
  function view({ approval, status, ...content }: KnowledgeEntry) {
    return structuredClone(content);
  }
  return {
    lookup(topic: string, context: Context) {
      const found = current(context).find(
        (e) => key(e.id) === key(topic) || key(e.topic) === key(topic),
      );
      return found ? view(found) : null;
    },
    relevant(raw: z.input<typeof knowledgeQuery>) {
      const q = knowledgeQuery.parse(raw);
      const exact = new Set(q.attributes.map(key));
      const wanted = expandConcepts(q.attributes);
      return current({ asOf: q.asOf, jurisdiction: q.jurisdiction })
        .filter((e) => !q.category || e.category === q.category)
        .map((e) => ({
          e,
          score:
            [...new Set(e.attributes.map(key))].filter((a) => exact.has(a)).length * 10 +
            [...new Set(e.attributes.map(key))].filter((a) => wanted.has(a)).length,
        }))
        .filter(({ score }) => (wanted.size ? score > 0 : !!q.category))
        .sort((a, b) => b.score - a.score || (a.e.id < b.e.id ? -1 : 1))
        .slice(0, q.limit)
        .map(({ e }) => view(e));
    },
  };
}
export const housingKnowledge = createKnowledgeBase(initialKnowledge);
