// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { act, renderHook, waitFor, cleanup } from "@testing-library/react";
import { LibraryProvider, useLibrary } from "@/app/library";
import { groupOptionFromLocal } from "@/app/groups/groups-client";
import { normalizeLocalComparisons } from "@/lib/local-comparisons";
import { adaptLegacy } from "@/lib/legacy-property";
import { comparison } from "../fixtures";

const db = vi.hoisted(() => ({ owner: "00000000-0000-4000-8000-000000000001", rows: [] as unknown[] }));
vi.mock("@/lib/supabase-browser", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: db.owner } } }) },
    rpc: async (name: string, args: {p_kind: string; p_item_id: string; p_payload: unknown}) => {
      expect(name).toBe("save_cribwise_library_item");
      const row = {user_id: db.owner, kind: args.p_kind, item_id: args.p_item_id, payload: args.p_payload};
      db.rows.push(row);
      return { error: null };
    },
    from: (table: string) => {
      if (table !== "cribwise_library") throw Error("Unexpected table");
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        order() {
          return this;
        },
        range: async () => ({ data: db.rows }),
        upsert: async (rows: unknown[]) => {
          db.rows.push(...rows);
          return { error: null };
        },
      };
    },
  },
}));
test("saved edits survive export and restore as new copies without changing a shared snapshot", async () => {
  const { result } = renderHook(() => useLibrary(), {
    wrapper: ({ children }) => <LibraryProvider owner={db.owner}>{children}</LibraryProvider>,
  });
  try {
    await waitFor(() => expect(result.current.ready).toBe(true));
    const edited = structuredClone(comparison);
    edited.options[0].weeklyRent = 159.25;
    edited.options[0].concerns = "Original concern";
    const groupId = crypto.randomUUID();
    const snapshot = {
      id: "historic",
      group_id: groupId,
      option_a: groupOptionFromLocal(edited.options[0], edited.destination),
      option_b: groupOptionFromLocal(edited.options[1], edited.destination),
    };
    const group = { kind: "group", record: snapshot };
    const scope = {
      scopeId: crypto.randomUUID(),
      visibility: { scope: "group_shared", groupId },
    } as const;
    const [shared] = adaptLegacy(group, scope);
    edited.options[0].weeklyRent = 161;
    await act(async () => result.current.save(edited));
    const personal = {
      scopeId: crypto.randomUUID(),
      visibility: { scope: "private", ownerId: db.owner },
    } as const;
    const [saved] = adaptLegacy({ kind: "library", record: db.rows[0] }, personal);
    expect(saved.offer?.rent).toMatchObject({ value: { amount: 161 } });
    const backup = JSON.parse(
      JSON.stringify({
        format: "cribwise-comparisons-v1",
        origin: "user_private",
        comparisons: await result.current.forExport(),
      }),
    );
    expect(adaptLegacy({ kind: "backup", record: backup }, personal)[0].identifier).toEqual(
      saved.identifier,
    );
    await act(async () => result.current.restore(normalizeLocalComparisons(backup.comparisons)));
    const [restored] = adaptLegacy({ kind: "library", record: db.rows[1] }, personal);
    expect(restored.legacy.id).not.toBe(saved.legacy.id);
    expect(restored.original).toEqual(saved.original);
    expect(shared.original).toEqual(snapshot.option_a);
    expect(shared.offer?.rent).toMatchObject({ value: { amount: 159.25 } });
    expect(shared.origin).toBe("user_shared");
    expect(() => adaptLegacy(group, personal)).toThrow();
    expect(() =>
      adaptLegacy(group, {
        ...scope,
        visibility: { scope: "group_shared", groupId: crypto.randomUUID() },
      }),
    ).toThrow();
  } finally {
    cleanup();
  }
});
