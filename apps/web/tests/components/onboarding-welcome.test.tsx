// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Welcome } from "@/app/onboarding/welcome";

const flags = vi.hoisted(() => ({ pulseDiscoveryEnabled: false }));
vi.mock("@/app/pulse-flags", () => flags);
vi.mock("@/app/intentions/entry", () => ({ IntentLink: () => null }));
afterEach(cleanup);

test.each([true, false])("renter shortcuts respect Pulse enabled=%s independently of Living", enabled => {
  flags.pulseDiscoveryEnabled = enabled;
  const { rerender } = render(<Welcome living={false} goal="living" />);
  expect(!!screen.queryByRole("link", {name:"Pulse"})).toBe(enabled);
  expect(screen.getByRole("link", {name:/^Budget/}).getAttribute("href")).toBe("/budget");
  expect(screen.queryByRole("link", {name:/^Living/})).toBeNull();
  rerender(<Welcome living />);
  expect(screen.getByRole("link", {name:/^Living/}).getAttribute("href")).toBe("/onboarding?goal=living");
  rerender(<Welcome living goal="living" />);
  expect(screen.getByRole("link", {name:/^My Home/}).getAttribute("href")).toBe("/my-home");
  expect(screen.getByRole("link", {name:/^Budget/}).getAttribute("href")).toBe("/budget");
});
