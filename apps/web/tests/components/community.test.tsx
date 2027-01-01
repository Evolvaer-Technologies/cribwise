// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Experience } from "@/app/account/role";
import { PersistentFeed } from "@/app/community/persistent-feed";
import { communityRepository } from "@/lib/community";
import { supabase } from "@/lib/supabase-browser";

const { rpc, groups, session } = vi.hoisted(() => ({
  rpc: vi.fn(),
  groups: vi.fn(),
  session: { userId: null as string | null },
}));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: { rpc, from: () => ({ select: () => ({ order: groups }) }) },
}));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: session }) }));
const id = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const at = "2026-01-02T00:00:00+00:00";
const item = {
  id,
  author: "Anonymous",
  contributorRole: "landlord",
  body: "Real question",
  postId: null,
  parentId: null,
  revision: 1,
  createdAt: at,
  updatedAt: at,
  mine: false,
  photos: false,
  category: "General",
  state: "published",
  liked: false,
  saved: false,
  likes: 3,
  replies: 0,
};
const page = (items: unknown[], more = false) => ({
  data: { items, more, moderator: false },
  error: null,
});
function request<T>(response: T) {
  return Object.assign(Promise.resolve(response), { abortSignal: () => Promise.resolve(response) });
}
beforeEach(() => {
  session.userId = id;
  groups.mockResolvedValue({ data: [{ id: second, name: "Household" }] });
  rpc.mockImplementation(() => request(page([item])));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("structured expense observations are sent with optional fields", async () => {
  const user = userEvent.setup();
  rpc.mockImplementation((name) => request(name.endsWith("write") ? { data: id } : page([])));
  render(<PersistentFeed />);
  await user.type(screen.getByLabelText("Your post"), "Monthly household costs");
  await user.click(screen.getByRole("button", { name: "More options" }));
  await user.click(screen.getByText("Add an observation"));
  await user.selectOptions(screen.getByLabelText("Contribution type"), "Household expense report");
  await user.type(screen.getByLabelText("Billing period"), "Monthly");
  await user.type(screen.getByLabelText("Household size"), "3");
  await user.selectOptions(screen.getByLabelText("Amount type"), "estimated");
  await user.type(screen.getByLabelText("Additional contribution context"), "Includes internet");
  await user.click(screen.getByRole("button", { name: "Add structured observation" }));
  const form = screen.getByLabelText("Your post").closest("form")!;
  await user.click(form.querySelector<HTMLButtonElement>(".cw-pill.blue")!);
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write", {
    p_action: expect.objectContaining({
      op: "create",
      structured: expect.objectContaining({
        category: "Household expense report",
        expense: expect.objectContaining({
          billingPeriod: "Monthly",
          householdSize: 3,
          amountKind: "estimated",
        }),
      }),
    }),
  });
});

test("unresolved property references are submitted as private associations", async () => {
  const user = userEvent.setup();
  rpc.mockImplementation((name) => request(name.endsWith("write") ? { data: id } : page([])));
  render(<PersistentFeed />);
  await user.type(screen.getByLabelText("Your post"), "A private imported property");
  await user.click(screen.getByRole("button", { name: "More options" }));
  await user.click(screen.getByText("Tag a property"));
  await user.type(screen.getByLabelText("Unresolved property reference"), "Imported address");
  await user.click(screen.getByRole("button", { name: "Confirm association" }));
  const form = screen.getByLabelText("Your post").closest("form")!;
  await user.click(form.querySelector<HTMLButtonElement>(".cw-pill.blue")!);
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write", {
    p_action: expect.objectContaining({
      op: "create",
      propertyTag: {
        confirmed: true,
        audience: "private",
        unresolved: "Imported address",
        level: "building",
      },
    }),
  });
});

test("guest reads only the live feed, with no demo rows or persistence controls", async () => {
  session.userId = null;
  render(<PersistentFeed />);
  expect(await screen.findByText(item.body)).toBeTruthy();
  expect(screen.getByText("Landlord")).toBeTruthy();
  expect(screen.queryByLabelText("Your post")).toBeNull();
  expect(screen.queryByText(/Simulated posts/)).toBeNull();
  expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login");
  expect(groups).not.toHaveBeenCalled();
  await expect(
    communityRepository(supabase!, null).write({ op: "like", id, enabled: true }),
  ).rejects.toThrow();
  expect(rpc.mock.calls.every(([name]) => name === "cribwise_community_read")).toBe(true);
});

test("draft survives remount and publishing reuses the saved ID and revision", async () => {
  const user = userEvent.setup();
  let stored: { body: string; state: string; mine: boolean } | undefined;
  rpc.mockImplementation((name, { p_action: a, p_query: q }) => {
    if (name === "cribwise_community_write") {
      if (a.op === "create")
        stored = { ...item, mine: true, body: a.body, state: a.draft ? "draft" : "published" };
      if (a.op === "publish") stored = { ...stored!, state: "published" };
      return request({ data: id });
    }
    return request(
      page(stored && (stored.state === "published" || q.tab === "My posts") ? [stored] : []),
    );
  });
  const view = render(<PersistentFeed />);
  await user.type(screen.getByLabelText("Your post"), "Persist this");
  await user.click(screen.getByRole("button", { name: "More options" }));
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByText("Persist this")).toBeTruthy();
  view.unmount();
  render(<PersistentFeed />);
  await user.click(screen.getByRole("button", { name: "My posts" }));
  await user.click(await screen.findByRole("button", { name: "Publish" }));
  await waitFor(() => expect(screen.getByText("General · published")).toBeTruthy());
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write", {
    p_action: expect.objectContaining({ op: "publish", expectedUser: id, id, revision: 1 }),
  });
});

test("room changes discard unsent private text and bind writes to the selected group", async () => {
  const user = userEvent.setup();
  rpc.mockImplementation((name) => request(name.endsWith("write") ? { data: id } : page([])));
  render(<PersistentFeed />);
  await user.click(await screen.findByRole("button", { name: "Household" }));
  expect(screen.getByText(/Only current members of Household/)).toBeTruthy();
  await user.type(screen.getByLabelText("Your post"), "group only");
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal("confirm", confirm);
  await user.click(screen.getByRole("button", { name: "Everyone" }));
  expect((screen.getByLabelText("Your post") as HTMLTextAreaElement).value).toBe("group only");
  expect(screen.getByRole("button", { name: "Household" }).getAttribute("aria-pressed")).toBe("true");
  await user.click(screen.getByRole("button", { name: "Everyone" }));
  expect((screen.getByLabelText("Your post") as HTMLTextAreaElement).value).toBe("");
  await user.click(screen.getByRole("button", { name: "Household" }));
  await user.type(screen.getByLabelText("Your post"), "private");
  await user.click(
    screen.getByLabelText("Your post").closest("form")!.querySelector<HTMLButtonElement>(".blue")!,
  );
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write", {
    p_action: expect.objectContaining({ groupId: second, body: "private" }),
  });
});

test("popular pages use the server timestamp, score and ID and preserve earlier entries", async () => {
  const user = userEvent.setup();
  rpc.mockImplementation((_, { p_query: q }) =>
    request(q.cursor ? page([{ ...item, id: second, body: "Next page" }]) : page([item], true)),
  );
  render(<PersistentFeed />);
  await user.click(screen.getByRole("button", { name: "Popular" }));
  await user.click(await screen.findByRole("button", { name: "Load more" }));
  expect(await screen.findByText("Next page")).toBeTruthy();
  expect(screen.getByText(item.body)).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith("cribwise_community_read", {
    p_query: expect.objectContaining({ cursor: { at, id, score: 3 } }),
  });
});

test("access failures never fall back to simulated posts", async () => {
  rpc.mockImplementation(() => request({ data: null, error: { message: "private failure" } }));
  render(<PersistentFeed />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText(/private failure|Simulated posts/)).toBeNull();
});

test("dictation appends editable text without publishing and stops when switching discussions", async () => {
  const user = userEvent.setup();
  const speech = {
    start: vi.fn(), stop: vi.fn(), abort: vi.fn(),
    onresult: vi.fn(), onend: vi.fn(), onerror: vi.fn(),
  };
  vi.stubGlobal("SpeechRecognition", function () { return speech; });
  vi.stubGlobal("confirm", vi.fn().mockReturnValueOnce(false).mockReturnValue(true));
  render(<PersistentFeed />);
  const field = screen.getByLabelText("Your post") as HTMLTextAreaElement;
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  await user.type(field, "How");
  const mic = screen.getByRole("button", { name: "Dictate post" });
  await user.click(mic);
  expect(speech.start).not.toHaveBeenCalled();
  await user.click(mic);
  expect(speech.start).toHaveBeenCalledOnce();
  expect(field.readOnly).toBe(true);
  expect(field.closest("form")!.querySelector(".blue")!.hasAttribute("disabled")).toBe(true);
  await user.click(screen.getByRole("button", { name: "Stop dictation" }));
  expect(speech.stop).toHaveBeenCalledOnce();
  act(() => {
    speech.onresult({ results: [[{ transcript: "quiet is it?" }]] });
    speech.onend();
  });
  expect(field.value).toBe("How quiet is it?");
  await user.click(screen.getByRole("button", { name: "Undo dictation" }));
  expect(field.value).toBe("How");
  await user.click(mic);
  act(() => {
    speech.onresult({ results: [[{ transcript: "quiet is it?" }]] });
    speech.onend();
  });
  await user.type(field, " Today");
  expect(screen.queryByRole("button", { name: "Undo dictation" })).toBeNull();
  expect(field.readOnly).toBe(false);
  expect(rpc.mock.calls.some(([name]) => name.endsWith("write"))).toBe(false);
  await user.click(mic);
  act(() => speech.onerror());
  expect(field.readOnly).toBe(false);
  expect(field.value).toBe("How quiet is it? Today");
  await user.click(mic);
  await user.click(screen.getByRole("button", { name: "Household" }));
  expect(speech.abort).toHaveBeenCalledOnce();
  act(() => speech.onresult({ results: [[{ transcript: "late" }]] }));
  expect((screen.getByLabelText("Your post") as HTMLTextAreaElement).value).toBe("");
});

test("unsupported dictation leaves the composer usable", async () => {
  const user = userEvent.setup();
  render(<PersistentFeed />);
  await user.click(screen.getByRole("button", { name: "Dictate post" }));
  expect(screen.getByText(/Dictation is unavailable/)).toBeTruthy();
  await user.type(screen.getByLabelText("Your post"), "Typed");
  expect((screen.getByLabelText("Your post") as HTMLTextAreaElement).value).toBe("Typed");
});

test("a public reply keeps its text on collapse and targets the original post", async () => {
  rpc.mockImplementation((name, { p_query }) =>
    request(name === "cribwise_community_write" ? { data: second, error: null }
      : page(p_query.tab === "Thread" ? [] : [item])));
  const user = userEvent.setup();
  render(<PersistentFeed />);
  const toggle = await screen.findByRole("button", { name: "Reply · 0 replies" });
  await user.click(toggle);
  expect(screen.getByText("Anonymous reply · Public")).toBeTruthy();
  await user.type(screen.getByLabelText("Your answer"), "Try a viewing");
  await user.click(toggle);
  await user.click(toggle);
  await user.click(screen.getByRole("button", { name: "Reply" }));
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write", {
    p_action: expect.objectContaining({ postId: id, body: "Try a viewing", anonymous: true, draft: false }),
  });
});

test("clearing an empty group search keeps the saved tab, audience and unsent text", async () => {
  const user = userEvent.setup();
  rpc.mockImplementation((_, { p_query }) => request(page(p_query.search ? [] : [item])));
  render(<PersistentFeed />);
  await user.click(await screen.findByRole("button", { name: "Household" }));
  await user.type(screen.getByLabelText("Your post"), "private draft");
  await user.click(screen.getByRole("button", { name: "Saved" }));
  await user.type(screen.getByLabelText("Search posts"), "missing");
  await user.click(await screen.findByRole("button", { name: "Clear search and topic" }));
  expect(await screen.findByText(item.body)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Saved" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Household" }).getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByLabelText("Your post") as HTMLTextAreaElement).value).toBe("private draft");
  expect(rpc.mock.calls.every(([name]) => name === "cribwise_community_read")).toBe(true);
});

test("live retry replaces the failure with the empty feed and focuses the composer", async () => {
  const user = userEvent.setup();
  rpc.mockImplementation(() => request({ data: null, error: { message: "private" } }));
  render(<PersistentFeed />);
  const retry = await screen.findByRole("button", { name: "Retry" });
  rpc.mockImplementation(() => request(page([])));
  await user.click(retry);
  await user.click(await screen.findByRole("button", { name: "Start a discussion" }));
  expect(document.activeElement).toBe(screen.getByLabelText("Your post"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("thread navigation uses only loaded published parents and keeps IDs out of the conversation", async () => {
  const user = userEvent.setup();
  const parent = { ...item, id: second, postId: id, author: "Renter", body: "Check the windows" };
  const nested = { ...parent, id: "00000000-0000-4000-8000-000000000003", parentId: second, body: "Thanks" };
  const other = { ...nested, id: "00000000-0000-4000-8000-000000000004", parentId: "00000000-0000-4000-8000-000000000005" };
  rpc.mockImplementation((_, { p_query }) =>
    request(page(p_query.tab === "Thread" ? [parent, nested, other] : [{ ...item, replies: 3 }])));
  render(<PersistentFeed />);
  await user.click(await screen.findByRole("button", { name: "3 replies" }));
  await user.click(await screen.findByRole("button", { name: "Reply to Renter" }));
  expect(document.activeElement).toBe(screen.getByText(parent.body).closest("article"));
  expect(screen.getByText("Reply to a comment")).toBeTruthy();
  expect(screen.queryByText(/00000000/)).toBeNull();
  expect(rpc.mock.calls.every(([name]) => name === "cribwise_community_read")).toBe(true);
});

test("alias previews show role verification without looking up other accounts", async () => {
  session.userId = null;
  rpc.mockImplementation(() => request(page([
    item, { ...item, id: second, author: "Renter Maple", contributorRole: "agent", contributorVerified: true },
  ])));
  const user = userEvent.setup();
  render(<PersistentFeed />);
  const preview = await screen.findByRole("button", { name: "Renter Maple" });
  expect(screen.queryByRole("button", { name: /Anonymous/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "My impact" })).toBeNull();
  await user.click(preview);
  expect(screen.getByText("Agent · Verified role")).toBeTruthy();
  expect(screen.getByText(/Role checks/)).toBeTruthy();
  await user.click(preview);
  expect(preview.getAttribute("aria-expanded")).toBe("false");
  expect(rpc.mock.calls.every(([, args]) => args.p_query.tab === "Latest")).toBe(true);
});

test("impact is requested privately on demand and cleared when the account changes", async () => {
  const user = userEvent.setup();
  const counts = { useful_reactions: 12, accepted_observations: 3, user_reported_usefulness: 7,
    missing_information_answered: 0, updated_at: at };
  rpc.mockImplementation((_, { p_query }) => request(p_query.tab === "Impact" ?
    { data: counts, error: null } : page([item])));
  const view = render(<PersistentFeed />);
  await screen.findByText(item.body);
  expect(rpc.mock.calls.some(([, args]) => args.p_query.tab === "Impact")).toBe(false);
  await user.click(screen.getByRole("button", { name: "My impact" }));
  expect(await screen.findByText("Only visible to you")).toBeTruthy();
  expect(screen.getByText("Helpful reactions").nextElementSibling?.textContent).toBe("12");
  expect(screen.getByText("Accepted observations").nextElementSibling?.textContent).toBe("3");
  expect(screen.getByText("Positive usefulness reports").nextElementSibling?.textContent).toBe("7");
  expect(rpc).toHaveBeenCalledWith("cribwise_community_read", { p_query: { tab: "Impact" } });
  session.userId = second;
  view.rerender(<PersistentFeed />);
  expect(screen.queryByText("Helpful reactions")).toBeNull();
  expect(screen.getByRole("button", { name: "My impact" }).getAttribute("aria-expanded")).toBe("false");
  await user.click(await screen.findByRole("button", { name: "Household" }));
  expect(screen.queryByRole("button", { name: "My impact" })).toBeNull();
});

test("invalid impact data stays unavailable until a valid zero response", async () => {
  const user = userEvent.setup();
  let ready = false;
  rpc.mockImplementation((_, { p_query }) => request(p_query.tab === "Impact" ?
    { data: ready ? { useful_reactions: 0, accepted_observations: 0, user_reported_usefulness: 0,
      missing_information_answered: 0, updated_at: at } : {}, error: null } : page([item])));
  render(<PersistentFeed />);
  await user.click(screen.getByRole("button", { name: "My impact" }));
  expect(await screen.findByText(/Impact unavailable/)).toBeTruthy();
  expect(screen.queryByText("Helpful reactions")).toBeNull();
  ready = true;
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No impact recorded yet.")).toBeTruthy();
});

test.each([true, false])("report submission with confirmed response %s", async confirmed => {
  const user = userEvent.setup();
  rpc.mockImplementation((name) => request(name === "cribwise_community_write"
    ? confirmed ? {data: id, error: null} : {data: null, error: {message: "internal detail"}}
    : page([item])));
  render(<PersistentFeed />);
  const trigger = await screen.findByRole("button", { name: "Report post" });
  const dialog = trigger.parentElement!.querySelector("dialog")!;
  dialog.showModal = () => { dialog.open = true; };
  await user.click(trigger);
  await user.selectOptions(screen.getByLabelText("Report category"), "personal_information");
  const reason = screen.getByLabelText("Reason for review");
  await user.type(reason, "  ");
  const submit = screen.getByRole("button", { name: "Submit report" }) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  await user.type(reason, "Address exposed");
  await user.dblClick(submit);
  await waitFor(() => expect(dialog.textContent).toContain(confirmed ? "Report submitted" : "Report unconfirmed"));
  const writes = rpc.mock.calls.filter(([name]) => name === "cribwise_community_write");
  expect(writes).toHaveLength(1);
  expect(writes[0][1].p_action).toMatchObject({
    op:"report", id, category:"personal_information", reason:"Address exposed", expectedUser:session.userId,
  });
  expect(screen.queryByText(/internal detail/)).toBeNull();
});

test("guests cannot report or use moderation controls", async () => {
  session.userId = null;
  rpc.mockImplementation(() => request({ data: { ...page([item]).data, moderator: true }, error:null }));
  render(<PersistentFeed />);
  await screen.findByText(item.body);
  expect(screen.queryByRole("button", { name: /Report post|Moderation|Hide|Remove/ })).toBeNull();
});

test("switching accounts clears the room and draft before the next memberships load", async () => {
  groups.mockResolvedValueOnce({ data: [{ id: second, name: "Private flat 72" }] });
  const user = userEvent.setup();
  rpc.mockImplementation(name => request(name.endsWith("write") ? { data: id } : page([])));
  const view = render(<PersistentFeed />);
  await user.click(await screen.findByRole("button", { name: "Private flat 72" }));
  await user.type(screen.getByLabelText("Your post"), "Room draft");
  const pending = Promise.withResolvers<{data: {id:string;name:string}[]}>();
  groups.mockReturnValueOnce(pending.promise);
  session.userId = second;
  view.rerender(<PersistentFeed />);
  expect(screen.queryAllByText(/Private flat 72/)).toHaveLength(0);
  const input = screen.getByLabelText("Your post") as HTMLTextAreaElement;
  expect(input.value).toBe("");
  await act(async () => pending.resolve({ data: [{ id, name: "New room" }] }));
  expect(await screen.findByRole("button", {name:"New room"})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Everyone"}).getAttribute("aria-pressed")).toBe("true");
  await user.type(input, "New public post");
  await user.click(input.form!.querySelector<HTMLButtonElement>(".blue")!);
  expect(rpc).toHaveBeenCalledWith("cribwise_community_write", {
    p_action: expect.objectContaining({ expectedUser: second, groupId: undefined, body: "New public post" }),
  });
});

test("leaving the renter role clears private room content even for the same account", async () => {
  groups.mockResolvedValueOnce({ data: [{ id: second, name: "Private flat 72" }] });
  const user = userEvent.setup();
  const feed = (role: "renter" | "agent") =>
    <Experience.Provider value={role}><PersistentFeed /></Experience.Provider>;
  const view = render(feed("renter"));
  await user.click(await screen.findByRole("button", { name: "Private flat 72" }));
  await user.type(screen.getByLabelText("Your post"), "Private draft");
  view.rerender(feed("agent"));
  expect(screen.queryAllByText(/Private flat 72/)).toHaveLength(0);
  expect((screen.getByLabelText("Your post") as HTMLTextAreaElement).value).toBe("");
  view.rerender(feed("renter"));
  expect((await screen.findByRole("button", {name:"Everyone"})).getAttribute("aria-pressed")).toBe("true");
});
