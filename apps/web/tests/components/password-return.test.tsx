// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AuthReturn from "@/app/auth/return/page";

const { auth, router } = vi.hoisted(() => ({
  auth: { getSession: vi.fn(), updateUser: vi.fn() },
  router: { replace: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/supabase-browser", () => ({ supabase: { auth } }));

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.clearAllMocks();
});

test("a recovery session uses the account panel and submits the new password", async () => {
  history.replaceState(null, "", "/auth/return?mode=recovery");
  auth.getSession.mockResolvedValue({ data: { session: {} }, error: null });
  auth.updateUser.mockResolvedValue({ error: { message: "Choose another password" } });
  render(<AuthReturn />);
  const panel = await screen.findByRole("region", { name: "Choose a new password" });
  expect(panel.classList.contains("signup-panel")).toBe(true);
  const submit = screen.getByRole("button", { name: "Update password" });
  expect(submit.hasAttribute("disabled")).toBe(true);
  const field = screen.getByLabelText("New password");
  expect(field.getAttribute("type")).toBe("password");
  await userEvent.type(field, "new-password");
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(field.getAttribute("type")).toBe("text");
  await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(field.getAttribute("type")).toBe("password");
  await userEvent.click(submit);
  expect(auth.updateUser).not.toHaveBeenCalled();
  const confirm = screen.getByLabelText("Confirm password");
  await userEvent.type(confirm, "new-passworD");
  await userEvent.click(submit);
  expect(screen.getByRole("alert").textContent).toBe("Passwords do not match.");
  expect(auth.updateUser).not.toHaveBeenCalled();
  await userEvent.clear(confirm);
  await userEvent.type(confirm, "new-password");
  expect(screen.queryByRole("alert")).toBeNull();
  await userEvent.click(submit);
  expect(auth.updateUser).toHaveBeenCalledWith({ password: "new-password" });
  expect(await screen.findByText("Choose another password")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
});
