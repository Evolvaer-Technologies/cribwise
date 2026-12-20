// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExplanationFeedback } from "@/app/intelligence/feedback";

const { session, insert, from } = vi.hoisted(() => ({
  session: vi.fn(),
  insert: vi.fn(),
  from: vi.fn(),
}));
vi.mock("@/lib/supabase-browser", () => ({ supabase: { auth: { getSession: session }, from } }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
async function start() {
  const user = userEvent.setup();
  const regenerate = vi.fn();
  render(<ExplanationFeedback area="homes" topic="guide" mode="guide" regenerate={regenerate} />);
  await user.click(screen.getByText(/Rate or report/));
  await user.selectOptions(screen.getByRole("combobox"), "outdated");
  await user.type(screen.getByRole("textbox"), "Review date");
  await user.click(screen.getByText("Submit feedback"));
  return { user, regenerate };
}
test("guest comments are temporary", async () => {
  session.mockResolvedValue({ data: { session: null } });
  await start();
  expect(await screen.findByText(/Guest feedback/)).toBeTruthy();
  expect(from).not.toHaveBeenCalled();
});
test("reports stay pending until reviewed and corrections are separate from regeneration", async () => {
  session.mockResolvedValue({ data: { session: {} } });
  const report = {
    id: "1",
    reason: "outdated",
    status: "pending",
    note: "Review date",
    correction: null,
  };
  const query = {
    insert,
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    single: () => ({ data: report }),
    limit: () => ({ data: [{ ...report, status: "corrected", correction: "Check the new date." }] }),
  };
  insert.mockReturnValue(query);
  from.mockReturnValue(query);
  const { user, regenerate } = await start();
  expect(await screen.findByText(/Outdated · pending/)).toBeTruthy();
  expect(insert).toHaveBeenCalledWith({
    area: "homes",
    mode: "guide",
    topic: "guide",
    target_id: null,
    reason: "outdated",
    note: "Review date",
    version: 1,
  });
  expect(regenerate).not.toHaveBeenCalled();
  await user.click(screen.getByText("Check my reports"));
  expect(await screen.findByText(/Reviewer correction/)).toBeTruthy();
  await user.click(screen.getByText("Regenerate from current details"));
  expect(regenerate).toHaveBeenCalledOnce();
});
