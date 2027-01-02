// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import AuthReturn from "@/app/auth/return/page";

const { auth, rpc, router } = vi.hoisted(() => ({
  auth: { getSession: vi.fn(), updateUser: vi.fn() },
  rpc: vi.fn(),
  router: { replace: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/supabase-browser", () => ({ supabase: { auth, rpc } }));

beforeEach(() => {
  history.replaceState(null, "", "/auth/return");
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: "account-1" } } }, error: null });
  rpc.mockImplementation(async (_name, args) => ({ data: args.p_role, error: null }));
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  vi.resetAllMocks();
});

test.each([
  { role: "renter", invite: "household+invite", destination: "/groups?invite=household%2Binvite" },
  { role: "agent", invite: "household+invite", destination: "/onboarding" },
  { role: "landlord", invite: null, destination: "/onboarding" },
])("saves $role before redirecting an OAuth signup", async ({ role, invite, destination }) => {
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login: false, invite, contributorRole: role }));
  let resolveRole!: (value: { data: string; error: null }) => void;
  rpc.mockReturnValue(new Promise(resolve => { resolveRole = resolve; }));
  render(<AuthReturn />);
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("cribwise_set_contributor_role", {
    p_role: role, p_expected_account: "account-1",
  }));
  expect(router.replace).not.toHaveBeenCalled();
  resolveRole({ data: role, error: null });
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(destination));
  expect(sessionStorage.getItem("cribwise-oauth")).toBeNull();
});

test("OAuth login preserves invitations without changing roles", async () => {
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login: true, invite: "test", contributorRole: "renter" }));
  sessionStorage.setItem("cribwise-contributor-role", "landlord");
  render(<AuthReturn />);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/groups?invite=test"));
  expect(rpc).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-contributor-role")).toBeNull();
});

test.each([
  { data: null, error: { message: "Role changes require staff review" } },
  { data: "renter", error: null },
])("role confirmation failure stops the invitation redirect", async result => {
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login: false, invite: "test", contributorRole: "agent" }));
  rpc.mockResolvedValue(result);
  render(<AuthReturn />);
  expect(await screen.findByText(/community role could not be confirmed/i)).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-oauth")).toBeNull();
});

test("missing signup state does not silently select a role", async () => {
  sessionStorage.setItem("cribwise-contributor-role", "agent");
  render(<AuthReturn />);
  expect(await screen.findByText(/community role could not be confirmed/i)).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-contributor-role")).toBeNull();
});

test("a network failure while saving the role reports the role-specific error", async () => {
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login: false, invite: null, contributorRole: "agent" }));
  rpc.mockRejectedValue(new Error("network unavailable"));
  render(<AuthReturn />);
  expect(await screen.findByText(/community role could not be confirmed/i)).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-oauth")).toBeNull();
});

test("an invalid selected role cannot be written", async () => {
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login: false, invite: null, contributorRole: "admin" }));
  render(<AuthReturn />);
  expect(await screen.findByText(/community role could not be confirmed/i)).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

test("password recovery never applies a stale OAuth signup role", async () => {
  history.replaceState(null, "", "/auth/return?mode=recovery");
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login: false, invite: null, contributorRole: "agent" }));
  render(<AuthReturn />);
  expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-oauth")).toBeNull();
});

test.each([true, false])("cancelled OAuth keeps the invitation on a local retry, login %s", async login => {
  history.replaceState(null, "", "/auth/return?error=access_denied&next=https://example.invalid");
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login, invite: "sample+token" }));
  render(<AuthReturn />);
  expect(await screen.findByRole("heading", { name: "Sign-in cancelled" })).toBeTruthy();
  expect(screen.getByRole("link").getAttribute("href")).toBe((login ? "/login" : "/signup") + "?invite=sample%2Btoken");
  expect(auth.getSession).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-oauth")).toBeNull();
});

test.each([
  [true, "/onboarding"],
  [false, "/groups?private=1"],
  ["https://example.invalid", "/groups?private=1"],
] as const)("OAuth login resumes setup only for a boolean flag %s", async (resumeSetup,target) => {
  sessionStorage.setItem("cribwise-oauth", JSON.stringify({login:true,resumeSetup}));
  render(<AuthReturn />);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(target));
  expect(rpc).not.toHaveBeenCalled();
});
