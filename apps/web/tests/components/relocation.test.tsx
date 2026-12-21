// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Workspace } from "@/app/relocation/workspace";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: { userId: "employee" } }) }));
vi.mock("@/app/intelligence/contextual-assistant", () => ({ ContextualAssistant: () => <div>Assistant</div> }));
afterEach(() => { cleanup(); rpc.mockReset(); });

it("keeps employee tools private and shares only on explicit action", async () => {
  const shift = { name: "Early", start: "06:00", end: "14:00", days: [1, 2], zone: "Europe/London" };
  rpc.mockImplementation(async (name, args) => {
    if (name === "my_cribwise_relocations") return { data: [{
      id: "p", name: "Move", status: "open", organizationId: "o",
      shifts: [{ ...shift, id: "a", site: "North" }, { ...shift, id: "b", site: "South" }],
    }] };
    if (name === "list_cribwise_business_organizations") return { data: [
      { organizationId: "o", name: "Office", role: "participant" },
    ] };
    return { data: args.p_action === "searching" ? "searching" : null };
  });
  render(<Workspace />);
  expect(await screen.findByText(/Nothing shared/)).toBeTruthy();
  expect(screen.queryByText("Load programme dashboard")).toBeNull();
  expect(screen.getByRole("link", { name: "Budget" }).getAttribute("href")).toBe("/budget");
  fireEvent.change(screen.getByLabelText("Home address or postcode"), { target: { value: "Private address" } });
  fireEvent.click(screen.getByText("Add another shift"));
  fireEvent.change(screen.getAllByLabelText("Workplace and shift")[1], { target: { value: "b" } });
  expect(rpc).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByText("Share milestone"));
  fireEvent.click(await screen.findByText("Stop sharing"));
  expect(await screen.findByText(/Nothing shared/)).toBeTruthy();
  expect(rpc).toHaveBeenLastCalledWith("cribwise_progress", { p_programme: "p", p_action: "withdraw" });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("Private address");
});
