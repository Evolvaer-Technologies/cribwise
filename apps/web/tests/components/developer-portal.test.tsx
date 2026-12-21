// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Portal } from "@/app/developers/portal";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: { userId: "test" } }) }));
afterEach(() => { cleanup(); rpc.mockReset(); });

function mount(role: string) {
  rpc.mockResolvedValueOnce({ data: [{ organizationId: "org", name: "Pilot", role }] });
  render(<Portal />);
}

it("shows a credential only at issuance and uses the selected scopes", async () => {
  mount("owner");
  await screen.findByText("Pilot");
  rpc.mockResolvedValueOnce({ data: { secret: "temporary-secret" } });
  fireEvent.click(screen.getByLabelText("properties:read"));
  fireEvent.change(screen.getByLabelText(/Expires at/), { target: { value: "2030-01-01T11:00" } });
  fireEvent.click(screen.getByText("Issue live key"));
  expect(await screen.findByText("temporary-secret")).toBeTruthy();
  expect(rpc).toHaveBeenLastCalledWith("issue_cribwise_api_key",
    expect.objectContaining({ p_org: "org", p_scopes: ["properties:read"] }));
  fireEvent.click(screen.getByText("Hide key"));
  expect(screen.queryByText("temporary-secret")).toBeNull();
  rpc.mockResolvedValueOnce({ data: [{ id: "key-1", scopes: ["properties:read"], expiresAt: "2030-01-01" }] });
  fireEvent.click(screen.getByText("Refresh live keys"));
  rpc.mockResolvedValueOnce({ data: true });
  fireEvent.click(await screen.findByText("Revoke"));
  expect(await screen.findByText("Live key inactive.")).toBeTruthy();
  expect(rpc).toHaveBeenLastCalledWith("revoke_cribwise_api_key", { p_org: "org", p_key: "key-1" });
});

it("restricts billing administrators to usage and pilot feedback", async () => {
  mount("billing_admin");
  await screen.findByText("Pilot");
  expect(screen.queryByText("Issue live key")).toBeNull();
  expect(screen.queryByText("Revoke sandbox key")).toBeNull();
  rpc.mockResolvedValueOnce({ data: { used: 3, allowance: 2, requests: 2, overageUnits: 1, overageMinor: 7 } });
  fireEvent.click(screen.getByText("Check usage"));
  expect(await screen.findByText(/£0.07 overage/)).toBeTruthy();
});

it("withholds all organisation controls from regular members", async () => {
  mount("member");
  await screen.findByText(/access required/);
  expect(screen.queryByRole("button")).toBeNull();
});
