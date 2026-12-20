import { afterAll, describe, expect, test } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.KW_LIVE_SUPABASE_URL;
const key = process.env.KW_LIVE_SUPABASE_PUBLISHABLE_KEY;
const email = process.env.KW_LIVE_TEST_EMAIL;
const password = process.env.KW_LIVE_TEST_PASSWORD;
const propertyId = process.env.KW_LIVE_PROPERTY_ID;
if (!url || !key) throw new Error("Live property tests require KW_LIVE staging URL and key");

describe("live property and community staging", () => {
  let client: SupabaseClient;

  test("published listings are readable through the public REST surface", async () => {
    client = createClient(url!, key!, { auth: { persistSession: false } });
    const { data, error } = await client
      .from("cribwise_listings")
      .select("id,name,area,published")
      .eq("published", true)
      .limit(20);
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
  });

  test("public community reads work through the RPC surface", async () => {
    client = createClient(url!, key!, { auth: { persistSession: false } });
    const { data, error } = await client.rpc("cribwise_community_read", {
      p_query: { tab: "Latest", limit: 5 },
    });
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
  });

  test.skipIf(!email || !password || !propertyId)("authenticated property Passport reads return a bounded response", async () => {
    client = createClient(url!, key!, { auth: { persistSession: false } });
    const login = await client.auth.signInWithPassword({ email: email!, password: password! });
    expect(login.error).toBeNull();
    const { data, error } = await client.rpc("cribwise_passport", {
      p_id: propertyId,
      p_section: "passport",
      p_offset: 0,
      p_limit: 20,
      p_field: "",
      p_note: "",
    });
    expect(error).toBeNull();
    expect(data?.identity?.id).toBe(propertyId);
    expect(Array.isArray(data.offers)).toBe(true);
    // The RPC includes one lookahead offer for pagination.
    expect(data.offers.length).toBeLessThanOrEqual(21);
  });

  afterAll(async () => {
    await client?.auth.signOut();
  });
});
