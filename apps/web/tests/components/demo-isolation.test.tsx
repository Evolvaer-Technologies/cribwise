// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { SessionProvider, useAccount } from "@/app/account-session";
import { FlatDemoProvider, useFlatDemo } from "@/app/flat-demo";
import { useLibrary } from "@/app/library";
import { SaveComparison } from "@/app/c/[publicId]/save-comparison";
import { HouseFeed } from "@/app/houses/house-feed";
import { CommunityFeed } from "@/app/community/community-feed";
import { GroupBoard } from "@/app/groups/group-board";
import { emptyOption } from "@/app/create/draft";
import { BudgetBoard } from "@/app/budget/budget-board";
import { ComparisonInsight } from "@/app/compare/comparison-insight";
import { catalog } from "@/app/houses/catalog";
import { examples } from "@/app/community/questions";
import { sampleComparisons } from "@/lib/demo-comparison";
import { getPublicComparison } from "@/lib/public-comparisons";
import { allowAnalytics, allowIntelligence } from "@/lib/data-origin";
import { normalizeLocalComparisons } from "@/lib/local-comparisons";
import { comparison, draft } from "../fixtures";

const mock = vi.hoisted(() => ({
  owner: "", change: vi.fn(), write: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: {
      onAuthStateChange(callback: typeof mock.change) {
        mock.change = callback;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      updateUser: mock.write,
    },
    rpc: async (name: string, args: {p_kind: string; p_item_id: string; p_payload: unknown}) => {
      expect(name).toBe("save_cribwise_library_item");
      const row = {user_id: mock.owner, kind: args.p_kind, item_id: args.p_item_id, payload: args.p_payload};
      return mock.write([row]);
    },
    from: () => ({
      select() { return this; }, eq() { return this; }, order() { return this; },
      range: async () => ({ data: [{ kind: "house", item_id: "oak" }, { kind: "example", item_id: "demo" }] }),
      upsert: mock.write, delete: mock.write, insert: mock.write,
    }),
  },
}));
afterEach(() => { cleanup(); mock.write.mockClear(); });

function switchTo(id: string | null) {
  mock.owner = id ?? "";
  act(() => mock.change(id ? "SIGNED_IN" : "SIGNED_OUT", id ?
    { user: { id, user_metadata: { cribwise: { name: "Private name", budget: 299, shareBudget: false } } } } : null));
}

function setup() {
  return renderHook(() => ({ account: useAccount(), demo: useFlatDemo(), library: useLibrary() }),
    { wrapper: SessionProvider }).result;
}

test("guest, account A, account B and sign-out isolate drafts, selections and demo state", async () => {
  const state = setup();
  for (const id of [null, "A", "B", null]) {
    switchTo(id);
    await waitFor(() => expect(state.current.library.ready).toBe(true));
    const { account, demo, library } = state.current;
    expect(account.profile?.userId).toBe(id);
    expect(account.pendingListing.current).toBe("");
    expect(demo.messages).toEqual([]);
    expect(demo.choice).toBeNull();
    expect(demo.budgets[0]).toBe(130);
    expect(demo.marks.example).toEqual([]);
    expect(library.comparisons).toEqual([]);
    expect(library.house).toEqual([]);
    expect(library.work.draft).toBeNull();
    act(() => {
      account.pendingListing.current = "private-url";
      library.work.setDraft({
        options: [emptyOption, { ...emptyOption, key: 1 }], title: "Private work",
        destination: "", photoLinks: ["", ""], step: 0,
      });
      demo.setBudget(180);
      demo.setChoice(2);
      demo.setMessages(["temporary"]);
      demo.toggle("example", "demo");
    });
    await act(async () => library.save(comparison));
    expect(state.current.library.comparisons).toHaveLength(1);
    expect(state.current.demo.choice).toBe(2);
  }
  expect(mock.write.mock.calls.map(([rows]) => rows[0].user_id)).toEqual(["A", "B"]);
});

test("authenticated demo controls stay local even with AI configured", async () => {
  render(<SessionProvider>
    <BudgetBoard />
    <HouseFeed where="Manchester" demoSelected feed={{mode:"sample", listings:[]}} />
    <SaveComparison publicId="demo" />
    <ComparisonInsight enabled houses={catalog.slice(0,2)} weekly={false} focus="contract" onSelect={vi.fn()} />
  </SessionProvider>);
  switchTo("A");
  await act(async () => {});
  fireEvent.click(screen.getByText("Keep budget"));
  fireEvent.click(screen.getByText("Save comparison for this visit"));
  fireEvent.click(screen.getByLabelText("Save Oak House"));
  expect(screen.getByText("Kept for this visit ✓")).toBeTruthy();
  expect(screen.getByText(/Example selections last/)).toBeTruthy();
  expect(screen.queryByLabelText(/What would you like/)).toBeNull();
  expect(mock.write).not.toHaveBeenCalled();
});

test("reject demo writes and disguised backups while allowing published saves", async () => {
  const state = setup();
  switchTo("A");
  await waitFor(() => expect(state.current.library.ready).toBe(true));
  const { library } = state.current;
  const id = crypto.randomUUID();
  await expect(library.toggle("house", {
    origin: "published_listing", id: "10100000-0000-4000-8000-000000000001",
  })).rejects.toThrow();
  await expect(library.toggle("house", { origin:"demo", id })).rejects.toThrow();
  await expect(library.toggle("tray", { origin:"published_listing", id:"oak" })).rejects.toThrow();
  const tagged = { ...comparison, options: comparison.options.map(o => ({ ...o, origin:"demo" })) };
  expect(normalizeLocalComparisons([tagged, { ...draft, origin:"demo" }])).toEqual([]);
  await expect(library.restore([tagged])).rejects.toThrow();
  await expect(library.save(tagged)).rejects.toThrow();
  expect(mock.write).not.toHaveBeenCalled();
  await act(async () => library.toggle("house", { origin:"published_listing", id }));
  expect(state.current.library.house).toEqual([id]);
  expect(mock.write).toHaveBeenCalledOnce();
});

test("public lookup only projects demos and fictional engagement cannot be counted or analyzed", () => {
  expect(getPublicComparison(comparison.id)).toBeNull();
  expect(getPublicComparison("demo")?.origin).toBe("demo");
  expect(sampleComparisons).toHaveLength(142);
  const listing = { origin:"published_listing" as const };
  for (const allow of [allowAnalytics, allowIntelligence]) {
    expect(allow([listing])).toBe(true);
    expect(allow([])).toBe(false);
    for (const item of [...examples, ...catalog, ...sampleComparisons, comparison, {}, {origin:"user_shared" as const}]) {
      expect(allow([listing, item])).toBe(false);
    }
  }
});

test("posts, demo group chat and voting reset when the account changes", async () => {
  render(<SessionProvider><GroupBoard /><CommunityFeed /></SessionProvider>);
  switchTo("A");
  await act(async () => {});
  fireEvent.change(screen.getByLabelText("Your post"), { target: { value: "Temporary question" } });
  fireEvent.submit(screen.getByLabelText("Your post").closest("form")!);
  fireEvent.change(screen.getByLabelText("Housemate message"), { target: { value: "Temporary chat" } });
  fireEvent.click(screen.getByLabelText("Send housemate message"));
  fireEvent.click(screen.getByLabelText("Vote for Oak House as Sam"));
  expect(screen.getByText("Temporary question")).toBeTruthy();
  expect(screen.getByText("Temporary chat")).toBeTruthy();
  expect(screen.getByText("4 of 4 voted")).toBeTruthy();
  expect(screen.queryByText("Private name")).toBeNull();
  switchTo("B");
  await act(async () => {});
  expect(screen.queryByText("Temporary question")).toBeNull();
  expect(screen.queryByText("Temporary chat")).toBeNull();
  expect(screen.getByText("3 of 4 voted")).toBeTruthy();
  expect(mock.write).not.toHaveBeenCalled();
});

test("a private housemate limit reveals neither the amount nor the affordability gap", () => {
  render(<SessionProvider><FlatDemoProvider hideBudget sharedBudget={81}>
    <GroupBoard />
  </FlatDemoProvider></SessionProvider>);
  const member = screen.getByText("Budget private").closest("li")!;
  expect(member.textContent).toContain("The Mill");
  expect(member.textContent).not.toContain("£81");
  expect(member.querySelector(".member-gap")).toBeNull();
  expect(member.querySelector(".member-spend")).toBeNull();
  const priya = document.querySelector("#members li:nth-child(3)")!;
  expect(priya.textContent).toContain("£8 left");
  expect(priya.querySelector(".member-spend")?.getAttribute("data-over")).toBe("false");
});
