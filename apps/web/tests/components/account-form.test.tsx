// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccountForm } from "@/app/account/account-form";

const signInWithOAuth = vi.hoisted(() => vi.fn());
const signInWithPassword = vi.hoisted(() => vi.fn());
const signUp = vi.hoisted(() => vi.fn());
const resetPasswordForEmail = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/app/library", () => ({ useLibrary: vi.fn() }));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: { auth: { signInWithOAuth, signInWithPassword, signUp, resetPasswordForEmail } },
}));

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

test("email login authenticates and redirects to the destination", async () => {
  signInWithPassword.mockResolvedValue({
    data: { session: { user: { id: "account-1" } } },
    error: null,
  });
  showForm(true, false);

  await userEvent.type(await screen.findByLabelText("Email address"), " renter@example.com ");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect(screen.queryByLabelText("Confirm password")).toBeNull();
  expect(signInWithPassword).toHaveBeenCalledWith({
    email: "renter@example.com",
    password: "valid-password",
  });
  expect(replace).toHaveBeenCalledWith("/groups?invite=sample");
});

test("signup blocks missing and mismatched confirmations", async () => {
  showForm(false, false);
  await userEvent.type(await screen.findByLabelText("Email address"), "renter@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  const submit = screen.getByRole("button", { name: "Create account" });
  await userEvent.click(submit);
  expect(signUp).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password ");
  await userEvent.click(submit);
  expect(screen.getByRole("alert").textContent).toBe("Passwords do not match.");
  expect(signUp).not.toHaveBeenCalled();
});

test("email signup redirects immediately when Supabase creates a session", async () => {
  signUp.mockResolvedValue({
    data: { session: { user: { id: "account-1" } } },
    error: null,
  });
  showForm(false, false);

  await userEvent.type(await screen.findByLabelText("Email address"), "renter@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(signUp).toHaveBeenCalledWith({
    email: "renter@example.com",
    password: "valid-password",
    options: { emailRedirectTo: location.origin + "/groups?invite=sample" },
  });
  expect(replace).toHaveBeenCalledWith("/groups?invite=sample");
});

test("email signup shows confirmation when Supabase requires email verification", async () => {
  signUp.mockResolvedValue({ data: { session: null }, error: null });
  showForm(false, false);

  await userEvent.type(await screen.findByLabelText("Email address"), "renter@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect((await screen.findByRole("status")).textContent).toContain("Check your inbox");
  expect(screen.getByText("renter@example.com")).toBeTruthy();
});

test("password recovery sends a reset link for the submitted email", async () => {
  resetPasswordForEmail.mockResolvedValue({ error: null });
  showForm(true, false);

  await userEvent.click(await screen.findByRole("button", { name: "Forgot password?" }));
  await userEvent.type(screen.getByLabelText("Email address"), "renter@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));

  expect(resetPasswordForEmail).toHaveBeenCalledWith("renter@example.com", {
    redirectTo: location.origin + "/auth/return?mode=recovery",
  });
  expect(await screen.findByText(/If an account exists/)).toBeTruthy();
});
