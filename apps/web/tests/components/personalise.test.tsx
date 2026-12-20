// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Personalise, personalAdvice } from "@/app/intelligence/personalise";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const blank = { priority: "", household: "", days: "", fare: "", limit: "" };
test("no required data, no invented fare, exact pence at the limit", () => {
  expect(personalAdvice(blank, [])).toEqual([]);
  expect(personalAdvice({ ...blank, days: "2" }, [])[0]).toContain("unknown");
  expect(personalAdvice({ ...blank, days: "8", fare: "1" }, [])[0]).toContain("0 to 7");
  expect(personalAdvice({ ...blank, limit: "120.01" }, [120.01, 120.02])[0]).toContain("1 of 2");
  expect(personalAdvice({ ...blank, limit: "0" }, [])[0]).toContain("£0.00");
});
test("all settings update locally and can be cleared", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const user = userEvent.setup();
  render(<Personalise />);
  await user.click(screen.getByText(/Personalise/));
  await user.selectOptions(screen.getByLabelText(/Household/), "shared");
  await user.selectOptions(screen.getByLabelText(/Priority/), "stable");
  await user.type(screen.getByLabelText(/Commuting/), "3");
  await user.type(screen.getByLabelText(/return trip/), "2.65");
  expect(screen.getByText(/£7.95/)).toBeTruthy();
  expect(screen.getByText(/splitting costs/)).toBeTruthy();
  expect(screen.getByText(/extra usage/)).toBeTruthy();
  await user.click(screen.getByRole("button"));
  expect(screen.queryByText(/£7.95/)).toBeNull();
  expect(send).not.toHaveBeenCalled();
});
