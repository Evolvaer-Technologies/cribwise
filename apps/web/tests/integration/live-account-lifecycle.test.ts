import { afterAll, describe, expect, test } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.KW_LIVE_SUPABASE_URL;
const key = process.env.KW_LIVE_SUPABASE_PUBLISHABLE_KEY;
const email = process.env.KW_LIVE_TEST_EMAIL;
const password = process.env.KW_LIVE_TEST_PASSWORD;
if (!url || !key || !email || !password) throw new Error("Live account tests require KW_LIVE staging credentials");

describe("live account lifecycle", () => {
  let client: SupabaseClient;

  test("password recovery is accepted by the live provider", async () => {
    client = createClient(url!, key!, { auth: { persistSession: false } });
    const { error } = await client.auth.resetPasswordForEmail(email!, {
      redirectTo: "https://example.com/auth/return?mode=recovery",
    });
    expect(error).toBeNull();
  });

  test("deletion confirmation rejects mismatches and supports cancel", async () => {
    client = createClient(url!, key!, { auth: { persistSession: false } });
    const login = await client.auth.signInWithPassword({ email: email!, password: password! });
    expect(login.error).toBeNull();
    expect(login.data.session).not.toBeNull();

    const mismatch = await client.rpc("request_cribwise_account_deletion", {
      p_confirm_email: "not-the-live-account@example.invalid",
    });
    expect(mismatch.error?.message).toContain("Confirmation email does not match");

    const requested = await client.rpc("request_cribwise_account_deletion", {
      p_confirm_email: email!,
    });
    try {
      expect(requested.error).toBeNull();
      expect(requested.data).toBe(login.data.user?.id);
    } finally {
      const cancelled = await client.rpc("cancel_cribwise_account_deletion");
      expect(cancelled.error).toBeNull();
    }
  });

  afterAll(async () => {
    await client?.auth.signOut();
  });
});
