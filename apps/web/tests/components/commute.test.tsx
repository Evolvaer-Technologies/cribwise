// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { screen, render, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommutePlanner } from "@/app/compare/commute-planner";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("keeps comparison travel inputs local and uses the saved estimate only for outbound", async () => {
  const save = vi.spyOn(Storage.prototype, "setItem");
  const request = vi.spyOn(globalThis, "fetch");
  render(<CommutePlanner homes={[{ name: "Demo", commuteMode: "walk", commuteMinutes: 12 }]} />);
  await userEvent.click(screen.getByText("Compare commuting costs"));
  const modes = await screen.findAllByLabelText("Travel mode");
  expect((modes[0] as HTMLSelectElement).value).toBe("walk");
  expect((modes[1] as HTMLSelectElement).value).toBe("");
  fireEvent.change(modes[1], { target: { value: "drive" } });
  fireEvent.change(screen.getAllByLabelText("Door-to-door minutes")[1], { target: { value: "10" } });
  expect(screen.getByText(/Monthly Unknown/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Fuel (£)"), { target: { value: "2.40" } });
  expect(screen.getByText(/Monthly £52.00/)).toBeTruthy();
  await userEvent.click(screen.getByText("Add destination"));
  expect(screen.getAllByLabelText("Destination type")).toHaveLength(2);
  expect(request).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});
