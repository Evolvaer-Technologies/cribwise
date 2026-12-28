// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SpaceDirectory } from "@/app/community/space-directory";
import { ancestors, discover, space, type Space } from "@/lib/community-spaces";
import preview from "@/app/community/preview.json";

const { rpc, session } = vi.hoisted(() => ({
  rpc: vi.fn(),
  session: { userId: null as string | null },
}));
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: session }) }));
const account = "00000000-0000-4000-8000-000000000808";
const defaults = { joined: false, following: false, notifications: "off" } as const;
const records = preview.map((s) => space.parse({ ...s, ...defaults }));
let directory: Space[];

function request(data: unknown) {
  const result = { data, error: null };
  return Object.assign(Promise.resolve(result), { abortSignal: () => Promise.resolve(result) });
}
beforeEach(() => {
  session.userId = account;
  directory = structuredClone(records);
  rpc.mockImplementation((name, { p_query, p_change }) => {
    if (name === "cribwise_community_preference") {
      const row = directory.find((s) => s.slug === p_change.space)!;
      Object.assign(row, { [p_change.field]: p_change.value });
      return request({ joined: row.joined, following: row.following, notifications: row.notifications });
    }
    if (name === "cribwise_community_write") return request(account);
    return request(
      p_query.tab === "Directory" ? directory : { items: [], more: false, moderator: false },
    );
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("canonical postcode matching returns only the outward district and respects separate place types", () => {
  expect(discover(records, "m14  6AB", "").map((s) => s.slug)).toEqual(["m14"]);
  expect(discover(records, " GREATER    Manchester ", "town").map((s) => s.slug)).toEqual(["bolton"]);
  expect(discover(records, "Manchester", "neighbourhood").every((s) => s.kind === "neighbourhood")).toBe(
    true,
  );
  const district = records.find((s) => s.slug === "m14")!;
  expect(ancestors(district, records).map((s) => s.kind)).toEqual(["country", "region"]);
  expect(
    ancestors(
      records.find((s) => s.slug === "deposits")!,
      records,
    ),
  ).toEqual([]);
  expect(space.safeParse({ ...district, latitude: 53 }).success).toBe(false);
});

test("no automatic enrolment or postcode transmission while browsing as a guest", async () => {
  session.userId = null;
  const user = userEvent.setup();
  render(<SpaceDirectory route="discover" />);
  await user.type(await screen.findByRole("searchbox"), "LS6 1AA");
  expect(screen.getByRole("heading", { name: "LS6" })).toBeTruthy();
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  expect(rpc.mock.calls.map(([, args]) => args)).toEqual([{ p_query: { tab: "Directory" } }]);
});

test("independent membership and multi-area follows persist with notification settings", async () => {
  const user = userEvent.setup();
  const view = render(<SpaceDirectory route="discover" />);
  for (const name of ["Manchester", "Leeds"]) {
    const card = within((await screen.findByRole("heading", { name })).closest("article")!);
    await user.click(card.getByRole("button", { name: "Follow" }));
    await user.selectOptions(card.getByLabelText("Notifications"), "digest");
    expect(card.getByRole("button", { name: "Join" })).toBeTruthy();
  }
  expect(rpc).toHaveBeenCalledWith("cribwise_community_preference", {
    p_change: { space: "leeds", expectedUser: account, field: "notifications", value: "digest" },
  });
  view.unmount();
  render(<SpaceDirectory route="following" />);
  await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
  expect(
    screen.getAllByLabelText("Notifications").every((s) => (s as HTMLSelectElement).value === "digest"),
  ).toBe(true);
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("cribwise_community_read", {
      p_query: expect.objectContaining({ following: true }),
    }),
  );
  await user.click(screen.getAllByRole("button", { name: "Unfollow" })[0]);
  expect(screen.getAllByRole("article")).toHaveLength(1);
});

test("detail feed filters descendants and new posts explicitly target a joined space", async () => {
  const user = userEvent.setup();
  render(<SpaceDirectory route="manchester" />);
  await user.click(await screen.findByLabelText(/Include smaller/));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("cribwise_community_read", {
      p_query: expect.objectContaining({ space: "manchester", descendants: false }),
    }),
  );
  expect(screen.queryByLabelText("Your post")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Join" }));
  const field = await screen.findByLabelText("Your post");
  await user.type(field, "Any viewings?");
  await user.click(within(field.closest("form")!).getByRole("button", { name: "Post" }));
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write", {
    p_action: expect.objectContaining({ space: "manchester", body: "Any viewings?" }),
  });
  await user.click(screen.getByRole("button", { name: "Leave" }));
  expect(screen.queryByLabelText("Your post")).toBeNull();
});

test("membership filters count overlaps once and preserve the followed feed", async () => {
  const user = userEvent.setup();
  Object.assign(directory.find((s) => s.slug === "leeds")!, { joined: true, following: true });
  directory.find((s) => s.slug === "manchester")!.joined = true;
  render(<SpaceDirectory route="following" />);
  const filters = within(await screen.findByRole("group", { name: "Filter my communities" }));
  expect(filters.getByRole("button", { name: "All 2" })).toBeTruthy();
  await user.click(filters.getByRole("button", { name: "Following 1" }));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  await user.selectOptions(screen.getByLabelText("Notifications"), "digest");
  expect(directory.find((s) => s.slug === "leeds")!.notifications).toBe("digest");
  await user.click(filters.getByRole("button", { name: "Joined 2" }));
  await user.type(screen.getByLabelText("Find a community"), "Manchester");
  expect(screen.queryByRole("heading", { name: "Leeds" })).toBeNull();
  expect(screen.getByRole("link", { name: /Go to my feed/ })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getAllByRole("article")).toHaveLength(2);
});

test("an empty membership list offers discovery without inactive settings", async () => {
  render(<SpaceDirectory route="following" />);
  expect(await screen.findByRole("link", { name: "Explore areas and topics" })).toBeTruthy();
  expect(screen.queryByLabelText("Notifications")).toBeNull();
  expect(screen.queryByRole("group", { name: "Filter my communities" })).toBeNull();
});
