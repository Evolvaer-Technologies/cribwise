import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as assistantPost } from "@/app/api/assistant/route";
import { POST as guestAssistantPost } from "@/app/api/assistant/guest/route";
import { POST as discoverAssistantPost } from "@/app/api/assistant/discover/route";
import { POST as documentPost } from "@/app/api/tenancy-documents/route";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  getUser: vi.fn(),
  insert: vi.fn(),
}));
vi.mock("@/lib/server/ai/tools", () => ({ invokeHousingTool: mocks.invoke }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({ insert: mocks.insert }),
  }),
}));

function request(path: string, value: unknown, authorization = "Bearer test-token") {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
    body: JSON.stringify(value),
  });
}

describe("grounded assistant API routes", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
    mocks.invoke.mockReset();
    mocks.getUser.mockReset();
    mocks.insert.mockReset();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("requires a typed tool request and does not invoke without an authenticated header", async () => {
    const body = { tool: "explain_housing", context: { topic: "rent" }, question: "Explain the rent." };
    expect((await assistantPost(request("/api/assistant", body, ""))).status).toBe(401);
    expect((await assistantPost(request("/api/assistant", { ...body, context: { groupId: "bad" } }))).status)
      .toBe(400);
    expect(mocks.invoke).not.toHaveBeenCalled();
    mocks.invoke.mockResolvedValue({
      tool: "explain_housing",
      financialCalculation: null,
      answer: {
        title: "Rent",
        summary: "The price is weekly.",
        supportingFacts: [],
        personalImplications: ["Check bills separately."],
        uncertainties: [],
        recommendedQuestions: ["What does the rent include?"],
        evidenceIds: [],
        knowledgeReferences: [],
        mode: "deterministic",
      },
      claims: [],
      evidence: [],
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
    });
    const response = await assistantPost(request("/api/assistant", body));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const stream = await response.text();
    expect(stream).toContain('event: status\ndata: {"status":"retrieving_authorized_evidence"}');
    expect(stream).toContain("event: result");
    expect(stream).toContain('"propertyCards":[]');
    expect(mocks.invoke).toHaveBeenCalledWith(expect.any(Request), expect.objectContaining(body));
  });

  it("serves only non-persistent general guidance in the unauthenticated guest mode", async () => {
    const payload = { question: "How do I compare housing costs?" };
    const response = await guestAssistantPost(request("/api/assistant/guest", payload, ""));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      tool: "explain_housing",
      answer: { mode: "deterministic", evidenceIds: [] },
      context: { propertyId: null, comparisonId: null, groupId: null },
      propertyCards: [],
      communityObservations: [],
    });

    expect((await guestAssistantPost(request(
      "/api/assistant/guest",
      { ...payload, propertyId: "private-property-id" },
      "",
    ))).status).toBe(400);
    expect((await guestAssistantPost(request("/api/assistant/guest", payload))).status).toBe(400);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("interprets discovery intent as filters without inventing property results", async () => {
    const response = await discoverAssistantPost(request("/api/assistant/discover", {
      question: "2 bedrooms near Bristol under £200 per week",
    }, ""));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      filters: { location: "Bristol", minBedrooms: 2, maxWeeklyRentMinor: 20000 },
      missingEssential: [],
      notice: expect.stringContaining("not search results"),
    });
    expect((await discoverAssistantPost(request("/api/assistant/discover", {
      question: "Find me a home",
      unexpected: "private property",
    }, ""))).status).toBe(400);
  });

  it("verifies upload ownership and stores only validated text with extracted, bounded passages", async () => {
    const record = {
      id: "00000000-0000-4000-8000-000000000001",
      filename: "agreement.txt",
      clauses: [],
      expires_at: "2030-01-08T00:00:00.000Z",
    };
    const single = vi.fn().mockResolvedValue({ data: record, error: null });
    const select = vi.fn(() => ({ single }));
    mocks.insert.mockReturnValue({ select });

    expect((await documentPost(request("/api/tenancy-documents", {
      filename: "agreement.txt", content: "Rent is due on Monday.",
    }, ""))).status).toBe(401);
    expect((await documentPost(request("/api/tenancy-documents", {
      filename: "agreement.pdf", content: "Rent is due on Monday.",
    }))).status).toBe(400);
    expect(mocks.getUser).not.toHaveBeenCalled();

    const response = await documentPost(request("/api/tenancy-documents", {
      filename: "agreement.txt", content: "Rent is due on Monday.",
    }));
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getUser).toHaveBeenCalledWith("test-token");
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
      user_id: "user-1",
      filename: "agreement.txt",
      content: "Rent is due on Monday.",
      clauses: [expect.objectContaining({ paragraph: 1, heading: "Rent" })],
    }));
  });

  it("rejects invalid authentication and surfaces persistence failure without a success response", async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: new Error("invalid token") });
    expect((await documentPost(request("/api/tenancy-documents", {
      filename: "agreement.txt", content: "Some text.",
    }))).status).toBe(401);

    mocks.insert.mockReturnValueOnce({
      select: () => ({ single: async () => ({ data: null, error: new Error("database unavailable") }) }),
    });
    expect((await documentPost(request("/api/tenancy-documents", {
      filename: "agreement.txt", content: "Some text.",
    }))).status).toBe(503);
  });
});
