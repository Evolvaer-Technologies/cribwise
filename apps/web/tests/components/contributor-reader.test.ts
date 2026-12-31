import { beforeEach, expect, test, vi } from "vitest";
import { readContributor } from "@/app/account/contributor-reader";

const { getSession, rpc } = vi.hoisted(() => ({ getSession: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase-browser", () => ({ supabase: { auth: { getSession }, rpc } }));
const session = (id: string) => ({ data: { session: { user: { id } } } });
const profile = { role: "agent", verificationStatus: "verified", roleRequest: null, claims: [] };
const read = () => readContributor("first", new AbortController().signal);
function respond(status: number, data: unknown = profile) {
  rpc.mockReturnValue({ abortSignal: async () => ({ status, data, error: status !== 200 }) });
}
beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue(session("first"));
});

test.each([[401, "expired"], [403, "denied"], [503, "unavailable"]] as const)(
  "HTTP %i with stale data exposes no claims", async (status, role) => {
    respond(status);
    expect(await read()).toEqual({ role, dashboard: null });
  },
);

test("a different session cannot start a claim read", async () => {
  getSession.mockResolvedValue(session("second"));
  expect(await read()).toEqual({ role: "expired", dashboard: null });
  expect(rpc).not.toHaveBeenCalled();
});

test("switching during a lookup discards the first account's response", async () => {
  getSession.mockResolvedValueOnce(session("first")).mockResolvedValueOnce(session("second"));
  respond(200);
  expect(await read()).toEqual({ role: "expired", dashboard: null });
});

test.each(["unverified", "verified", "pending", "rejected", "revoked"])(
  "account %s does not turn malformed history into an empty portfolio", async verificationStatus => {
    respond(200, { ...profile, verificationStatus, claims: [{}] });
    expect(await read()).toEqual({ role: "agent", dashboard: { verification: verificationStatus, claims: null, records: [] } });
  },
);

test("renter receives no professional data even if claims were returned", async () => {
  respond(200, { ...profile, role: "renter" });
  expect(await read()).toEqual({ role: "renter", dashboard: null });
});
