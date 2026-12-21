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
const home = { name: "Elm", id, currency: "GBP", memberId, role: "owner",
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
  expect(screen.queryByText("Add expense")).toBeNull();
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
