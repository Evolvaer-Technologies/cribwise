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
  expect(screen.getByText("Cost changes setting").getAttribute("href")).toBe("/notifications#cost-changes");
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
  expect(screen.queryByText("Owner records")).toBeNull();
  expect(screen.queryByText("Review notification settings")).toBeNull();
  expect(rpc.mock.calls.some(([name]) => name === "cribwise_home_journal")).toBe(false);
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

it("charts only agreed personal amounts and clears them on a failed month change", async () => {
  const other = "10000000-0000-4000-8000-000000000003";
  const share = { id, memberId, name:"Sam", amountMinor:1007, accepted:true, contributions:[] };
  const item = { id, series:id, category:"rent", label:"Rent", amountMinor:2000, due:"2027-01-01",
    until:"2027-01-01", frequency:"once", observation:null,
    shares:[share, { ...share, id:other, memberId:other, amountMinor:993 }] };
  rpc.mockImplementation(async (name, args) => {
    if (name === "list_cribwise_residences") return { data:[home] };
    if (name !== "list_cribwise_home_expenses") return { data:[] };
    if (args.p_month === "2027-02-01") return { error:true };
    return { data:[item, { ...item, id:other, category:"utility", label:"Water",
      shares:[{ ...share, accepted:false, amountMinor:2000 }] }] };
  });
  render(<MyHome />);
  const month = await screen.findByLabelText("Expense month");
  fireEvent.change(month, { target:{ value:"2027-01" } });
  const chart = await screen.findByRole("region", { name:"My agreed shares by category" });
  expect(chart.textContent).toContain("Rent£10.07");
  expect(chart.textContent).not.toContain("Utilities");
  fireEvent.change(month, { target:{ value:"2027-02" } });
  await screen.findByText("Expense records unavailable.");
  expect(screen.queryByRole("region", { name:"My agreed shares by category" })).toBeNull();
});

it("requires explicit allocations when splitting and resets to personal entry after save", async () => {
  const other = "10000000-0000-4000-8000-000000000003";
  const shared = { ...home, members:[...home.members, { id:other, name:"Alex" }] };
  rpc.mockImplementation(async name => ({ data:name === "list_cribwise_residences" ? [shared] : [] }));
  render(<MyHome />);
  fireEvent.click(await screen.findByText("Add expense"));
  fireEvent.change(screen.getByLabelText("Item"), { target:{ value:"Water" } });
  fireEvent.click(screen.getByLabelText("Utilities"));
  fireEvent.change(screen.getByLabelText("Amount per occurrence (£)"), { target:{ value:"10.01" } });
  fireEvent.change(screen.getByLabelText("First due date"), { target:{ value:"2027-02-01" } });
  const split = screen.getByLabelText("Split with household");
  fireEvent.click(split);
  const submit = screen.getByText("Add to household records");
  fireEvent.click(submit);
  await screen.findByText("The shares must add up to the expense amount.");
  expect(rpc.mock.calls.some(([name]) => name === "add_cribwise_home_expense")).toBe(false);
  fireEvent.change(screen.getByLabelText(/Sam ·/), { target:{ value:"5.01" } });
  fireEvent.change(screen.getByLabelText(/Alex ·/), { target:{ value:"5" } });
  fireEvent.click(submit);
  await screen.findByText("Home records updated.");
  expect(rpc).toHaveBeenCalledWith("add_cribwise_home_expense", expect.objectContaining({
    p_category:"utility", p_amount:1001, p_allocations:[{ memberId, amountMinor:501 }, { memberId:other, amountMinor:500 }],
  }));
  expect(screen.queryByLabelText(/Alex ·/)).toBeNull();
});

it("keeps recurring occurrences independent and validates personal corrections", async () => {
  const next = "10000000-0000-4000-8000-000000000003";
  const share = { id, memberId, name:"Sam", amountMinor:1007, accepted:true };
  const item = { id, series:id, category:"rent", label:"Rent", amountMinor:1007, due:"2027-02-01",
    until:"2027-02-28", frequency:"weekly", observation:null };
  const entry = { id, amountMinor:1007, recordedAt:"2027-02-01T12:00:00Z" };
  rpc.mockImplementation(async name => {
    if (name === "list_cribwise_residences") return { data:[home] };
    if (name !== "list_cribwise_home_expenses") return { data:[] };
    return { data:[
      { ...item, shares:[{ ...share, contributions:[entry] }] },
      { ...item, id:next, due:"2027-02-08", shares:[{ ...share, id:next, contributions:[] }] },
    ] };
  });
  render(<MyHome />);
  await screen.findByText("Fully recorded");
  expect(screen.getAllByRole("progressbar").map(bar => bar.getAttribute("value"))).toEqual(["1007","0"]);
  expect(screen.getByRole("link", { name:/Rent.*10.07 left/ }).getAttribute("href")).toBe("#expense-" + next);
  expect(screen.getAllByText("Record contribution")).toHaveLength(1);
  fireEvent.click(screen.getByText("Contribution history (1)"));
  fireEvent.click(screen.getByText("Correct or delete"));
  const amount = screen.getByLabelText("Corrected amount (£)");
  fireEvent.change(amount, { target:{ value:"10.08" } });
  fireEvent.click(screen.getByText("Save correction"));
  await screen.findByText("Maximum correction is £10.07.");
  expect(rpc.mock.calls.some(([name]) => name === "correct_cribwise_contribution")).toBe(false);
  fireEvent.change(amount, { target:{ value:"9.99" } });
  fireEvent.click(screen.getByText("Save correction"));
  await screen.findByText("Home records updated.");
  expect(rpc).toHaveBeenCalledWith("correct_cribwise_contribution", { p_id:id, p_amount:999 });
});

it("keeps archived contribution history readable without edit or recording controls", async () => {
  const archived = { ...home, closedAt:"2027-02-02T00:00:00Z" };
  const expense = { id, series:id, category:"household", label:"Supplies", amountMinor:1000,
    due:"2027-02-01", until:"2027-02-01", frequency:"once", observation:null,
    shares:[{ id, memberId, name:"Sam", amountMinor:1000, accepted:true,
      contributions:[{ id, amountMinor:400, recordedAt:"2027-02-01T12:00:00Z" }] }] };
  rpc.mockImplementation(async name => ({ data:name === "list_cribwise_residences" ? [archived] :
    name === "list_cribwise_home_expenses" ? [expense] : [] }));
  render(<MyHome />);
  fireEvent.click(await screen.findByText("Contribution history (1)"));
  expect(screen.getByText("£6.00 left")).toBeTruthy();
  expect(screen.queryByText("Correct or delete")).toBeNull();
  expect(screen.queryByText("Record contribution")).toBeNull();
});

it("preserves maintenance evidence and only advances progress after a confirmed update", async () => {
  const entry = { id, kind:"maintenance", day:"2027-01-10", title:"Fix tap", notes:"Reported",
    document:memberId, done:false };
  let attempts = 0;
  rpc.mockImplementation(async name => {
    if (name === "list_cribwise_residences") return { data:[home] };
    if (name === "cribwise_home_journal") return { data:{ entries:[{ ...entry }],
      documents:[{ id:memberId, name:"repair.md", expires:"2027-01-17T12:00:00Z" }] } };
    if (name === "save_cribwise_home_entry") {
      if (++attempts === 1) return { error:true };
      entry.done = true;
    }
    return { data:[] };
  });
  render(<MyHome />);
  fireEvent.click(await screen.findByText("Maintenance journal"));
  expect(screen.getByText("Review notification settings").getAttribute("href")).toBe("/notifications#cost-changes");
  expect(screen.getByText("Reminders").getAttribute("href")).toBe("/notifications#reminders");
  const task = await screen.findByRole("checkbox", { name:/Fix tap/ });
  expect(screen.getByText(/Vault evidence · repair.md/)).toBeTruthy();
  fireEvent.click(task);
  await screen.findByText(/Could not complete this action/);
  expect(screen.getByText("0 of 1 done")).toBeTruthy();
  fireEvent.click(task);
  await screen.findByText("1 of 1 done");
  expect(rpc).toHaveBeenCalledWith("save_cribwise_home_entry", {
    p_home:id, p_id:id, p_kind:"maintenance", p_title:"Fix tap", p_day:entry.day,
    p_done:true, p_notes:"Reported", p_document:memberId,
  });
});

it.each([
  [0, "£10.07 under forecast", "Outside scenario range"],
  [1007, "Matches forecast", "Within scenario range"],
  [1010, "£0.03 over forecast", "Within scenario range"],
] as const)("shows saved household comparisons for %i pence", async (actual, delta, range) => {
  const history = { available:[], plus:false,
    forecasts:[{ id, label:"Budget", version:"prior-v1", predicted:1007, low:950, high:1010,
      observed_at:"2026-12-01T00:00:00+00:00" }],
    evaluations:[{ id:memberId, forecast:id, month:"2027-01-01", actual }] };
  rpc.mockImplementation(async name => ({ data:name === "list_cribwise_residences" ? [home] :
    name === "cribwise_home_history" ? history : { entries:[], documents:[] } }));
  render(<MyHome />);
  fireEvent.click(await screen.findByText("True Cost versus recorded expenses"));
  const chart = screen.getByRole("figure");
  expect(chart.textContent).toContain(delta);
  expect(chart.textContent).toContain(range);
  expect(screen.getByText(/prior-v1/)).toBeTruthy();
  expect(rpc.mock.calls.some(([name]) => name === "evaluate_cribwise_home_cost")).toBe(false);
});

it("rejects missing recorded totals instead of displaying savings", async () => {
  const history = { available:[], forecasts:[], plus:false,
    evaluations:[{ id:memberId, forecast:id, month:"2027-01-01", actual:null }] };
  rpc.mockImplementation(async name => ({ data:name === "list_cribwise_residences" ? [home] :
    name === "cribwise_home_history" ? history : name === "cribwise_home_journal" ? { entries:[],documents:[] } : [] }));
  render(<MyHome />);
  await screen.findByText("Some private records are unavailable. Try refreshing.");
  expect(screen.queryByText("True Cost versus recorded expenses")).toBeNull();
});
