// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Welcome } from "@/app/onboarding/welcome";

afterEach(cleanup);

test.each([true, false])("welcome respects Living availability %s", living => {
  render(<Welcome living={living} />);
  const link = screen.getByRole("link", { name: /^Living/ });
  expect(link.getAttribute("href")).toBe(living ? "/onboarding?goal=living" : "/profile");
  expect(link.textContent?.includes("unavailable")).toBe(!living);
});

test.each([
  ["living", ["/my-home", "/budget", "/notifications"]],
  ["community", ["/community/discover", "/community#discussions", "/community#ask"]],
  ["compare", ["/create", "/my-comparisons", "/compare"]],
  ["groups", ["/groups?private=1", "/groups"]],
] as const)("offers only relevant %s actions", (goal, paths) => {
  render(<Welcome goal={goal} living />);
  const nav = screen.getByRole("navigation", { name: "Choose where to start" });
  expect(Array.from(nav.querySelectorAll("a"), a => a.getAttribute("href"))).toEqual(paths);
  expect(screen.queryByRole("textbox")).toBeNull();
});

test.each(["living", "https://example.invalid", "constructor"])("unavailable goal %s returns to welcome", goal => {
  render(<Welcome living={false} goal={goal} />);
  expect(screen.getByRole("heading").textContent).toContain("What brings you");
  expect(screen.getByRole("link", { name: /^Living/ }).getAttribute("href")).toBe("/profile");
});
