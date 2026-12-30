// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { livingPence, livingObservation, privateTenancy } from "@evolvaer/contracts";
import { MyHome } from "@/app/my-home/workspace";
import { TenancyForm } from "@/app/my-home/residence";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: { userId: "test" } }) }));
vi.mock("@/app/intelligence/tenancy-document-assistant", () => ({
  TenancyDocumentAssistant: () => <p>Vault contents</p>,
}));
const id = "10000000-0000-4000-8000-000000000001";
const memberId = "10000000-0000-4000-8000-000000000002";
const home = { name: "Elm", id, currency: "GBP" as const, memberId, role: "owner" as const,
  tenancy: { start: "2027-01-01", end: null, renewal: null }, members: [{ id: memberId, name: "Sam" }] };
afterEach(() => { cleanup(); rpc.mockReset(); });

it("converts a chosen listing using a private RPC only", async () => {
  const saved = vi.fn();
  rpc.mockResolvedValue({ data: id });
  render(<TenancyForm listing={{ id, name: "Elm" }} saved={saved} />);
  fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2027-01-01" } });
  fireEvent.click(screen.getByText("Create private home"));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(id));
  expect(rpc).toHaveBeenCalledOnce();
  expect(rpc).toHaveBeenCalledWith("create_cribwise_residence", {
    p_listing: id, p_name: "Elm", p_start: "2027-01-01", p_end: null, p_renewal: null,
  });
});

it("sends exact pence for a monthly household item", async () => {
  rpc.mockImplementation(async name => ({ data: name === "list_cribwise_residences" ? [home] : [] }));
  render(<MyHome />);
  await screen.findByText("Vault contents");
  fireEvent.click(screen.getByText("Add expense"));
  for (const [label,value] of [["Item","Rent"],["Amount per occurrence (£)","10.07"],["Repeat","monthly"],
    ["First due date","2027-01-31"],["Repeat through (required for repeats, up to five years)","2027-03-31"]])
    fireEvent.change(screen.getByLabelText(label), { target:{value} });
  fireEvent.click(screen.getByText("Add to household records"));
  await screen.findByText("Home records updated.");
  expect(rpc).toHaveBeenCalledWith("add_cribwise_home_expense", expect.objectContaining({
    p_amount: 1007, p_frequency:"monthly", p_allocations: [{ memberId,amountMinor:1007 }],
  }));
});

it("keeps proposed amounts outside member totals and withholds owner controls", async () => {
  const expense = { id,series:id,category:"household",label:"Supplies",amountMinor:1200,due:"2027-01-01",
    until:"2027-01-01",frequency:"once",observation:null,
    shares:[{ id,memberId,name:"Sam",amountMinor:600,accepted:false,contributions:[] }] };
  rpc.mockImplementation(async name => ({ data: name === "list_cribwise_residences" ?
    [{ ...home, role: "member", tenancy: null }] : [expense] }));
  render(<MyHome />);
  await screen.findByText("Agree to share");
  expect(screen.getAllByText("£0.00")).toHaveLength(3);
  expect(screen.queryByRole("link", { name: /Supplies/ })).toBeNull();
  expect(screen.queryByRole("img", { name: /recorded of/ })).toBeNull();
  expect(screen.queryByText("Add expense")).toBeNull();
  expect(screen.queryByRole("button", { name: /Documents|Tenancy/ })).toBeNull();
  expect(screen.queryByText("Vault contents")).toBeNull();
  expect(screen.queryByText("Record contribution")).toBeNull();
  fireEvent.click(screen.getByText("Agree to share"));
  await screen.findByText("Home records updated.");
  expect(rpc).toHaveBeenCalledWith("confirm_cribwise_home_share", {p_allocation:id});
});

it("rejects fractional pennies and incompatible periods and units", () => {
  expect(livingPence("0.29")).toBe(29);
  for (const input of ["-1","0","1.001","NaN","1e3"]) expect(() => livingPence(input)).toThrow();
  expect(privateTenancy.safeParse({ start:"2028-02-01",end:"2028-01-01",renewal:null }).success).toBe(false);
  const water = { utility:"water",start:"2028-01-01",end:"2028-01-31",quantity:"0.125",unit:"m3",
    source:"meter",recordedAt:"2028-02-01T12:00:00+00:00" };
  expect(livingObservation.safeParse(water).success).toBe(true);
  expect(livingObservation.safeParse({ ...water,unit:"kWh" }).success).toBe(false);
});

it("shows only outstanding personal shares and owner dates for the selected month", async () => {
  const expense = { id, series:id, category:"utility", label:"Water", amountMinor:2000,
    due:"2027-02-12", until:"2027-02-12", frequency:"once", observation:null,
    shares:[{ id, memberId, name:"Sam", amountMinor:2000, accepted:true,
      contributions:[{ id, amountMinor:500, recordedAt:"2027-02-01T12:00:00Z" }] }] };
  rpc.mockImplementation(async (name, args) => {
    if (name === "list_cribwise_residences") return { data: [
      { ...home, tenancy: { ...home.tenancy, renewal:"2027-02-10" } },
    ] };
    return { data: name === "list_cribwise_home_expenses" && args.p_month === "2027-02-01" ? [expense] : [] };
  });
  render(<MyHome />);
  const month = await screen.findByLabelText("Expense month");
  fireEvent.change(month, { target: { value: "2027-02" } });
  const chart = await screen.findByRole("img", { name: "£5.00 recorded of £20.00" });
  expect(chart.textContent).toBe("25%");
  expect(screen.getByRole("link", { name: /Water/ }).getAttribute("href")).toBe("#expense-" + id);
  expect(screen.getByText("Renewal")).toBeTruthy();
  fireEvent.change(month, { target: { value: "2027-03" } });
  await screen.findByText("No expenses this month.");
  expect(screen.queryByText("Renewal")).toBeNull();
  expect(screen.queryByText("25%")).toBeNull();
});

it("retries a failed household lookup before offering the empty state", async () => {
  rpc.mockResolvedValueOnce({ error: true }).mockResolvedValueOnce({ data: [] });
  render(<MyHome />);
  const retry = await screen.findByRole("button", { name: "Retry loading homes" });
  expect(screen.queryByText("Set up your household")).toBeNull();
  fireEvent.click(retry);
  await screen.findByText("Set up your household");
  expect(screen.queryByRole("group", { name: "Household shortcuts" })).toBeNull();
});

it("keeps invalid renewal dates local and allows a corrected owner update", async () => {
  const saved = vi.fn();
  rpc.mockResolvedValue({ data: null });
  render(<TenancyForm home={home} saved={saved} />);
  const optional = screen.getByText("End and renewal dates (optional)");
  fireEvent.click(optional);
  fireEvent.change(screen.getByLabelText("End date (optional)"), { target: { value:"2027-06-01" } });
  const renewal = screen.getByLabelText("Renewal date (optional)");
  fireEvent.change(renewal, { target:{ value:"2027-07-01" } });
  fireEvent.click(optional);
  fireEvent.click(screen.getByText("Save dates"));
  expect(rpc).not.toHaveBeenCalled();
  expect(optional.closest("details")?.open).toBe(true);
  fireEvent.change(renewal, { target:{ value:"2027-05-01" } });
  fireEvent.click(screen.getByText("Save dates"));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(id));
  expect(rpc).toHaveBeenCalledWith("update_cribwise_tenancy", {
    p_home:id, p_start:"2027-01-01", p_end:"2027-06-01", p_renewal:"2027-05-01",
  });
});

it("shows saved milestones in order without editing an archive", async () => {
  const archived = { ...home, closedAt:"2027-06-02T00:00:00Z",
    tenancy:{ ...home.tenancy, renewal:"2027-05-01", end:"2027-06-01" } };
  rpc.mockImplementation(async name => ({ data:name === "list_cribwise_residences" ? [archived] : [] }));
  render(<MyHome />);
  const track = await screen.findByLabelText("Saved tenancy dates");
  expect(Array.from(track.querySelectorAll("time"), t => t.dateTime)).toEqual([
    "2027-01-01", "2027-05-01", "2027-06-01",
  ]);
  expect(screen.queryByText("Save dates")).toBeNull();
});
