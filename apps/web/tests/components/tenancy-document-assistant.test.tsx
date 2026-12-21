// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TenancyDocumentAssistant } from "@/app/intelligence/tenancy-document-assistant";

const mocks = vi.hoisted(() => ({
  session: { user: { id: "user-1" }, access_token: "token-1" } as
    | { user: { id: string }; access_token: string }
    | null,
  listener: null as null | ((event: string, session: {
    user: { id: string };
    access_token: string;
  } | null) => void),
  from: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
}));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
    },
    from: mocks.from,
  },
}));

const first = {
  id: "00000000-0000-4000-8000-000000000001",
  filename: "account-one.txt",
  clauses: [],
  expires_at: "2030-01-08T00:00:00.000Z",
};
const second = {
  id: "00000000-0000-4000-8000-000000000002",
  filename: "account-two.txt",
  clauses: [],
  expires_at: "2030-01-08T00:00:00.000Z",
};

beforeEach(() => {
  mocks.session = { user: { id: "user-1" }, access_token: "token-1" };
  mocks.listener = null;
  mocks.getSession.mockImplementation(async () => ({
    data: { session: mocks.session }, error: null,
  }));
  mocks.onAuthStateChange.mockImplementation((listener) => {
    mocks.listener = listener;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  mocks.from.mockImplementation(() => {
    let userId = "";
    const query = {
      select: () => query,
      eq: (_field: string, value: string) => {
        userId = value;
        return query;
      },
      order: async () => ({ data: userId === "user-1" ? [first] : [second], error: null }),
    };
    return query;
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("clears one account's document list before loading another account", async () => {
  render(<TenancyDocumentAssistant />);
  expect(await screen.findByRole("heading", { name: "account-one.txt" })).toBeTruthy();

  await act(async () => {
    mocks.session = { user: { id: "user-2" }, access_token: "token-2" };
    mocks.listener?.("SIGNED_IN", mocks.session);
  });

  expect(await screen.findByRole("heading", { name: "account-two.txt" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "account-one.txt" })).toBeNull();
});
