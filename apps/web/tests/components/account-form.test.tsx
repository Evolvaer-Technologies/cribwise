// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccountForm } from "@/app/account/account-form";

const signInWithOAuth = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/app/library", () => ({ useLibrary: vi.fn() }));
vi.mock("@/lib/supabase-browser", () => ({ supabase: { auth: { signInWithOAuth } } }));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function showForm(login: boolean, facebook: boolean) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test");
  vi.stubGlobal("fetch", async () => Response.json({ external: { google: true, apple: true, facebook } }));
  render(<AccountForm login={login} destination="/groups?invite=sample" />);
}

test.each([true, false])("Facebook preserves invitation and login mode %s", async login => {
  signInWithOAuth.mockResolvedValue({ error: null });
  showForm(login, true);
  await userEvent.click(await screen.findByRole("button", { name: "Facebook" }));
  expect(signInWithOAuth).toHaveBeenCalledWith({
    provider: "facebook", options: { redirectTo: location.origin + "/auth/return" },
  });
  expect(JSON.parse(sessionStorage.getItem("cribwise-oauth")!)).toEqual({ login, invite: "sample" });
});

test("Facebook stays disabled when the provider is unavailable", async () => {
  showForm(true, false);
  const button = await screen.findByRole("button", { name: /Facebook.*Unavailable/ });
  expect(button.hasAttribute("disabled")).toBe(true);
});
