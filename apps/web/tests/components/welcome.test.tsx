// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Welcome } from "@/app/onboarding/welcome";

afterEach(cleanup);

test.each([true, false])("welcome respects Living availability %s", living => {
  render(<Welcome living={living} />);
  const link = screen.getByRole("link", { name: /^Living/ });
  expect(link.getAttribute("href")).toBe(living ? "/my-home" : "/profile");
  expect(link.textContent?.includes("unavailable")).toBe(!living);
});
