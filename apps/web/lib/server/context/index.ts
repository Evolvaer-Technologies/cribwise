import "server-only";
import { z } from "zod";
import {
  knowledgeJurisdiction,
  normaliseCosts,
  moneyFromDecimal,
  moneyFromMinor,
  calculationVersion,
  type Money,
  type PassportFact,
} from "@evolvaer/contracts";
import { housingKnowledge } from "@evolvaer/intelligence/knowledge";
import { authorizedSources } from "./access";
import { contextInput, selection, type ContextInput } from "./topics";

export type { ContextInput };
export const contextByteLimit = 16384;
type Jurisdiction = z.infer<typeof knowledgeJurisdiction>;
type Period = "week" | "month" | "year";
type Sources = Awaited<ReturnType<typeof authorizedSources>>;
type Comparison = Awaited<ReturnType<Sources["comparison"]>>;

const labels: Partial<Record<PassportFact["attribute"], RegExp>> = {
  epc: /^[A-G]$/,
  council_tax: /^[A-I]$/,
  heating: /^(gas|electric|oil|heat pump|district heating)$/i,
  broadband: /^(FTTP|FTTC|ADSL|cable|full fibre)$/i,
  water: /^(metered|unmetered)$/i,
  availability: /^(available|unavailable)$/i,
  community: /^(quiet|noisy|damp|mould|poor signal|good signal)$/i,
  neighbourhood: /^(quiet|noisy)$/i,
  property_condition: /^(good|poor|damp|mould)$/i,
  maintenance: /^(pending|resolved)$/i,
  insulation: /^(poor|average|good)$/i,
};
function knowledgeAttributes(question: string | undefined, topic: string | null, fields: readonly string[]) {
  const attributes = new Set(fields);
  const patterns: [RegExp, string[]][] = [
    [/\b(epc|energy rating|energy|heating|electricity|gas|insulation|kwh|kilowatt)\b/i,
      ["energy", "epc", "energyRating", "tariff", "unitRate", "standingCharge", "consumption", "kWh"]],
    [/\b(rent|bills?|utilities|budget|afford|cost|fees?)\b/i,
      ["rent", "housingCost", "budget", "householdBudget", "deposit", "contract", "fees"]],
    [/\b(council tax|tax band|council)\b/i, ["councilTax", "tax", "band", "billingAuthority"]],
    [/\b(water|meter|water bill)\b/i, ["water", "waterBill", "meter", "metered"]],
    [/\b(broadband|internet|wi-?fi)\b/i, ["broadband", "internet", "wifi", "connectivity"]],
    [/\b(tenanc\w*|lease|contract|notice|landlord)\b/i, ["tenancy", "contract", "lease", "fees"]],
  ];
  for (const [pattern, values] of patterns)
    if (pattern.test(question ?? "")) values.forEach((value) => attributes.add(value));
  if (topic === "deposit") attributes.add("deposit");
  if (topic === "contract") attributes.add("tenancy");
  return [...attributes];
}
function project(f: PassportFact) {
  // Only typed values and controlled labels cross into explanation context.
  const omitted = typeof f.value === "string" && !labels[f.attribute]?.test(f.value);
  return { ...f, value: omitted ? null : f.value, withheld: omitted, trust: "untrusted_data" as const };
}
function active(f: PassportFact, now: number) {
  return (
    f.verification !== "superseded" &&
    f.freshness !== "stale" &&
    (!f.expiresAt || Date.parse(f.expiresAt) > now) &&
    [f.effectiveFrom, f.observedAt, f.retrievedAt].every((t) => !t || Date.parse(t) <= now)
  );
}
function gbp(value?: number | null) {
  if (value == null || !/^\d+(\.\d{1,2})?$/.test(String(value))) return null;
  return moneyFromDecimal(String(value), "GBP", 2);
}
function rent(amount: Money | null, from: Period | "contract" | null, to: Period) {
  if (!amount || !from || from === "contract") return null;
  try {
    const rates = normaliseCosts(amount.currency, [{ amount, period: from }]);
    return {
      kind: "rent_only" as const,
      period: to,
      amount: rates[to === "week" ? "weekly" : to === "month" ? "monthly" : "annual"],
      version: calculationVersion,
    };
  } catch {
    return null;
  }
}
function contractRent(weekly: Money | null, weeks?: number | null) {
  if (!weekly || !weeks) return null;
  return {
    kind: "rent_only" as const,
    period: "contract" as const,
    amount: moneyFromMinor(weekly.currency, BigInt(weekly.minorUnits) * BigInt(weeks)),
    version: calculationVersion,
  };
}
function compare(data: Comparison, choice: ReturnType<typeof selection>, period: Period) {
  return data.options.slice(0, 8).map((o, i) => ({
    option: i + 1,
    updatedAt: data.updated_at,
    trust: "untrusted_data" as const,
    ...(choice.pricing ? { basis: "unknown", calculated: rent(gbp(o.weeklyRent), "week", period) } : {}),
    ...(choice.topic === "deposit" ? { deposit: gbp(o.deposit) } : {}),
    ...(choice.topic === "bills" || choice.pricing ? { bills: o.bills ?? "unknown" } : {}),
    ...(choice.topic === "contract"
      ? {
          contractWeeks: o.contractWeeks ?? null,
          basis: "unknown",
          calculated: contractRent(gbp(o.weeklyRent), o.contractWeeks),
        }
      : {}),
    ...(choice.topic === "journey" ? { commuteMinutes: o.commuteMinutes ?? null } : {}),
  }));
}

async function assemble(request: Request, raw: ContextInput, region?: Jurisdiction) {
  const input = contextInput.parse(raw);
  const jurisdiction = knowledgeJurisdiction.optional().parse(region) ?? null;
  const choice = selection(input);
  const sources = await authorizedSources(request, input);
  const [page, prices, comparison] = await Promise.all([
    input.propertyId && choice.fields.length ? sources.evidence() : null,
    input.propertyId && choice.offers ? sources.offers() : null,
    input.comparisonId && choice.comparison ? sources.comparison() : null,
  ]);
  const now = Date.now(),
    asOf = new Date(now).toISOString();
  const missing = new Set<string>(),
    uncertainty = new Set<string>();
  const period = input.preferences?.period ?? "month";
  if (!choice.topic) missing.add("unsupported_topic");
  if (!jurisdiction) missing.add("jurisdiction");
  const entry =
    choice.knowledge && jurisdiction
      ? housingKnowledge.lookup(choice.knowledge, { jurisdiction, asOf: asOf.slice(0, 10) })
      : null;
  const relatedKnowledge = jurisdiction
    ? housingKnowledge.relevant({
        jurisdiction,
        asOf: asOf.slice(0, 10),
        attributes: knowledgeAttributes(input.question, choice.topic, choice.fields),
        limit: 4,
      })
    : [];
  const knowledgeContent = [
    ...(entry ? [entry] : []),
    ...relatedKnowledge.filter((candidate) => candidate.id !== entry?.id),
  ].slice(0, 4);
  if (choice.knowledge && !knowledgeContent.length) missing.add("reviewed_knowledge");
  const knowledge = knowledgeContent.map((item) => ({
    id: item.id,
    version: item.version,
    category: item.category,
    definition: item.definition,
    explanation: item.explanation,
    sources: item.sources,
    effectiveDate: item.effectiveDate,
    reviewDate: item.reviewDate,
    purpose: item.purpose,
  }));
  const identity = sources.identity;
  const attributes = identity
    ? {
        ...(choice.fields.includes("physical_type") ? { physicalType: identity.physicalType } : {}),
        ...(choice.fields.includes("occupancy") ? { occupancy: identity.occupancy } : {}),
      }
    : {};
  const offers = (prices?.offers ?? [])
    .filter((o) => !o.expiresAt || Date.parse(o.expiresAt) > now)
    .map((o) => ({
      id: o.id,
      offerType: o.offerType,
      basis: o.basis,
      bills: o.bills,
      expiresAt: o.expiresAt,
      freshness: o.freshness,
      verification: o.verification,
      source: o.source,
      ...(choice.pricing
        ? {
            calculated: rent(
              o.currency && o.minorUnits !== null
                ? { currency: o.currency, minorUnits: o.minorUnits }
                : null,
              o.period,
              period,
            ),
            period: o.period,
            minorUnits: o.minorUnits,
            currency: o.currency,
          }
        : {}),
    }));
  const options = comparison ? compare(comparison, choice, period) : [];
  if (prices && !offers.length) missing.add("offers");
  if (offers.some((o) => o.freshness === "unknown")) uncertainty.add("unknown_freshness");
  if (offers.length) uncertainty.add("unverified_offers");
  if (choice.topic === "contract" && options.length) uncertainty.add("constant_weekly_rent_assumed");
  if (
    (choice.pricing && offers.length) ||
    ((choice.pricing || choice.topic === "contract") && options.length)
  )
    uncertainty.add("rent_only_not_total_cost");
  if (options.length) uncertainty.add("unverified_comparison");
  for (const option of options)
    for (const [key, value] of Object.entries(option))
      if (value === null || value === "unknown") missing.add("option_" + option.option + "_" + key);
  if (choice.pricing && offers.some((o) => !o.calculated)) missing.add("normalised_rent");
  if (choice.pricing && !prices && !comparison) missing.add("rental_price");
  if (choice.topic === "bills" && !prices && !comparison) missing.add("bills");
  if (choice.topic === "affordability") missing.add("personal_affordability_not_assessed");
  if (choice.topic === "deposit" && !comparison) missing.add("deposit");
  if (choice.topic === "journey" && !comparison) missing.add("journey");
  if (choice.topic === "contract" && !comparison) missing.add("contract_duration");
  const groups = new Map<string, ReturnType<typeof project>[]>();
  for (const f of page?.facts ?? []) {
    if (!active(f, now) || !choice.fields.includes(f.attribute)) continue;
    const group = groups.get(f.attribute) ?? [];
    // Offset pages can overlap while new evidence is arriving.
    if (group.some((row) => row.id === f.id && row.revision === f.revision)) continue;
    group.push(project(f));
    groups.set(f.attribute, group);
  }
  const facts = [...groups]
    .map(([attribute, records]) => {
      const conflict =
        records.some((f) => f.verification === "disputed") ||
        new Set(records.filter((f) => f.value !== null).map((f) => JSON.stringify(f.value))).size > 1;
      if (conflict) uncertainty.add("conflicting_claims");
      if (records.some((f) => f.withheld)) uncertainty.add("free_text_withheld");
      if (records.some((f) => f.freshness === "unknown")) uncertainty.add("unknown_freshness");
      if (records.some((f) => f.verification !== "independently_verified"))
        uncertainty.add("unverified_claims");
      return { attribute, conflict, records };
    })
    .sort((a, b) => Number(b.conflict) - Number(a.conflict));
  if (page)
    for (const field of choice.fields) {
      if (field === "physical_type" && attributes.physicalType !== "unknown" && attributes.physicalType)
        continue;
      if (field === "occupancy" && attributes.occupancy !== "unknown" && attributes.occupancy) continue;
      if (!groups.get(field)?.some((f) => f.value !== null)) missing.add(field);
    }

  if (page?.nextOffset || prices?.nextOffset || (comparison && comparison.options.length > 8))
    uncertainty.add("partial_context");
  const result = {
    asOf,
    jurisdiction,
    topic: choice.topic,
    property: identity
      ? {
          id: identity.id,
          canonicalId: identity.canonicalId,
          level: identity.level,
          physicalType: identity.physicalType,
          occupancy: identity.occupancy,
        }
      : null,
    activeHousingProfile: sources.profile
      ? { householdType: sources.profile.householdType, version: sources.profile.version }
      : null,
    activeLocationComparison: sources.locationComparison
      ? { locationCount: sources.locationComparison.locationIds.length }
      : null,
    attributes,
    facts,
    offers,
    options,
    knowledge,
    preferences: choice.pricing && input.preferences ? { period } : undefined,
    missing: [...missing],
    uncertainty: [...uncertainty],
  };
  // Drop whole records, retaining disputed groups and distinct values first.
  while (Buffer.byteLength(JSON.stringify(result)) > contextByteLimit) {
    if (!result.uncertainty.includes("partial_context")) result.uncertainty.push("partial_context");
    if (offers.length > 1) offers.pop();
    else if (facts.some((group) => group.records.length > 2)) {
      // Keep a representative of each distinct claim before repeating equivalent values.
      const group = facts.reduce((a, b) => (a.records.length >= b.records.length ? a : b));
      const seen = new Set<string>();
      const repeated = group.records.findIndex((f) => {
        const key = JSON.stringify(f.value);
        if (seen.has(key)) return true;
        seen.add(key);
        return false;
      });
      group.records.splice(repeated < 0 ? group.records.length - 1 : repeated, 1);
    } else if (facts.length) {
      const dropped = facts.pop()!;
      result.missing.push("omitted_" + dropped.attribute);
    } else if (knowledge.length) knowledge.pop();
    else throw Error("Context too large");
  }
  return { principalId: sources.principalId, context: result };
}
export type IntelligenceContext = Awaited<ReturnType<typeof assemble>>["context"];
export async function buildAuthorizedContext(
  request: Request,
  input: ContextInput,
  jurisdiction?: Jurisdiction,
) {
  try {
    return await assemble(request, input, jurisdiction);
  } catch {
    return null;
  }
}

export async function buildIntelligenceContext(
  request: Request,
  input: ContextInput,
  jurisdiction?: Jurisdiction,
): Promise<IntelligenceContext | null> {
  return (await buildAuthorizedContext(request, input, jurisdiction))?.context ?? null;
}
