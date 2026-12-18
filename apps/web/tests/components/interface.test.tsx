// @vitest-environment jsdom
import { afterEach, test, expect } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { InterfaceState } from "@/app/intelligence/state";
import { IntelligenceMetric, IntelligenceCard } from "@/app/intelligence/insights";
import { EvidenceIndicator } from "@/app/intelligence/evidence";

afterEach(cleanup);

test("only stale and partial states keep previously supplied details", () => {
  const { rerender } = render(<InterfaceState state="loading" />);
  expect(screen.getByRole("status").textContent).toContain("Loading");
  for (const state of ["stale", "partial", "error", "empty", "unavailable", "loading"] as const) {
    rerender(<InterfaceState state={state}>Prior value</InterfaceState>);
    expect(!!screen.queryByText("Prior value")).toBe(["stale", "partial"].includes(state));
    expect(screen.getByRole(state === "error" ? "alert" : "status")).toBeTruthy();
  }
});

test("unknown metrics and absent sources have no implied certainty", () => {
  render(<IntelligenceCard title="Demo" level={4} tone="caution">
    <IntelligenceMetric label="Deposit" value={NaN} />
    <EvidenceIndicator verification="Verified" confidence="High" freshness="Current" />
  </IntelligenceCard>);
  expect(screen.getByRole("heading", { level: 4 }).textContent).toBe("Demo");
  expect(screen.getByText("Caution")).toBeTruthy();
  expect(screen.getByText("Unknown")).toBeTruthy();
  expect(screen.getByText("Verification · Unknown")).toBeTruthy();
  expect(screen.queryByText(/High|Current|Verified/)).toBeNull();
});

test("verification, confidence and age vary independently and unsafe links stay text", () => {
  render(<EvidenceIndicator source={{ type: "Official", name: "Demo", url: "javascript:void(0)" }}
    verification="Unverified" confidence="High" freshness="Stale" />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText("Verification · Unverified")).toBeTruthy();
  expect(screen.getByText("Confidence · High")).toBeTruthy();
  expect(screen.getByText("Freshness · Stale")).toBeTruthy();
});
