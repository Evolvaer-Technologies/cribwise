import { beforeEach, describe, expect, it, vi } from "vitest";

const explain = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/ai/explanations", () => ({ explainHousing: explain }));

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
  beforeEach(() => {
    explain.mockReset().mockResolvedValue(answer);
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
    expect(result).toEqual({ tool: "viewing_checklist", answer });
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
});
