// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { claimSummary } from "@/app/account/claim-summary";
import { ClaimPanel } from "@/app/account/claim-panel";

afterEach(cleanup);
const item = { listingId: "abcdef01-0000-4000-8000-000000000001", status: "pending", reviewedAt: null };

test("empty claims offer public listings without implying ownership", () => {
  render(<ClaimPanel verification="unverified" claims={claimSummary({ claims: [] })} />);
  expect(screen.getByRole("link").getAttribute("href")).toBe("/profile#verification-title");
  expect(screen.getByText(/No claims yet/)).toBeTruthy();
});

test("partial or invalid claims never produce counts", () => {
  for (const claims of [undefined, {}, [item, null], [item, item], [{ ...item, status: "published" }],
    [{ ...item, listingId: "invalid" }], [{ ...item, reviewedAt: "invalid" }]]) {
    expect(claimSummary({ claims })).toBeNull();
  }
  render(<ClaimPanel verification="verified" claims={null} />);
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
});

test.each(["pending", "verified", "rejected", "revoked"] as const)("separates %s claims from account status", status => {
  const summary = claimSummary({ claims: [{ ...item, status, evidence: "private" }] });
  expect(summary?.[status]).toBe(1);
  const { container } = render(<ClaimPanel verification="verified" claims={summary} />);
  expect(container.querySelector(".claim-account strong")?.textContent).toBe("Verified");
  expect(container.textContent).not.toContain(item.listingId);
  expect(container.textContent).not.toContain("private");
  expect(screen.getByRole("link").getAttribute("href")).toBe("/profile#verification-title");
  expect(screen.getByRole("link").textContent).toContain(status === "pending" ? "Review request" :
    status === "verified" ? "Account details" : "Check verification");
});
