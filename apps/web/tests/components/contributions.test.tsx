// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContributionPlanner } from "@/app/contribution-planner";
import { GroupsClient } from "@/app/groups/groups-client";

const auth = vi.hoisted(() => ({
  change: (_event: string, _session: { user: { id: string } }) => {},
  listeners: [] as Array<(_event: string, _session: { user: { id: string } }) => void>,
  session: { user: { id: "member" }, access_token: "test-token" },
  tables: [] as string[],
  schedule: false,
  inserts: [] as Record<string, unknown>[],
  library: [] as unknown[],
  rpcs: [] as { name: string; args: Record<string, unknown> }[],
}));
vi.mock("@/app/site-frame", () => ({ SiteHeader: () => null, SiteFooter: () => null }));
vi.mock("@/app/account/account-page", () => ({ AccountPage: () => null }));
vi.mock("@/app/library", () => ({ useLibrary: () => ({ comparisons: auth.library }) }));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: auth.session }, error: null }),
      onAuthStateChange: (cb: typeof auth.change) => {
        auth.session = { user: { id: "member" }, access_token: "test-token" };
        auth.listeners.push(cb);
        auth.change = (event, session) => auth.listeners.forEach(listener => listener(event, session));
        cb("SIGNED_IN", { user: { id: "member" } });
        return { data: { subscription: { unsubscribe() {
          auth.listeners = auth.listeners.filter(listener => listener !== cb);
        } } } };
      },
    },
    rpc: (name: string, args: Record<string, unknown>) => {
      auth.rpcs.push({ name, args });
      return Promise.resolve({ data: null, error: null });
    },
    from: (table: string) => {
      auth.tables.push(table);
      const data =
        auth.schedule && table === "cribwise_group_viewings"
          ? ["first", "second"].map(id => ({ id, comparison_id: "c", created_by: "member",
              starts_at: "2035-01-10T12:00:00Z", notes: id }))
          : auth.schedule && table === "cribwise_group_viewing_reminders"
          ? [{ id: "reminder", viewing_id: "first", remind_before_minutes: 30,
              remind_at: "2035-01-10T11:30:00Z", acknowledged_at: null }]
          : auth.schedule && table === "cribwise_group_viewing_responses"
          ? [{ viewing_id: "first", user_id: "member", response: "maybe" }]
          : table === "cribwise_ai_conversations"
          ? []
          : table === "cribwise_groups"
          ? [{ id: "g", owner_id: "member", name: "Synthetic household" },
              { id: "g2", owner_id: "other", name: "Second household" }]
          : table === "cribwise_group_members"
            ? [
                { user_id: "member", role: "owner" },
                { user_id: "other", role: "member" },
              ]
            : table === "cribwise_group_profiles"
              ? []
            : [
                {
                  id: "c",
                  title: "Shortlist",
                  creator_id: "member",
                  option_a: { displayName: "A", rent: 200, bills: "included" },
                  option_b: { displayName: "B", rent: 210 },
                },
              ];
      const query = {
        async upsert(row: Record<string, unknown>) {
          auth.inserts.push(row);
          return { error: null };
        },
        insert(row: Record<string, unknown>) {
          auth.inserts.push(row);
          return this;
        },
        single: async () => ({ data: { ...auth.inserts.at(-1), id: "added" }, error: null }),
        select() {
          return this;
        },
        eq() {
          return this;
        },
        is() {
          return this;
        },
        order() {
          return this;
        },
        limit: async () => ({ data, error: null }),
        then(resolve: (result: { data: unknown[]; error: null }) => unknown) {
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return query;
    },
  },
}));
afterEach(() => {
  cleanup();
  auth.schedule = false;
  auth.inserts.length = 0;
  auth.library.length = 0;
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
  const card = within(screen.getByRole("group", { name: "You weekly breakdown" }));
  expect(card.getByText("Rent £120.00")).toBeTruthy();
  expect(card.getByText("Bills £4.00")).toBeTruthy();
  expect(card.getByText("Extras £5.00")).toBeTruthy();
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
it("clears private drafts and owner controls when switching group cards", async () => {
  render(<GroupsClient />);
  const owner = await screen.findByRole("button", { name: "Synthetic household" });
  const create = screen.getByRole("button", { name: "Create group" }) as HTMLButtonElement;
  set(screen.getByLabelText("Group name"), " a ");
  expect(create.disabled).toBe(true);
  set(screen.getByLabelText("Group name"), "Our home");
  expect(create.disabled).toBe(false);
  await userEvent.click(owner);
  expect(screen.getByRole("link", { name: "Invite" })).toBeTruthy();
  set(screen.getByLabelText("Question"), "First household draft");
  await userEvent.click(owner);
  expect(screen.getByDisplayValue("First household draft")).toBeTruthy();
  const second = screen.getByRole("button", { name: "Second household" });
  await userEvent.click(second);
  expect(second.getAttribute("aria-current")).toBe("true");
  expect(screen.queryByDisplayValue("First household draft")).toBeNull();
  expect(screen.queryByRole("link", { name: "Invite" })).toBeNull();
  expect(screen.queryByText("Create invite link")).toBeNull();
});

it("reads the selected private group snapshot without writing shares and resets on account switch", async () => {
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  await screen.findByRole("heading", { name: "Group comparisons" });
  await screen.findByRole("heading", { name: "Household decisions" });
  const tools = within(screen.getByRole("navigation", { name: "Household decision tools" }));
  const preferences = tools.getByRole("link", { name: "Preferences" });
  expect(document.querySelector(preferences.getAttribute("href")!)?.textContent).toBe("Your preferences for this group");
  const vote = within(await screen.findByLabelText("Your vote for Shortlist"));
  expect(vote.getByRole("option", { name: "A · A" })).toBeTruthy();
  expect(screen.getByText(/Simple majority baseline: no votes yet/)).toBeTruthy();
  expect(screen.getByText(/This is not a vote or an accepted decision/)).toBeTruthy();
  expect(auth.rpcs).toContainEqual({
    name: "get_cribwise_group_budget_totals",
    args: { p_group_id: "g" },
  });
  const reads = auth.tables.length;
  const method = await open();
  expect(screen.getByDisplayValue("200")).toBeTruthy();
  set(screen.getByLabelText("Price basis"), "household");
  set(method, "income");
  set(screen.getAllByLabelText("Monthly income (£)")[0], "3456");
  expect(auth.tables).toHaveLength(reads);
  await act(async () => {
    auth.session = { user: { id: "new" }, access_token: "new-token" };
    auth.change("SIGNED_IN", { user: { id: "new" } });
  });
  expect(auth.tables.slice(reads)).toContain("cribwise_ai_conversations");
  expect(screen.queryByDisplayValue("3456")).toBeNull();
  expect(screen.queryByText("Plan household contributions")).toBeNull();
});

it("preserves the actual starting headcount for a larger shared household", async () => {
  render(<ContributionPlanner size={21} homes={[{ name: "Demo", rent: 100, bills: 0, perPerson: true }]} />);
  await open();
  expect((screen.getByLabelText("People") as HTMLSelectElement).value).toBe("21");
  expect(screen.getByText(/Household total · £2,100.00/)).toBeTruthy();
});

it("shows an empty bar for an explicitly free week", async () => {
  render(<ContributionPlanner homes={[{ name: "Free", rent: 0, bills: 0, perPerson: true }]} />);
  await open();
  const card = screen.getByRole("group", { name: "You weekly breakdown" });
  expect(within(card).getByText("Bills £0.00")).toBeTruthy();
  expect(card.querySelector<HTMLElement>(".split-meter span")?.style.width).toBe("0%");
});

it("keeps the manual comparison private until submission and distinguishes blank rent from zero", async () => {
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  const panel = within(screen.getByRole("region", { name: "Add a comparison" }));
  set(panel.getByLabelText("Question"), "Where next?");
  await userEvent.click(panel.getByText(/Next · Add two/));
  set(panel.getByLabelText("Option A"), "First");
  set(panel.getByLabelText("Option B"), "Second");
  await userEvent.click(panel.getByText(/Add weekly rents/));
  set(panel.getByLabelText("Weekly rent B (£)"), "0");
  await userEvent.click(panel.getByText(/Edit question/));
  await userEvent.click(panel.getByText(/Next · Add two/));
  expect(auth.inserts).toHaveLength(0);
  await userEvent.click(panel.getByText("Add comparison"));
  expect(auth.inserts).toEqual([{
    group_id: "g", creator_id: "member", title: "Where next?",
    option_a: { displayName: "First" }, option_b: { displayName: "Second", rent: 0 },
  }]);
});

it("shares only the two chosen saved homes in selection order", async () => {
  auth.library.push({
    id: "saved", title: "My shortlist", origin: "user_private", destination: "",
    options: ["North", "South", "West"].map(name => ({ name, weeklyRent: null, pros: name })),
  });
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  const panel = within(screen.getByRole("region", { name: "Add a comparison" }));
  await userEvent.click(panel.getByText("Saved homes"));
  set(panel.getByLabelText("Choose a comparison"), "saved");
  const share = panel.getByText("Share with this group") as HTMLButtonElement;
  await userEvent.click(panel.getByText("West"));
  expect(share.disabled).toBe(true);
  await userEvent.click(panel.getByText("North"));
  expect(panel.getByRole("button", { name: /South/ }).hasAttribute("disabled")).toBe(true);
  expect(auth.inserts).toHaveLength(0);
  await userEvent.click(share);
  expect(auth.inserts).toHaveLength(1);
  expect(auth.inserts[0]).toMatchObject({
    title: "West vs North", group_id: "g",
    option_a: { displayName: "West" }, option_b: { displayName: "North" },
  });
  expect(JSON.stringify(auth.inserts)).not.toContain("South");
});

it("keeps missing household scores distinct from zero and partial evidence", async () => {
  const { PreferenceMeter } = await import("@/app/groups/preference-meter");
  render(<>
    <PreferenceMeter label="No preference" value={null} unit="/100" />
    <PreferenceMeter label="Preference match" value={0} unit="/100" />
    <PreferenceMeter label="Evidence coverage" value={65} unit="%" />
  </>);
  expect(screen.getByText("Unavailable")).toBeTruthy();
  expect(screen.queryByRole("meter", { name: "No preference" })).toBeNull();
  expect(screen.getByRole("meter", { name: "Preference match" }).getAttribute("aria-valuenow")).toBe("0");
  expect(screen.getByRole("meter", { name: "Evidence coverage" }).getAttribute("aria-valuetext")).toBe("65%");
});

it("isolates viewing reminders, checklist progress and sharing consent", async () => {
  auth.schedule = true;
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  const schedule = within(await screen.findByRole("region", { name: "Viewing schedule" }));
  const [first, second] = (await schedule.findAllByRole("article")).map(card => within(card));
  expect(first.getByRole("button", { name: /Maybe/ }).getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(first.getByText(/Viewing checklist/));
  await userEvent.click(first.getByLabelText(/Confirm rent/));
  expect(first.getByText(/Viewing checklist · 1\/6/)).toBeTruthy();
  expect(second.getByText(/Viewing checklist · 0\/6/)).toBeTruthy();
  expect(auth.inserts).toHaveLength(0);
  await userEvent.click(first.getByText("Manage reminder"));
  await userEvent.click(second.getByText("Set a reminder"));
  set(first.getByLabelText("Remind me"), "15");
  expect((second.getByLabelText("Remind me") as HTMLSelectElement).value).toBe("60");
  await userEvent.click(first.getByText("Update my in-app reminder"));
  expect(auth.inserts[0]).toMatchObject({ viewing_id: "first", remind_before_minutes: 15,
    remind_at: "2035-01-10T11:45:00.000Z", user_id: "member" });
  await userEvent.click(first.getByText("Add an observation"));
  const consent = first.getByLabelText(/Share this observation/) as HTMLInputElement;
  expect(consent.checked).toBe(false);
  set(first.getByLabelText("Your observation"), "Double glazing");
  await userEvent.click(consent);
  await userEvent.click(first.getByText("Save viewing observation"));
  expect(auth.inserts[1]).toMatchObject({ visibility: "group_shared", viewing_id: "first" });
  expect(consent.checked).toBe(false);
});
