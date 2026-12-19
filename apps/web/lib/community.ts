import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { preference, space, slug, type SpaceChange } from "./community-spaces";
import { topics } from "./community-topics";

export const categories = ["General", ...topics];
export const tabs = ["Latest", "Popular", "Unanswered", "My posts", "Saved", "Moderation"] as const;
type Tab = (typeof tabs)[number] | "Thread";
export type Query = {
  tab: Tab;
  space?: string;
  following?: boolean;
  descendants?: boolean;
  groupId?: string;
  id?: string;
  category?: string;
  search?: string;
};
const stamp = z.iso.datetime({ offset: true });
const entry = z.strictObject({
  space: slug.nullish(),
  spaceName: z.string().max(90).nullish(),
  id: z.uuid(),
  postId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  category: z.enum(categories),
  author: z.string().max(50),
  mine: z.boolean(),
  body: z.string().max(1200),
  createdAt: stamp,
  updatedAt: stamp,
  revision: z.int().positive(),
  state: z.enum(["draft", "published", "hidden"]),
  photos: z.boolean(),
  liked: z.boolean(),
  saved: z.boolean(),
  likes: z.int().nonnegative(),
  replies: z.int().nonnegative(),
});
export type Entry = z.infer<typeof entry>;
const page = z.strictObject({
  items: z.array(entry).max(40),
  more: z.boolean(),
  moderator: z.boolean(),
});
const history = z.array(
  z.strictObject({ revision: z.int(), state: z.string(), body: z.string(), changed_at: stamp }),
);
export type Revision = z.infer<typeof history>[number];
export type Action =
  | {
      op: "create";
      space?: string;
      body: string;
      category?: string;
      draft: boolean;
      anonymous: boolean;
      postId?: string;
      parentId?: string;
      images?: string[];
    }
  | { op: "edit"; id: string; revision: number; body: string }
  | { op: "publish" | "delete" | "hide" | "restore" | "remove"; id: string; revision: number }
  | { op: "like" | "bookmark"; id: string; enabled: boolean };

export function communityRepository(client: SupabaseClient, userId: string | null) {
  async function read(query: object, signal?: AbortSignal) {
    const call = client.rpc("cribwise_community_read", { p_query: query });
    const { data, error } = await (signal ? call.abortSignal(signal) : call);
    if (error) throw Error("Community unavailable");
    return data;
  }
  return {
    async directory(signal?: AbortSignal) {
      return space.array().parse(await read({ tab: "Directory" }, signal));
    },
    async changeSpace(target: string, change: SpaceChange) {
      if (!userId) throw Error("Sign in required");
      const { data, error } = await client.rpc("cribwise_community_preference", {
        p_change: {
          expectedUser: userId,
          space: slug.parse(target),
          field: change.field,
          value: change.value,
        },
      });
      if (error) throw Error("Could not save preferences");
      return preference.parse(data);
    },
    async list(query: Query, after?: Entry, signal?: AbortSignal) {
      const cursor = after
        ? { id: after.id, at: after.createdAt, score: query.tab === "Popular" ? after.likes : 0 }
        : undefined;
      return page.parse(await read({ ...query, cursor, limit: 20 }, signal));
    },
    async groups() {
      if (!userId) return [];
      const { data, error } = await client.from("cribwise_groups").select("id,name").order("name");
      if (error) throw Error("Groups unavailable");
      return z.array(z.object({ id: z.uuid(), name: z.string() })).parse(data);
    },
    async history(id: string, groupId?: string, before?: number) {
      return history.parse(await read({ tab: "History", id, groupId, cursor: { score: before } }));
    },
    async photos(id: string, groupId?: string) {
      return z
        .array(
          z
            .string()
            .max(180000)
            .regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/),
        )
        .max(4)
        .parse(await read({ tab: "Photos", id, groupId }));
    },
    async write(action: Action, groupId?: string) {
      if (!userId) throw Error("Sign in required");
      const { data, error } = await client.rpc("cribwise_community_write", {
        p_action: { ...action, groupId, expectedUser: userId },
      });
      if (error) throw Error("Community change unconfirmed");
      return z.uuid().parse(data);
    },
  };
}
export type CommunityRepository = ReturnType<typeof communityRepository>;
