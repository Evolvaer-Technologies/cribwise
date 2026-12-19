// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ComparisonInsight, type Focus } from "@/app/compare/comparison-insight";
import { oak, mill } from "../fixtures";

vi.mock("@/app/library", () => ({ useLibrary: () => ({ signedIn: true }) }));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: "fixture" } } }),
    },
  },
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Assistant() {
  const [focus, setFocus] = useState<Focus>("contract");
  return (
    <ComparisonInsight
      houses={[oak, mill].map(home => ({ ...home, origin: "published_listing" as const }))}
      weekly={focus === "weekly"}
      focus={focus}
      onSelect={setFocus}
      enabled
    />
  );
}
test.each([502, 503])("local rankings survive AI failure %s", async (status) => {
  const user = userEvent.setup();
  const send = vi
    .fn()
    .mockResolvedValue(
      Response.json({ code: status === 503 ? "budget_exhausted" : "unavailable" }, { status }),
    );
  vi.stubGlobal("fetch", send);
  render(<Assistant />);
  await user.click(screen.getByText("Ask a follow-up question"));
  await user.type(screen.getByLabelText(/What would you like/), "which one?");
  await user.click(screen.getByRole("button", { name: "Ask Kribwise AI" }));
  expect(await screen.findByText(/still use the controls/)).toBeTruthy();
  expect(screen.getByText("The Mill costs the least")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Weekly" }));
  expect(screen.getByText("Oak House costs the least")).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(1);
});

test("routine questions use local explanations without an AI request", async () => {
  const user = userEvent.setup();
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  render(<Assistant />);
  await user.click(screen.getByText("Ask a follow-up question"));
  await user.type(screen.getByLabelText(/What would you like/), "Which homes include bills?");
  await user.click(screen.getByRole("button", { name: "Ask Kribwise AI" }));
  expect(screen.getByText("Bills included at Oak House")).toBeTruthy();
  await user.click(screen.getByText("Detailed explanation"));
  expect(screen.getByText(/The rent includes bills/).textContent).toContain("published listing (bills)");
  expect(send).not.toHaveBeenCalled();
});
