// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Discovery } from "@/app/houses/discovery";

vi.mock("@/app/intelligence/explanation-panel", () => ({
  ExplanationPanel: () => null,
}));
vi.mock("@/app/intelligence/contextual-assistant", () => ({
  ContextualAssistant: () => null,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("applies only the validated discovery filters to the existing search", async () => {
  const onSearch = vi.fn();
  const fetch = vi.fn().mockResolvedValue(Response.json({
    filters: {
      location: "Bristol",
      minBedrooms: 2,
      maxWeeklyRentMinor: 20000,
    },
    missingEssential: [],
    clarification: null,
    notice: "These are interpreted filters, not search results. The listing catalogue is checked separately.",
  }));
  vi.stubGlobal("fetch", fetch);
  const user = userEvent.setup();
  render(<Discovery catalog={[]} records={[]} term="" onArea={vi.fn()} onSearch={onSearch} showRecords={false} />);
  await user.click(screen.getByText("Describe what you need"));
  await user.type(
    screen.getByLabelText("Describe the home you’re looking for"),
    "2 bedrooms near Bristol under £200 per week",
  );
  await user.click(screen.getByRole("button", { name: "Interpret search" }));

  expect(onSearch).toHaveBeenCalledWith({
    location: "Bristol",
    minBedrooms: 2,
    maxWeeklyRentMinor: 20000,
  });
  expect(fetch.mock.calls[0][0]).toBe("/api/assistant/discover");
});
