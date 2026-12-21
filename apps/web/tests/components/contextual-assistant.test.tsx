// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContextualAssistant } from "@/app/intelligence/contextual-assistant";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
}));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
    },
    from: () => {
      let payload: { messages?: unknown } = {};
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        order: () => query,
        limit: async () => ({ data: [], error: null }),
        insert: (value: { messages?: unknown }) => {
          payload = value;
          mocks.insert(value);
          return query;
        },
        single: async () => ({
          data: {
            id: "00000000-0000-4000-8000-000000000001",
            group_id: null,
            messages: payload.messages,
            expires_at: "2030-01-08T00:00:00.000Z",
          },
          error: null,
        }),
      };
      return query;
    },
  },
}));

beforeEach(() => {
  mocks.insert.mockReset();
  mocks.getSession.mockResolvedValue({
    data: { session: { access_token: "test-token", user: { id: "user-1" } } },
    error: null,
  });
  mocks.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: vi.fn() } },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("requires explicit profile consent and renders validated deterministic cost results", async () => {
  const result = {
    tool: "financial_calculation",
    answer: {
      title: "Housing costs",
      summary: "The entered rent is calculated.",
      supportingFacts: [],
      personalImplications: ["Bills are excluded."],
      uncertainties: [],
      recommendedQuestions: ["Confirm the bills."],
      evidenceIds: [],
      knowledgeReferences: [],
      mode: "deterministic",
    },
    financialCalculation: {
      version: "true-cost-v1",
      monthlyCost: { currency: "GBP", minorUnits: 43333 },
      annualisedCost: { currency: "GBP", minorUnits: 520000 },
      contractCost: null,
      upfrontCashRequirement: null,
      refundableDeposit: null,
      unknownExpenseCategories: [],
      assumptions: ["The entered rent is used."],
    },
    claims: [],
    evidence: [],
    propertyCards: [],
    communityObservations: [],
    calculations: [],
    context: {
      propertyId: null,
      comparisonId: null,
      groupId: null,
      locationComparisonId: null,
      housingProfileId: "00000000-0000-4000-8000-000000000002",
      housingProfileVersion: 3,
    },
    suggestedActions: [{
      id: "question-1",
      kind: "ask_question",
      label: "Confirm the bills.",
      requiresConfirmation: false,
    }],
  };
  const fetch = vi.fn().mockResolvedValue(new Response(
    `event: status\ndata: {"status":"retrieving_authorized_evidence"}\n\n` +
    `event: result\ndata: ${JSON.stringify(result)}\n\n`,
    { headers: { "Content-Type": "text/event-stream" } },
  ));
  vi.stubGlobal("fetch", fetch);
  const user = userEvent.setup();
  render(<ContextualAssistant context={{
    housingProfileId: "00000000-0000-4000-8000-000000000002",
    housingProfileVersion: 3,
    topic: "checks",
  }} />);
  expect(screen.getByRole("link", { name: "Review and edit your housing profile" }).getAttribute("href"))
    .toBe("/profile");

  const consent = await screen.findByLabelText(/Include this profile’s household type/);
  await user.click(consent);
  await user.selectOptions(screen.getByLabelText("What kind of help?"), "financial_calculation");
  await user.type(screen.getByLabelText("Rent amount in pounds"), "100");
  await user.selectOptions(screen.getByLabelText("Rent period"), "week");
  await user.selectOptions(screen.getByLabelText("Bills"), "included");
  await user.type(screen.getByLabelText("What would you like to understand?"), "Calculate rent");
  await user.click(screen.getByRole("button", { name: "Ask" }));

  expect(await screen.findByText("Deterministic cost calculation")).toBeTruthy();
  expect(fetch).toHaveBeenCalledOnce();
  const payload = JSON.parse(fetch.mock.calls[0][1].body);
  expect(payload.context).toMatchObject({
    housingProfileId: "00000000-0000-4000-8000-000000000002",
    housingProfileVersion: 3,
    includeHousingPreferences: true,
  });
  expect(payload.financialInput).toMatchObject({
    rent: { amount: { status: "known", value: { minorUnits: 10000 } } },
    inventoryComplete: true,
  });
  expect(mocks.insert).toHaveBeenCalledOnce();
  expect(JSON.stringify(mocks.insert.mock.calls[0][0])).not.toContain("financialInput");
});

it("keeps guest conversations in the browser and never sends private context", async () => {
  mocks.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
  const fetch = vi.fn().mockResolvedValue(Response.json({
    tool: "explain_housing",
    answer: {
      title: "Housing questions",
      summary: "Separate confirmed information from unknowns.",
      supportingFacts: [],
      personalImplications: ["General guidance only."],
      uncertainties: ["No private records were accessed."],
      recommendedQuestions: ["What should I confirm?"],
      evidenceIds: [],
      knowledgeReferences: [],
      mode: "deterministic",
    },
    financialCalculation: null,
    claims: [],
    evidence: [],
    propertyCards: [],
    communityObservations: [],
    calculations: [],
    context: {
      propertyId: null,
      comparisonId: null,
      groupId: null,
      locationComparisonId: null,
      housingProfileId: null,
      housingProfileVersion: null,
    },
    suggestedActions: [],
  }));
  vi.stubGlobal("fetch", fetch);
  const user = userEvent.setup();
  render(<ContextualAssistant context={{ topic: "checks" }} />);
  await screen.findByText(/Guest mode · general guidance only/);
  await user.type(screen.getByLabelText("What would you like to understand?"), "How do I compare costs?");
  await user.click(screen.getByRole("button", { name: "Ask" }));
  expect(await screen.findByText("Temporary guest conversation · not saved.")).toBeTruthy();
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][0]).toBe("/api/assistant/guest");
  expect(fetch.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
  expect(mocks.insert).not.toHaveBeenCalled();
});

it("saves simple-language and reviewed interface-language preferences locally", async () => {
  const stored = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
  const user = userEvent.setup();
  render(<ContextualAssistant context={{ topic: "checks" }} />);
  await user.click(screen.getByText("Explanation settings"));
  await user.selectOptions(screen.getByLabelText("Detail"), "simple");
  await user.selectOptions(screen.getByLabelText("Language"), "es");
  expect(screen.getByRole("heading", {
    name: "Pregunta sobre esta decisión de vivienda",
  })).toBeTruthy();
  await waitFor(() => expect(
    JSON.parse(stored.get("cribwise-explanation-settings") ?? "{}"),
  ).toMatchObject({ detail: "simple", language: "es" }));
});
