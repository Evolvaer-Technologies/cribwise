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
  totals: null as unknown,
  snapshots: [] as unknown[],
  feedback: [] as unknown[],
  allocations: [] as unknown[],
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
      if (name === "get_cribwise_group_budget_totals") return Promise.resolve({ data: auth.totals, error: null });
      return Promise.resolve({ data: null, error: null });
    },
    from: (table: string) => {
      auth.tables.push(table);
      const data =
        table === "cribwise_group_decision_snapshots" ? auth.snapshots :
        table === "cribwise_group_outcome_feedback" ? auth.feedback :
        table === "cribwise_group_allocations" ? auth.allocations :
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
        delete() {
          if (table === "cribwise_group_outcome_feedback") auth.feedback = [];
          return this;
        },
        async upsert(row: Record<string, unknown>) {
          if (table === "cribwise_group_outcome_feedback") auth.feedback = [{ id: "feedback", ...row }];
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
  window.history.replaceState(null, "", window.location.pathname);
  auth.schedule = false;
  auth.totals = null;
  auth.snapshots = [];
  auth.feedback = [];
  auth.allocations = [];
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
  await screen.findByRole("button", { name: "Synthetic household" });
  const search = screen.getByRole("searchbox", { name: "Find a group" });
  set(search, "SECOND");
  expect(screen.queryByRole("button", { name: "Synthetic household" })).toBeNull();
  set(search, "absent");
  await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.queryByRole("button", { name: "Create group" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "New private group" }));
  const create = screen.getByRole("button", { name: "Create group" }) as HTMLButtonElement;
  set(screen.getByLabelText("Group name"), " a ");
  expect(create.disabled).toBe(true);
  set(screen.getByLabelText("Group name"), "Our home");
  expect(create.disabled).toBe(false);
  await userEvent.click(screen.getByRole("button", { name: "Synthetic household" }));
  await userEvent.click(screen.getByRole("tab", { name: "Members" }));
  expect(screen.getByRole("button", { name: "Create invite link" })).toBeTruthy();
  await userEvent.click(screen.getByRole("tab", { name: "Homes" }));
  set(screen.getByLabelText("Question"), "First household draft");
  await userEvent.click(screen.getByRole("button", { name: "Synthetic household" }));
  expect(screen.getByDisplayValue("First household draft")).toBeTruthy();
  const second = screen.getByRole("button", { name: "Second household" });
  await userEvent.click(second);
  expect(second.getAttribute("aria-current")).toBe("true");
  expect(screen.queryByDisplayValue("First household draft")).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Members" }));
  expect(screen.queryByText("Create invite link")).toBeNull();
});

it("reads the selected private group snapshot without writing shares and resets on account switch", async () => {
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  await screen.findByRole("heading", { name: "Group comparisons" });
  await userEvent.click(screen.getByRole("tab", { name: "Votes" }));
  await screen.findByRole("heading", { name: "Household decisions" });
  const vote = within(await screen.findByLabelText("Your vote for Shortlist"));
  expect(vote.getByRole("button", { name: "Vote for A · A" }).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText(/Simple majority baseline: no votes yet/)).toBeTruthy();
  expect(auth.rpcs).toContainEqual({
    name: "get_cribwise_group_budget_totals",
    args: { p_group_id: "g" },
  });
  await userEvent.click(screen.getByRole("tab", { name: "Budget" }));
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

it("updates the distribution without clearing extras when switching views", async () => {
  render(<ContributionPlanner homes={[{ name: "Demo", rent: 100, bills: 0, perPerson: true }]} />);
  await open();
  await userEvent.click(screen.getByRole("button", { name: "Add one person" }));
  set(screen.getAllByLabelText(/Personal weekly extra/)[2], "100");
  expect(screen.getByText("Your share · 25.0%")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "My share" }));
  expect(screen.queryByText("Person 3 · £200.00 per week")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Everyone" }));
  expect(screen.getByText("Person 3 · £200.00 per week")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Remove one person" }));
  expect(screen.getByText("Your share · 50.0%")).toBeTruthy();
});

it("shows an empty bar for an explicitly free week", async () => {
  render(<ContributionPlanner homes={[{ name: "Free", rent: 0, bills: 0, perPerson: true }]} />);
  await open();
  const card = screen.getByRole("group", { name: "You weekly breakdown" });
  expect(screen.queryByText(/Your share ·/)).toBeNull();
  expect(within(card).getByText("Bills £0.00")).toBeTruthy();
  expect(card.querySelector<HTMLElement>(".split-meter span")?.style.width).toBe("0%");
});

it("keeps the manual comparison private until submission and distinguishes blank rent from zero", async () => {
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  const panel = within(screen.getByRole("region", { name: "Add a comparison" }));
  await userEvent.click(panel.getByRole("button", { name: "Which home should we view?" }));
  expect(panel.getByDisplayValue("Which home should we view?")).toBeTruthy();
  set(panel.getByLabelText("Question"), "Where next?");
  await userEvent.click(panel.getByText(/Next · Add two/));
  set(panel.getByLabelText("Option A"), "First");
  set(panel.getByLabelText("Option B"), "Second");
  await userEvent.click(panel.getByText(/Add weekly rents/));
  set(panel.getByLabelText("Weekly rent B (£)"), "0");
  expect(panel.queryByText(/less in rent/)).toBeNull();
  set(panel.getByLabelText("Weekly rent A (£)"), "120");
  expect(panel.getByText("B costs £120 less in rent per week")).toBeTruthy();
  set(panel.getByLabelText("Weekly rent A (£)"), "");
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
  await userEvent.click(screen.getByRole("tab", { name: "Viewings" }));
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

it("previews exact shares privately and prevents approval of outdated splits", async () => {
  const { HouseholdDecisionPanel } = await import("@/app/groups/household-decision-panel");
  const a = "00000000-0000-4000-8000-000000000001";
  const b = "00000000-0000-4000-8000-000000000002";
  auth.allocations = [{ id: "old", plan: { mode: "equal", totalMinor: 100,
    shares: [{ memberId: a, amountMinor: 100 }] } }];
  render(<HouseholdDecisionPanel groupId="g" groupOwnerId={a} userId={a}
    memberIds={[a, b]} comparisons={[]} />);
  const panel = within(screen.getByRole("region", { name: "Expense and room allocations" }));
  await panel.findByText(/Membership changed/);
  expect(panel.queryByRole("button", { name: "Approve" })).toBeNull();
  const propose = panel.getByText("Propose allocation") as HTMLButtonElement;
  const total = panel.getByLabelText("Total weekly expense (£)");
  set(total, "10.001");
  expect(propose.disabled).toBe(true);
  set(total, "10.01");
  expect(panel.getByText("£5.01")).toBeTruthy();
  expect(panel.getByText("£5.00")).toBeTruthy();
  expect(panel.getAllByText("50.0% of weekly cost")).toHaveLength(2);
  await userEvent.click(panel.getByRole("radio", { name: /By room/ }));
  set(panel.getByLabelText("You share (£)"), "6");
  set(panel.getByLabelText("Household member 2 share (£)"), "4");
  expect(propose.disabled).toBe(true);
  set(panel.getByLabelText("Household member 2 share (£)"), "4.01");
  expect(auth.inserts).toHaveLength(0);
  await userEvent.click(propose);
  expect(auth.inserts).toEqual([{ group_id: "g", created_by: a, plan: {
    mode: "room", totalMinor: 1001,
    shares: [{ memberId: a, amountMinor: 600 }, { memberId: b, amountMinor: 401 }],
  } }]);
});

it("uses the recorded home and clears feedback sharing after deletion", async () => {
  auth.snapshots = [{
    id: "snapshot", comparison_id: "c", accepted_option: "B", created_at: "2026-05-20T11:00:00Z",
    decision_data: { householdDecisionVersion: "v1", comparison: {
      title: "Original title", optionB: { displayName: "Garden flat" },
    } },
  }];
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  await userEvent.click(screen.getByRole("tab", { name: "Votes" }));
  const history = within(await screen.findByRole("region", { name: "Decision snapshots and outcomes" }));
  expect(await history.findByText("Garden flat")).toBeTruthy();
  expect(history.getByText("Original title")).toBeTruthy();
  expect(history.getByText(/Calculation version · v1/)).toBeTruthy();
  await userEvent.click(history.getByText("Add feedback · Private"));
  await userEvent.click(history.getByRole("button", { name: "Within budget" }));
  await userEvent.click(history.getByRole("button", { name: "As expected" }));
  await userEvent.click(history.getByRole("button", { name: "4 out of 5" }));
  expect(auth.inserts).toHaveLength(0);
  await userEvent.click(history.getByText("Save privately"));
  expect(auth.inserts[0]).toMatchObject({ snapshot_id: "snapshot", satisfaction: 4, visibility: "private", affordability: "within", commute_experience: "as_expected" });
  await history.findByText("Edit my feedback · Private");
  expect(history.queryByText(/Shared feedback/)).toBeNull();
  await userEvent.click(history.getByLabelText(/Share this feedback/));
  await userEvent.click(history.getByText("Save and share with household"));
  expect(auth.inserts[1]).toMatchObject({ visibility: "group_shared" });
  await history.findByText("Shared feedback (1)");
  expect(history.getByText("Budget · Within budget")).toBeTruthy();
  expect(history.getByText("Commute · As expected")).toBeTruthy();
  await userEvent.click(history.getByText("Delete my feedback"));
  await history.findByText("Add feedback · Private");
  expect((history.getByLabelText(/Share this feedback/) as HTMLInputElement).checked).toBe(false);
  expect(history.getByRole("button", { name: "Skip rating" }).getAttribute("aria-pressed")).toBe("true");
});

it("only submits an importance change on save and retains failed edits", async () => {
  const { SavedImportance } = await import("@/app/groups/importance-scale");
  const save = vi.fn(async (_value: number) => false);
  render(<SavedImportance weight={3} busy={false} onSave={save} />);
  const edit = () => userEvent.click(screen.getByText("Edit importance · 3/5"));
  await edit();
  await userEvent.click(screen.getByText("5"));
  await userEvent.click(screen.getByText("Cancel"));
  await edit();
  expect(screen.getByText("3").getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(screen.getByText("4"));
  expect(save).not.toHaveBeenCalled();
  await userEvent.click(screen.getByText("Save importance"));
  expect(save).toHaveBeenCalledWith(4);
  expect(screen.getByText("High · 4/5")).toBeTruthy();
});

it("keeps personal requirements independent from private weighted priorities", async () => {
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  await userEvent.click(screen.getByRole("tab", { name: "Priorities" }));
  const summary = await screen.findByText("Your preferences for this group");
  await userEvent.click(summary);
  const panel = within(summary.closest("details")!);
  await userEvent.click(panel.getByText("Must have"));
  await userEvent.click(panel.getByText("Nice to have"));
  set(panel.getByLabelText("Attribute"), "pets_allowed");
  set(panel.getByLabelText("Required value"), "true");
  expect((panel.getByLabelText("Rule") as HTMLSelectElement).value).toBe("equals");
  set(panel.getByLabelText("Preference attribute"), "bedrooms");
  set(panel.getByLabelText(/Desired value/), "3");
  await userEvent.click(panel.getByRole("button", { name: "Importance 5 of 5" }));
  expect(auth.inserts).toHaveLength(0);
  await userEvent.click(panel.getByRole("button", { name: "Add preference" }));
  expect(auth.inserts[0]).toMatchObject({
    share_preferences: false, share_budget_for_affordability: false,
    hard_constraints: [], weighted_preferences: [{ field: "bedrooms", desiredValue: 3, weight: 5 }],
  });
  expect((panel.getByLabelText("Required value") as HTMLSelectElement).value).toBe("true");
});

it("separates budget consent from private draft amounts and shows contributor coverage", async () => {
  const missing = { minorUnits: null, contributors: 0, complete: false };
  auth.totals = {
    memberCount: 2, weekly: { minorUnits: 12345, contributors: 1, complete: false },
    monthly: missing, upfront: { minorUnits: 0, contributors: 2, complete: true },
    tenancy: { ...missing, weeks: null },
  };
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  await userEvent.click(screen.getByRole("tab", { name: "Budget" }));
  const weekly = await screen.findByRole("progressbar", { name: "Weekly contributors" });
  expect(weekly.getAttribute("value")).toBe("1");
  expect(weekly.getAttribute("max")).toBe("2");
  const totals = within(weekly.closest("ul")!);
  expect(totals.getByText("£123.45")).toBeTruthy();
  expect(totals.getByText("£0.00")).toBeTruthy();
  expect(totals.getAllByText("unknown")).toHaveLength(2);
  await userEvent.click(screen.getByText("Your private budget and destinations"));
  const limit = screen.getByLabelText(/Private maximum weekly/) as HTMLInputElement;
  set(limit, "128.03");
  const preview = within(screen.getByLabelText("Your limit preview"));
  expect(preview.getByText("£128.03")).toBeTruthy();
  expect(preview.getAllByText("Not set")).toHaveLength(3);
  await userEvent.click(screen.getByText("Move-in and tenancy"));
  const upfront = screen.getByLabelText(/Private upfront/);
  set(upfront, "0.001");
  expect(preview.getByText("Check amount")).toBeTruthy();
  set(upfront, "0");
  expect(preview.getByText("£0.00")).toBeTruthy();
  await userEvent.click(screen.getByText("Destinations · Only you"));
  set(screen.getByLabelText(/Private destinations/), "Station");
  expect(auth.inserts).toHaveLength(0);
  await userEvent.click(screen.getByLabelText(/Include my saved limits/));
  expect(auth.inserts[0]).toMatchObject({ share_budget_for_affordability: true, share_preferences: false });
  expect(auth.inserts[0]).not.toHaveProperty("weekly_limit_minor");
  expect(auth.inserts[0]).not.toHaveProperty("destinations");
  expect(limit.value).toBe("128.03");
  await userEvent.click(screen.getByText("Save private inputs"));
  expect(auth.inserts[1]).toMatchObject({ weekly_limit_minor: 12803, monthly_limit_minor: null, upfront_limit_minor: 0,
    destinations: [{ label: "Station" }] });
});

it("opens linked private sections and keeps unsaved inputs across keyboard tab changes", async () => {
  window.history.replaceState(null, "", "#private-budget");
  render(<GroupsClient />);
  await userEvent.click(await screen.findByRole("button", { name: "Synthetic household" }));
  const budget = screen.getByRole("tab", { name: "Budget", selected: true });
  expect(screen.getByText("Your private budget and destinations").closest("details")?.open).toBe(true);
  set(screen.getByLabelText(/Private maximum weekly/), "138.26");
  budget.focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Votes", selected: true }));
  expect(screen.queryByRole("region", { name: "Viewing schedule" })).toBeNull();
  await userEvent.keyboard("{End}");
  expect(screen.getByRole("region", { name: "Viewing schedule" })).toBeTruthy();
  await userEvent.click(budget);
  expect(screen.getByDisplayValue("138.26")).toBeTruthy();
  expect(auth.inserts).toHaveLength(0);
});

it("balances two rent shares without changing equal bills", async () => {
  render(<ContributionPlanner homes={[{ name: "Test", rent: 100, bills: 10, perPerson: true }]} />);
  await userEvent.click(screen.getByText("Plan household contributions"));
  set(await screen.findByLabelText("Share rent by"), "percentage");
  await userEvent.click(screen.getByRole("button", { name: "60 / 40" }));
  expect(screen.getByText("You · £130.00 per week")).toBeTruthy();
  set(screen.getByRole("slider"), "33.33");
  expect(screen.getByText("You · £76.66 per week")).toBeTruthy();
  expect(screen.getByText("Person 2 · £143.34 per week")).toBeTruthy();
  set(screen.getByLabelText("People"), "3");
  expect(screen.queryByRole("slider")).toBeNull();
});
