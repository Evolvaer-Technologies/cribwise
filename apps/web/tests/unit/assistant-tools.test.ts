import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const explain = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/ai/explanations", () => ({ explainHousingDetails: explain }));

import { invokeHousingTool } from "@/lib/server/ai/tools";

const answer = {
  title: "Viewing checks",
  summary: "Confirm the current condition.",
  supportingFacts: [],
  personalImplications: ["Check each room during the visit."],
  uncertainties: [],
  recommendedQuestions: ["When was this last inspected?"],
  evidenceIds: [],
  knowledgeReferences: [],
  mode: "deterministic" as const,
};

describe("authorised housing assistant tools", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    explain.mockReset().mockResolvedValue({
      answer,
      context: { facts: [], offers: [], knowledge: [], property: null },
    });
  });

  it("uses the authorised context service and constrains viewing checklists", async () => {
    const request = new Request("https://cribwise.invalid/api/assistant", {
      headers: { authorization: "Bearer session-token" },
    });
    const result = await invokeHousingTool(request, {
      tool: "viewing_checklist",
      context: {
        comparisonId: "00000000-0000-4000-8000-000000000001",
        topic: "weekly",
      },
      question: "What should I inspect?",
      allowAI: true,
    });
    expect(result).toMatchObject({
      tool: "viewing_checklist",
      answer,
      claims: [],
      evidence: [],
      calculations: [],
      suggestedActions: [{
        id: "question-1",
        kind: "ask_question",
        label: "When was this last inspected?",
        requiresConfirmation: false,
      }],
    });
    expect(explain).toHaveBeenCalledWith(
      request,
      expect.objectContaining({ topic: "checks", question: "What should I inspect?" }),
      { allowAI: false },
    );
  });

  it("preserves group scoping and rejects cross-context or malformed tool requests", async () => {
    const request = new Request("https://cribwise.invalid/api/assistant", {
      headers: { authorization: "Bearer session-token" },
    });
    await invokeHousingTool(request, {
      tool: "explain_housing",
      context: {
        groupId: "00000000-0000-4000-8000-000000000002",
        comparisonId: "00000000-0000-4000-8000-000000000001",
        topic: "weekly",
      },
      question: "Compare the options.",
    });
    expect(explain).toHaveBeenCalledWith(request, expect.objectContaining({
      groupId: "00000000-0000-4000-8000-000000000002",
      comparisonId: "00000000-0000-4000-8000-000000000001",
    }), { allowAI: false });

    await expect(invokeHousingTool(request, {
      tool: "unknown_tool",
      context: {},
      question: "Do anything",
    })).rejects.toThrow();
    await expect(invokeHousingTool(request, {
      tool: "explain_housing",
      context: {
        groupId: "00000000-0000-4000-8000-000000000002",
        propertyId: "00000000-0000-4000-8000-000000000001",
        comparisonId: "00000000-0000-4000-8000-000000000003",
      },
      question: "Show private details.",
    })).rejects.toThrow();
    expect(explain).toHaveBeenCalledTimes(1);
  });

  it("restricts each registered tool to its authorised domain and context", async () => {
    const request = new Request("https://cribwise.invalid/api/assistant", {
      headers: { authorization: "******" },
    });
    const propertyId = "00000000-0000-4000-8000-000000000001";
    await expect(invokeHousingTool(request, {
      tool: "community_observations",
      context: { propertyId, topic: "journey" },
      question: "Show commute data.",
    })).rejects.toThrow();
    await expect(invokeHousingTool(request, {
      tool: "property_intelligence",
      context: { topic: "checks" },
      question: "What is the condition?",
    })).rejects.toThrow();
    await invokeHousingTool(request, {
      tool: "transport",
      context: { comparisonId: propertyId, topic: "journey" },
      question: "How long is the journey?",
      allowAI: true,
    });
    expect(explain).toHaveBeenLastCalledWith(
      request,
      expect.objectContaining({ topic: "journey" }),
      { allowAI: false },
    );
  });

  it("returns only typed, dated community observations with provenance limitations", async () => {
    const propertyId = "00000000-0000-4000-8000-000000000001";
    const reportedAt = "2026-12-19T12:00:00.000Z";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([{
      id: "00000000-0000-4000-8000-000000000002",
      category: "Current resident experience",
      subject: "heating",
      value: "slow to warm",
      unit: null,
      observationPeriod: "Winter 2026",
      relationship: "current_resident",
      level: "building",
      reportedAt,
      limitation: "Community-reported; not independently verified.",
    }])));
    explain.mockResolvedValueOnce({
      answer,
      context: {
        facts: [],
        offers: [],
        knowledge: [],
        property: {
          id: propertyId,
          canonicalId: propertyId,
          level: "building",
          physicalType: "flat",
          occupancy: "unknown",
        },
      },
    });
    const request = new Request("https://cribwise.invalid/api/assistant", {
      headers: { authorization: "Bearer token" },
    });
    const result = await invokeHousingTool(request, {
      tool: "community_observations",
      context: { propertyId },
      question: "What do residents report about heating?",
    });

    expect(result?.communityObservations).toMatchObject([{
      category: "Current resident experience",
      level: "building",
      reportedAt,
      limitation: expect.stringContaining("not independently verified"),
    }]);
    expect(result?.evidence).toMatchObject([{
      sourceType: "community_report",
      observedAt: null,
    }]);
    expect(result?.claims).toMatchObject([{
      id: "community-claim-1",
      evidenceIds: ["00000000-0000-4000-8000-000000000002"],
    }]);
  });

  it("calculates supplied financial inputs deterministically and only for the financial tool", async () => {
    const request = new Request("https://cribwise.invalid/api/assistant", {
      headers: { authorization: "******" },
    });
    const financialInput = {
      currency: "GBP",
      rent: {
        amount: { status: "known", value: { currency: "GBP", minorUnits: 10000 } },
        basis: "property",
        source: "advertised",
        period: "week",
        bills: { status: "included" },
      },
      expenses: [],
      inventoryComplete: true,
    };
    const result = await invokeHousingTool(request, {
      tool: "financial_calculation",
      context: { topic: "affordability" },
      question: "Calculate the provided housing costs.",
      financialInput,
    });
    expect(result?.financialCalculation).toMatchObject({
      version: "true-cost-v1",
      monthlyCost: { currency: "GBP" },
      annualisedCost: { currency: "GBP" },
    });
    await expect(invokeHousingTool(request, {
      tool: "comparison",
      context: { comparisonId: "00000000-0000-4000-8000-000000000001" },
      question: "Compare",
      financialInput,
    })).rejects.toThrow();
  });
});
