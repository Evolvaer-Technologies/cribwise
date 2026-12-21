import "server-only";
import {
  assistantRequest,
  assistantResponse,
  calculateTrueCost,
  type AssistantToolName,
} from "@evolvaer/contracts";
import { z } from "zod";
import { boundedJson } from "./input";
import { explainHousingDetails } from "./explanations";
import { contextInput } from "../context/topics";
import type { IntelligenceContext } from "../context";

const topicByTool: Partial<Record<AssistantToolName, string>> = {
  viewing_checklist: "checks",
  property_intelligence: "checks",
  financial_calculation: "affordability",
  transport: "journey",
  community_observations: "community",
};

const topicsByTool: Partial<Record<AssistantToolName, readonly string[]>> = {
  property_intelligence: [
    "epc", "kwh", "standing-charges", "energy", "council-tax", "deposit",
    "contract", "water", "broadband", "hmo", "bills", "checks",
  ],
  financial_calculation: ["weekly", "affordability", "bills", "deposit", "contract"],
  transport: ["journey"],
  community_observations: ["community"],
  comparison: ["weekly", "affordability", "bills", "deposit", "contract", "journey", "checks"],
  evidence_retrieval: [
    "epc", "kwh", "standing-charges", "energy", "council-tax", "deposit",
    "contract", "water", "broadband", "hmo", "bills", "community", "checks",
  ],
};

const requiredContext: Partial<Record<AssistantToolName, "propertyId" | "comparisonId" | "locationComparisonId">> = {
  property_intelligence: "propertyId",
  community_observations: "propertyId",
  evidence_retrieval: "propertyId",
  comparison: "comparisonId",
};
const forcedTopic: Partial<Record<AssistantToolName, string>> = {
  viewing_checklist: "checks",
  transport: "journey",
  community_observations: "community",
};
function rejectToolInput(): never {
  z.literal(true).parse(false);
  throw Error("Unreachable");
}

const communityRows = assistantResponse.shape.communityObservations;
const groupBudgetTotals = z.strictObject({
  memberCount: z.number().int().positive(),
  weekly: z.strictObject({
    minorUnits: z.number().int().nonnegative().nullable(),
    contributors: z.number().int().nonnegative(),
    complete: z.boolean(),
  }),
  monthly: z.strictObject({
    minorUnits: z.number().int().nonnegative().nullable(),
    contributors: z.number().int().nonnegative(),
    complete: z.boolean(),
  }),
  upfront: z.strictObject({
    minorUnits: z.number().int().nonnegative().nullable(),
    contributors: z.number().int().nonnegative(),
    complete: z.boolean(),
  }),
  tenancy: z.strictObject({
    minorUnits: z.number().int().nonnegative().nullable(),
    contributors: z.number().int().nonnegative(),
    weeks: z.number().int().positive().nullable(),
    complete: z.boolean(),
  }),
});

async function retrieveGroupBudget(request: Request, groupId: string) {
  const authorization = request.headers.get("authorization");
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!authorization || !key || !url) throw Error("Household budget unavailable");
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
  const response = await fetch(new URL("/rest/v1/rpc/get_cribwise_group_budget_totals", url), {
    method: "POST",
    headers: {
      authorization,
      apikey: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_group_id: groupId }),
    signal,
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw Error("Household budget unavailable");
  return groupBudgetTotals.parse(await boundedJson(response, 4096, signal));
}

async function retrieveCommunity(request: Request, question: string, propertyId: string) {
  const authorization = request.headers.get("authorization");
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!authorization || !key || !url) throw Error("Unavailable");
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
  const response = await fetch(new URL("/rest/v1/rpc/cribwise_assistant_retrieve", url), {
    method: "POST",
    headers: {
      authorization,
      apikey: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_query: { question, propertyId } }),
    signal,
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw Error("Community evidence unavailable");
  return communityRows.parse(await boundedJson(response, 32768, signal));
}

function sourceType(source: string): "official" | "listing" | "community_report" | "comparison" | "calculation" | "user_supplied" | "unknown" {
  if (source === "official") return "official";
  if (source === "listing" || source === "advertised") return "listing";
  if (source === "community") return "community_report";
  if (source === "calculation") return "calculation";
  if (source === "personal") return "user_supplied";
  return "unknown";
}

function evidenceReferences(
  ids: string[],
  context: IntelligenceContext,
  communityObservations: z.infer<typeof communityRows>,
) {
  const facts = context.facts.flatMap((group) => group.records);
  return ids.map((id) => {
    const community = communityObservations.find((item) => item.id === id);
    if (community) {
      return {
        id,
        label: "Eligible community observation",
        sourceType: "community_report" as const,
        observedAt: null,
        limitation: community.limitation,
      };
    }
    if (id.startsWith("knowledge:")) {
      const knowledge = context.knowledge.find((entry) => id === `knowledge:${entry.id}@${entry.version}`);
      return {
        id,
        label: knowledge ? `Reviewed guidance · ${knowledge.id}` : "Reviewed guidance",
        sourceType: "official" as const,
        observedAt: knowledge?.sources.length
          ? new Date(knowledge.sources.map((source) => source.checkedOn).sort().slice(-1)[0]).toISOString()
          : null,
        dateLabel: "checked" as const,
        limitation: "Reviewed guidance applies only to its stated jurisdiction and review period.",
      };
    }
    if (id.startsWith("option:")) {
      const observedAt = id.slice(id.indexOf("@") + 1);
      return {
        id,
        label: "Saved comparison record",
        sourceType: "comparison" as const,
        observedAt: Number.isNaN(Date.parse(observedAt)) ? null : new Date(observedAt).toISOString(),
        dateLabel: "updated" as const,
        limitation: "User-saved comparison details; not independently verified.",
      };
    }
    const fact = facts.find((item) => `${item.id}@${item.revision}` === id);
    if (fact) {
      const limitation = fact.verification !== "independently_verified"
        ? "Reported information; not independently verified."
        : fact.freshness === "stale"
          ? "This observation is marked out of date."
          : null;
      return {
        id,
        label: `${fact.source.replaceAll("_", " ")} · ${fact.attribute.replaceAll("_", " ")}`,
        sourceType: sourceType(fact.source),
        observedAt: fact.observedAt,
        dateLabel: "observed" as const,
        limitation,
      };
    }
    const offer = context.offers.find((item) => item.id === id);
    if (offer) {
      return {
        id,
        label: "Property rental offer",
        sourceType: sourceType(offer.source),
        observedAt: null,
        limitation: `Advertised terms are ${offer.verification.replaceAll("_", " ")}; confirm with the provider.`,
      };
    }
    if (context.property?.id === id) {
      return {
        id,
        label: "Canonical property record",
        sourceType: "unknown" as const,
        observedAt: null,
        limitation: "Identity record only; property characteristics are not independently verified.",
      };
    }
    return {
      id,
      label: "Authorised evidence",
      sourceType: "unknown" as const,
      observedAt: null,
      limitation: "Source metadata is unavailable.",
    };
  });
}

export async function invokeHousingTool(request: Request, raw: unknown) {
  const parsed = assistantRequest.parse(raw);
  const allowedTopics = topicsByTool[parsed.tool];
  if (allowedTopics && parsed.context.topic && !allowedTopics.includes(parsed.context.topic))
    rejectToolInput();
  const required = requiredContext[parsed.tool];
  if (required && !parsed.context[required]) rejectToolInput();
  if (parsed.tool === "transport" && !parsed.context.comparisonId && !parsed.context.locationComparisonId)
    rejectToolInput();

  const context = contextInput.parse({
    ...parsed.context,
    topic: forcedTopic[parsed.tool] ?? parsed.context.topic ?? topicByTool[parsed.tool],
    question: parsed.question,
  });
  let financialCalculation: ReturnType<typeof assistantResponse.shape.financialCalculation.parse> = null;
  if (parsed.financialInput) {
    try {
      const calculation = calculateTrueCost(parsed.financialInput);
      financialCalculation = {
        version: calculation.calculationVersion,
        monthlyCost: calculation.monthlyCost,
        annualisedCost: calculation.annualisedCost,
        contractCost: calculation.contractCost,
        upfrontCashRequirement: calculation.upfrontCashRequirement,
        refundableDeposit: calculation.refundableDeposit,
        unknownExpenseCategories: calculation.unknownExpenseCategories,
        assumptions: calculation.assumptions,
      };
    } catch (error) {
      if (error instanceof Error) throw new InvalidFinancialInput();
      throw error;
    }
  }
  const explanationResult = await explainHousingDetails(request, context, {
    allowAI: parsed.tool === "explain_housing" && !parsed.context.groupId && parsed.allowAI,
  });
  if (!explanationResult) return null;
  const householdBudget = parsed.context.groupId &&
    (context.topic === "weekly" || context.topic === "affordability") &&
    /\b(?:afford(?:ability|able)?|budget|costs?)\b/i.test(parsed.question)
    ? await retrieveGroupBudget(request, parsed.context.groupId)
    : null;
  const householdEvidenceId = householdBudget
    ? `household-budget:${parsed.context.comparisonId}`
    : null;
  const householdFacts = householdBudget && householdEvidenceId
    ? [
        {
          id: "household-monthly-budget",
          text: householdBudget.monthly.complete && householdBudget.monthly.minorUnits !== null
            ? `The consented combined monthly budget is £${(householdBudget.monthly.minorUnits / 100).toFixed(2)}.`
            : "A complete consented combined monthly budget is not available, so monthly affordability is unknown.",
          evidenceIds: [householdEvidenceId],
          calculationVersion: "household-affordability-v1",
        },
        ...explanationResult.context.options.flatMap((option) => {
          const amount = option.calculated?.amount;
          if (!amount) return [];
          const comparisonEvidenceId =
            `option:group-${parsed.context.comparisonId}-option-${option.option}@${option.updatedAt}`;
          const rentText = `Option ${option.option} monthly rent is ${amount.currency} ${(amount.minorUnits / 100).toFixed(2)} before bills and other expenses.`;
          const monthlyBudget = householdBudget.monthly;
          const comparisonText = amount.currency === "GBP" &&
            monthlyBudget.complete && monthlyBudget.minorUnits !== null
            ? amount.minorUnits <= monthlyBudget.minorUnits
              ? ` This rent is within the consented combined monthly budget by £${((monthlyBudget.minorUnits - amount.minorUnits) / 100).toFixed(2)}.`
              : ` This rent is above the consented combined monthly budget by £${((amount.minorUnits - monthlyBudget.minorUnits) / 100).toFixed(2)}.`
            : "";
          return [{
            id: `household-option-${option.option}-rent`,
            text: rentText + comparisonText,
            evidenceIds: [comparisonEvidenceId],
            calculationVersion: option.calculated?.version ?? "household-affordability-v1",
          }];
        }),
      ]
    : [];
  const answer = householdBudget
    ? {
        title: "Household rent-only affordability check",
        summary: householdFacts.map((fact) => fact.text).join(" "),
        supportingFacts: householdFacts.map((fact) => ({
          text: fact.text,
          evidenceIds: fact.evidenceIds,
          calculationVersion: fact.calculationVersion,
        })),
        personalImplications: [
          "This uses consented household-level totals only. It does not expose any member’s individual budget or preferences.",
        ],
        uncertainties: [
          householdBudget.monthly.complete
            ? "Rent-only comparison; bills, upfront costs and other expenses are not included."
            : "At least one member has not shared a monthly budget for this group; collective affordability remains unknown.",
        ],
        recommendedQuestions: [
          "Are bills and other recurring costs included in each option’s rent?",
          "What upfront costs and tenancy length should the household include?",
        ],
        evidenceIds: [...new Set(householdFacts.flatMap((fact) => fact.evidenceIds))],
        knowledgeReferences: [],
        mode: "deterministic" as const,
      }
    : explanationResult.answer;
  const communityObservations = parsed.tool === "community_observations"
    ? await retrieveCommunity(
        request,
        parsed.question,
        explanationResult.context.property?.canonicalId ?? parsed.context.propertyId!,
      )
    : [];
  const evidenceIds = [...new Set([
    ...answer.evidenceIds,
    ...communityObservations.map((observation) => observation.id),
  ])];
  const claims = [
    ...answer.supportingFacts.map((fact, index) => ({
      id: `claim-${index + 1}`,
      text: fact.text,
      evidenceIds: fact.evidenceIds,
      ...(fact.calculationVersion ? { calculationVersion: fact.calculationVersion } : {}),
    })),
    ...communityObservations.map((observation, index) => ({
      id: `community-claim-${index + 1}`,
      text: [
        observation.category,
        observation.subject,
        observation.value && `${observation.value}${observation.unit ? ` ${observation.unit}` : ""}`,
      ].filter(Boolean).join(" · "),
      evidenceIds: [observation.id],
    })),
  ];
  const property = explanationResult.context.property;
  const propertyCards = property ? [{
    id: property.id,
    canonicalId: property.canonicalId,
    level: property.level,
    label: `${property.physicalType.replaceAll("_", " ")} · ${property.level}`,
    physicalType: property.physicalType,
    occupancy: property.occupancy,
    limitation: "Canonical identity only. Attributes and availability require separate evidence.",
  }] : [];
  return assistantResponse.parse({
    tool: parsed.tool,
    answer,
    financialCalculation,
    claims,
    evidence: [
      ...evidenceReferences(
        evidenceIds.filter((id) => id !== householdEvidenceId),
        explanationResult.context,
        communityObservations,
      ),
      ...(householdEvidenceId ? [{
        id: householdEvidenceId,
        label: "Consented household budget aggregate",
        sourceType: "calculation" as const,
        observedAt: null,
        limitation: "Group-level total only; individual budgets and member identities are not disclosed.",
      }] : []),
    ],
    propertyCards,
    communityObservations,
    calculations: answer.supportingFacts.flatMap((fact, index) =>
      fact.calculationVersion
        ? [{ id: `calculation-${index + 1}`, version: fact.calculationVersion, statement: fact.text }]
        : [],
    ),
    context: {
      propertyId: parsed.context.propertyId ?? null,
      comparisonId: parsed.context.comparisonId ?? null,
      groupId: parsed.context.groupId ?? null,
      locationComparisonId: parsed.context.locationComparisonId ?? null,
      housingProfileId: parsed.context.housingProfileId ?? null,
      housingProfileVersion: parsed.context.housingProfileVersion ?? null,
    },
    suggestedActions: answer.recommendedQuestions.map((label, index) => ({
      id: `question-${index + 1}`,
      kind: "ask_question",
      label,
      requiresConfirmation: false,
    })),
  });
}

export class InvalidFinancialInput extends Error {}
