import "server-only";
import {
  assistantRequest,
  assistantResponse,
  calculateTrueCost,
  type AssistantToolName,
} from "@evolvaer/contracts";
import { z } from "zod";
import { explainHousing } from "./explanations";
import { contextInput } from "../context/topics";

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
  const answer = await explainHousing(request, context, {
    allowAI: parsed.tool === "explain_housing" && parsed.allowAI,
  });
  if (!answer) return null;
  const evidenceIds = [...new Set(answer.evidenceIds)];
  return assistantResponse.parse({
    tool: parsed.tool,
    answer,
    financialCalculation,
    claims: answer.supportingFacts.map((fact, index) => ({
      id: `claim-${index + 1}`,
      text: fact.text,
      evidenceIds: fact.evidenceIds,
      ...(fact.calculationVersion ? { calculationVersion: fact.calculationVersion } : {}),
    })),
    evidence: evidenceIds.map((id) => ({
      id,
      label: id.startsWith("option:") ? "Authorised comparison record" : "Authorised property evidence",
    })),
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
