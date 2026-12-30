// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { within, screen, render, cleanup, fireEvent } from "@testing-library/react";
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
  const modes = await screen.findAllByRole("group", { name: "Travel mode" });
  expect(within(modes[0]).getByRole("button", { name: "Walking" }).getAttribute("aria-pressed")).toBe("true");
  expect(within(modes[1]).queryByRole("button", { pressed: true })).toBeNull();
  const drive = within(modes[1]).getByRole("button", { name: "Driving" });
  await userEvent.click(drive);
  fireEvent.change(screen.getAllByLabelText("Door-to-door minutes")[1], { target: { value: "10" } });
  expect(screen.getByText(/Monthly Unknown/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Fuel (£)"), { target: { value: "2.40" } });
  await userEvent.click(drive);
  expect(screen.getByText(/Monthly £52.00/)).toBeTruthy();
  await userEvent.click(screen.getByText("Add destination"));
  expect(screen.getAllByLabelText("Destination type")).toHaveLength(2);
  expect(request).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});
