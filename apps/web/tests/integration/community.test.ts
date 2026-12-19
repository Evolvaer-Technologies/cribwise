import { test, expect } from "vitest";
import { http, HttpResponse } from "msw";
import { createClient } from "@supabase/supabase-js";
import { server } from "../setup";
import { communityRepository } from "@/lib/community";

const url = "https://community.invalid";
const rpc = url + "/rest/v1/rpc/cribwise_community_";
const user = "00000000-0000-4000-8000-000000000101";
const groupId = "00000000-0000-4000-8000-000000000102";
const client = createClient(url, "public-test", {
  auth: { persistSession: false, autoRefreshToken: false },
});

test("the Supabase transport binds mutations to the active account and selected room", async () => {
  const incoming: unknown[] = [];
  server.use(
    http.post(rpc + "write", async ({ request }) => {
      incoming.push(await request.json());
      return HttpResponse.json(groupId);
    }),
  );
  const repo = communityRepository(client, user);
  const action = {
    op: "create",
    body: "My question",
    draft: false,
    anonymous: true,
    category: "Deposits",
  } as const;
  expect(await repo.write(action, groupId)).toBe(groupId);
  expect(incoming).toEqual([{ p_action: { ...action, groupId, expectedUser: user } }]);
});
test("public reads use a projection and reject leaked or malformed fields", async () => {
  const incoming: unknown[] = [];
  server.use(
    http.post(rpc + "read", async ({ request }) => {
      incoming.push(await request.json());
      return HttpResponse.json({ moderator: false, more: false, items: [], author_id: user });
    }),
  );
  await expect(communityRepository(client, null).list({ tab: "Latest" })).rejects.toThrow();
  expect(incoming).toEqual([{ p_query: { tab: "Latest", limit: 20 } }]);
});
