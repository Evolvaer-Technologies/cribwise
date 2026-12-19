import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { POST } from "@/app/api/true-cost/route";
import { POST as scenarios } from "@/app/api/true-cost/scenarios/route";
const user = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getUser: user } }) }));
const input = {
  currency: "GBP",
  inventoryComplete: true,
  rent: {
    period: "month",
    amount: { status: "known", value: { currency: "GBP", minorUnits: 80000 } },
    source: "estimated",
    basis: "property",
    bills: { status: "included" },
  },
  expenses: [],
  evidence: [{ recordId: "00000000-0000-4000-8000-000000000001", revision: 1 }],
};
const body = { version: "true-cost-v1", input };
function post(data: unknown = body, token = "Bearer test") {
  return new Request("http://localhost", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: token },
    body: JSON.stringify(data),
  });
}
beforeEach(() => {
  vi.stubEnv("TRUE_COST_API_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test");
  user.mockResolvedValue({ data: { user: { id: "private-account" } } });
});
afterEach(() => {
  vi.unstubAllEnvs();
});
it.each([POST, scenarios])("requires flag and verified account", async (route) => {
  expect((await route(post(body, ""))).status).toBe(401);
  user.mockResolvedValueOnce({ data: { user: null } });
  expect((await route(post())).status).toBe(401);
  vi.stubEnv("TRUE_COST_API_ENABLED", "false");
  expect((await route(post())).status).toBe(404);
});
it("returns only aggregates and submitted references", async () => {
  const response = await POST(post());
  expect(response.headers.get("cache-control")).toContain("no-store");
  const data = await response.json();
  expect(data).toMatchObject({ monthlyCost: { minorUnits: 80000 }, evidence: input.evidence });
  expect(JSON.stringify(data)).not.toContain("private-account");
  const result = await scenarios(
    post({
      ...body,
      drivers: [
        {
          kind: "range",
          id: "rent",
          assumption: "private note",
          range: {
            low: { currency: "GBP", minorUnits: 70000 },
            high: { currency: "GBP", minorUnits: 90000 },
          },
        },
      ],
    }),
  );
  const text = await result.text();
  expect(text).not.toContain("private note");
  expect(JSON.parse(text).high.estimatedTotal.monthly.minorUnits).toBe(90000);
});
it("rejects private profile fields, unsupported versions and oversized requests", async () => {
  expect((await POST(post({ ...body, input: { ...input, takeHome: 123 } }))).status).toBe(400);
  expect((await scenarios(post({ ...body, version: "future" }))).status).toBe(400);
  expect((await POST(post("a".repeat(65536)))).status).toBe(413);
});
