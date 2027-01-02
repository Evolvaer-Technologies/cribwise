// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginPage from "@/app/login/page";
import { AccountForm } from "@/app/account/account-form";

const signInWithOAuth = vi.hoisted(() => vi.fn());
const signInWithPassword = vi.hoisted(() => vi.fn());
const resend = vi.hoisted(() => vi.fn());
const signUp = vi.hoisted(() => vi.fn());
const resetPasswordForEmail = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/app/library", () => ({ useLibrary: () => ({ signedIn: true }) }));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: { auth: { signInWithOAuth, signInWithPassword, signUp, resend, resetPasswordForEmail }, rpc },
}));

beforeEach(() => {
  rpc.mockImplementation(async (_name, args) => ({ data: args.p_role, error: null }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function showForm(login: boolean, facebook: boolean, destination = "/groups?invite=sample") {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test");
  vi.stubGlobal("fetch", async () => Response.json({ external: { google: true, apple: true, facebook } }));
  render(<AccountForm login={login} destination={destination} />);
}

test.each([true, false])("Facebook preserves invitation and login mode %s", async login => {
  signInWithOAuth.mockResolvedValue({ error: null });
  showForm(login, true);
  await userEvent.click(await screen.findByRole("button", { name: "Facebook" }));
  expect(signInWithOAuth).toHaveBeenCalledWith({
    provider: "facebook", options: { redirectTo: location.origin + "/auth/return" },
  });
  expect(JSON.parse(sessionStorage.getItem("cribwise-oauth")!)).toEqual({
    login, invite: "sample", contributorRole: "renter",
  });
});

test("Facebook stays disabled when the provider is unavailable", async () => {
  showForm(true, false);
  const button = await screen.findByRole("button", { name: /Facebook.*Unavailable/ });
  expect(button.hasAttribute("disabled")).toBe(true);
});

test("OAuth initiation failure clears pending signup details", async () => {
  signInWithOAuth.mockResolvedValue({ error: { message: "Provider unavailable" } });
  showForm(false, true);
  await userEvent.selectOptions(screen.getByLabelText("Sign up as"), "agent");
  await userEvent.click(await screen.findByRole("button", { name: "Facebook" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Provider unavailable");
  expect(sessionStorage.getItem("cribwise-oauth")).toBeNull();
  expect(sessionStorage.getItem("cribwise-contributor-role")).toBeNull();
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

  await userEvent.selectOptions(screen.getByLabelText("Sign up as"), "landlord");
  await userEvent.type(await screen.findByLabelText("Email address"), "renter@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect(signUp).toHaveBeenCalledWith({
    email: "renter@example.com",
    password: "valid-password",
    options: {
      emailRedirectTo: location.origin + "/onboarding",
      data: { cribwise_contributor_role: "landlord" },
    },
  });
  expect(rpc).toHaveBeenCalledWith("cribwise_set_contributor_role", { p_role: "landlord", p_expected_account: "account-1" });
  expect(replace).toHaveBeenCalledWith("/onboarding");
});

test("email signup shows confirmation when Supabase requires email verification", async () => {
  signUp.mockResolvedValue({ data: { session: null }, error: null });
  showForm(false, false);

  await userEvent.selectOptions(screen.getByLabelText("Sign up as"), "agent");
  await userEvent.type(await screen.findByLabelText("Email address"), "renter@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect((await screen.findByRole("status")).textContent).toContain("Check your inbox");
  expect(screen.getByText("renter@example.com")).toBeTruthy();
  expect(signUp).toHaveBeenCalledWith(expect.objectContaining({
    options: {
      emailRedirectTo: location.origin + "/onboarding",
      data: { cribwise_contributor_role: "agent" },
    },
  }));
  expect(rpc).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-contributor-role")).toBeNull();
});

test("signup reports role confirmation failure without retrying account creation", async () => {
  signUp.mockResolvedValue({ data: { session: { user: { id: "account-1" } } }, error: null });
  rpc.mockResolvedValue({ data: null, error: { message: "unavailable" } });
  showForm(false, false);

  await userEvent.selectOptions(screen.getByLabelText("Sign up as"), "landlord");
  await userEvent.type(await screen.findByLabelText("Email address"), "renter@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));

  expect((await screen.findByRole("alert")).textContent).toContain("Log in and contact support");
  expect(replace).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("cribwise-contributor-role")).toBeNull();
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

test("signup places the community role before providers and keeps upcoming options visible", async () => {
  showForm(false, false);
  const google = await screen.findByRole("button", { name: "Google" });
  const role = screen.getByRole("combobox", { name: "Sign up as" });
  expect(role.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole("button", { name: /Facebook.*Coming soon/ }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Apple" })).toBeTruthy();
});

test.each([true, false])("confirmation resend preserves invite and limits repeats, success %s", async success => {
  signUp.mockResolvedValue({ data: { session: null }, error: null });
  resend.mockResolvedValue({ error: success ? null : { message: "rate limited" } });
  showForm(false, false);
  await userEvent.type(await screen.findByLabelText("Email address"), "member@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password");
  vi.useFakeTimers();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create account" })); });
  expect(screen.getByRole("heading", { name: "Check your inbox" })).toBe(document.activeElement);
  expect(screen.getByRole("link", { name: /Already verified/ }).getAttribute("href")).toBe("/login?invite=sample");
  expect(screen.getByRole("button", { name: /Resend link in/ }).hasAttribute("disabled")).toBe(true);
  for (let i = 0; i < 60; i++) act(() => { vi.advanceTimersByTime(1000); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Resend link" })); });
  expect(resend).toHaveBeenCalledWith({ type: "signup", email: "member@example.com",
    options: { emailRedirectTo: location.origin + "/groups?invite=sample" } });
  expect(screen.getByRole(success ? "status" : "alert").textContent).toMatch(success ? /New link requested/ : /couldn’t resend/);
  expect(screen.getByRole("button", { name: /Resend link in/ }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Use another email" }));
  expect((screen.getByLabelText("Email address") as HTMLInputElement).value).toBe("");
  expect(signUp).toHaveBeenCalledTimes(1);
});

test("verified signup offers a return to setup without a group invitation", async () => {
  signUp.mockResolvedValue({ data: { session: null }, error: null });
  showForm(false, false, "/onboarding");
  await userEvent.type(screen.getByLabelText("Email address"), "member@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.type(screen.getByLabelText("Confirm password"), "valid-password");
  await userEvent.click(screen.getByRole("button", {name:"Create account"}));
  expect(screen.getByRole("link", {name:/Already verified/}).getAttribute("href")).toBe("/login?mode=onboarding");
});

test.each([
  ["onboarding", undefined, "/onboarding"],
  ["onboarding", "group+test", "/groups?invite=group%2Btest"],
  [undefined, undefined, "/groups?private=1"],
  ["https://example.invalid", undefined, "/groups?private=1"],
])("login mode %s and invitation %s lead to %s", async (mode,invite,target) => {
  signInWithPassword.mockResolvedValue({data:{session:{user:{id:"member"}}},error:null});
  render(await LoginPage({searchParams:Promise.resolve({mode,invite})}));
  await userEvent.type(screen.getByLabelText("Email address"), "member@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "valid-password");
  await userEvent.click(screen.getByRole("button",{name:"Log in"}));
  expect(replace).toHaveBeenCalledWith(target);
  expect(rpc).not.toHaveBeenCalled();
});

test("social login records a fixed setup return without creating a new role", async () => {
  signInWithOAuth.mockResolvedValue({error:null});
  showForm(true,true,"/onboarding");
  await userEvent.click(await screen.findByRole("button",{name:"Facebook"}));
  expect(JSON.parse(sessionStorage.getItem("cribwise-oauth")!)).toMatchObject({login:true,resumeSetup:true});
});
