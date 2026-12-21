// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContributionPlanner } from "@/app/contribution-planner";
import { GroupsClient } from "@/app/groups/groups-client";

const auth = vi.hoisted(() => ({
  change: (_event: string, _session: { user: { id: string } }) => {},
  tables: [] as string[],
}));
vi.mock("@/app/site-frame", () => ({ SiteHeader: () => null, SiteFooter: () => null }));
vi.mock("@/app/account/account-page", () => ({ AccountPage: () => null }));
vi.mock("@/app/library", () => ({ useLibrary: () => ({ comparisons: [] }) }));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: typeof auth.change) => {
        auth.change = cb;
        cb("SIGNED_IN", { user: { id: "member" } });
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from: (table: string) => {
      auth.tables.push(table);
      const data =
        table === "cribwise_groups"
          ? [{ id: "g", owner_id: "member", name: "Synthetic household" }]
          : table === "cribwise_group_members"
            ? [
                { user_id: "member", role: "owner" },
                { user_id: "other", role: "member" },
              ]
            : [
                {
                  id: "c",
                  title: "Shortlist",
                  creator_id: "member",
                  option_a: { displayName: "A", rent: 200, bills: "included" },
                  option_b: { displayName: "B", rent: 210 },
                },
              ];
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        order: async () => ({ data, error: null }),
      };
    },
  },
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const open = async () => {
  await userEvent.click(screen.getByText("Plan household contributions"));
  return await screen.findByLabelText("Share rent by");
};
const set = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
it("separates room prices and personal extras from the housing budget", async () => {
  render(
    <ContributionPlanner
      homes={[{ name: "Demo", rent: 100, bills: 10, perPerson: true }]}
      weeklyLimit={130}
    />,
  );
  const method = await open();
  expect(screen.getByText(/Household total · £220.00/)).toBeTruthy();
  set(method, "room");
  const rents = screen.getAllByLabelText("Weekly room rent (£)");
  set(rents[0], "120");
  set(rents[1], "80");
  set(screen.getAllByLabelText(/Personal weekly/)[0], "5");
  expect(screen.getByText("You · £135.00 per week")).toBeTruthy();
  expect(screen.getByText(/on budget/)).toBeTruthy();
  set(screen.getByLabelText("Share bills by"), "percentage");
  const bills = screen.getAllByLabelText("Bill share (%)");
  set(bills[0], "20");
  set(bills[1], "80");
  expect(screen.getByText("You · £129.00 per week")).toBeTruthy();
});
it("clears private inputs when closing and changing homes and never saves income", async () => {
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const network = vi.spyOn(globalThis, "fetch");
  render(
    <ContributionPlanner
      homes={[
        { name: "A", rent: 200, bills: 0 },
        { name: "B", rent: 250 },
      ]}
    />,
  );
  const method = await open();
  expect(screen.getByText(/Choose whether/)).toBeTruthy();
  set(screen.getByLabelText("Price basis"), "household");
  set(method, "income");
  set(within(screen.getByRole("group", { name: "Person 2" })).getByLabelText("Rent method"), "fixed");
  set(screen.getByLabelText("Monthly income (£)"), "1234.56");
  set(screen.getByLabelText("Weekly rent contribution (£)"), "70");
  expect(screen.getByText("You · £130.00 per week")).toBeTruthy();
  set(screen.getByLabelText("Home to split"), "1");
  expect(screen.queryByDisplayValue("1234.56")).toBeNull();
  set(screen.getByLabelText("Price basis"), "household");
  expect(screen.getByText(/Enter rent and extra bills/)).toBeTruthy();
  set(screen.getByLabelText("Share rent by"), "income");
  set(screen.getAllByLabelText("Monthly income (£)")[0], "9876.54");
  await userEvent.click(screen.getByText("Plan household contributions"));
  await screen.findByText("Plan household contributions");
  await open();
  expect(screen.queryByDisplayValue("9876.54")).toBeNull();
  expect(storage).not.toHaveBeenCalled();
  expect(network).not.toHaveBeenCalled();
});
it("reads the selected private group snapshot without writing shares and resets on account switch", async () => {
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  await screen.findByRole("heading", { name: "Group comparisons" });
  const reads = auth.tables.length;
  const method = await open();
  expect(screen.getByDisplayValue("200")).toBeTruthy();
  set(screen.getByLabelText("Price basis"), "household");
  set(method, "income");
  set(screen.getAllByLabelText("Monthly income (£)")[0], "3456");
  expect(auth.tables).toHaveLength(reads);
  await act(async () => auth.change("SIGNED_IN", { user: { id: "new" } }));
  expect(screen.queryByDisplayValue("3456")).toBeNull();
  expect(screen.queryByText("Plan household contributions")).toBeNull();
});

it("preserves the actual starting headcount for a larger shared household", async () => {
  render(<ContributionPlanner size={21} homes={[{ name: "Demo", rent: 100, bills: 0, perPerson: true }]} />);
  await open();
  expect((screen.getByLabelText("People") as HTMLSelectElement).value).toBe("21");
  expect(screen.getByText(/Household total · £2,100.00/)).toBeTruthy();
});
