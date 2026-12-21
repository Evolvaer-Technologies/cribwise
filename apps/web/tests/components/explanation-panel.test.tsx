// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExplanationPanel } from "@/app/intelligence/explanation-panel";

vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: "test" } }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openDrawer() {
  const user = userEvent.setup();
  await user.click(screen.getByText(/^More about/));
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  await user.click(screen.getByRole("button", { name: /^Explain / }));
  return user;
}

test.each(["homes", "compare", "budget", "groups", "community"] as const)(
  "inline help and evidence for %s",
  async (area) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<ExplanationPanel area={area} basis="Local source" />);
    await openDrawer();
    expect(screen.getByRole("dialog").textContent).toContain("Local source");
    expect(fetch).not.toHaveBeenCalled();
  },
);

test("loads current evidence on request, clears stale answers on topic changes", async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      title: "Energy",
      summary: "Check insulation.",
      supportingFacts: [{ text: "Insulation report", evidenceIds: ["r@2"] }],
      personalImplications: ["Check bills."],
      uncertainties: ["Unverified."],
      recommendedQuestions: ["When?"],
      evidenceIds: ["r@2"],
      knowledgeReferences: [],
      mode: "deterministic",
    }),
  );
  vi.stubGlobal("fetch", fetch);
  render(<ExplanationPanel area="homes" basis="Local" propertyId="home" />);
  const user = await openDrawer();
  await user.click(screen.getByRole("button", { name: "Check evidence" }));
  expect(await screen.findByText("Evidence · r@2")).toBeTruthy();
  expect(JSON.parse(fetch.mock.calls[0][1].body).allowAI).toBe(false);
  await user.selectOptions(screen.getByLabelText(/Check records/), "epc");
  expect(screen.queryByText("Evidence · r@2")).toBeNull();
});
