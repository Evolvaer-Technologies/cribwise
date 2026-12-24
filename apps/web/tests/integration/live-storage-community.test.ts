import { afterAll, describe, expect, test } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.KW_LIVE_SUPABASE_URL;
const key = process.env.KW_LIVE_SUPABASE_PUBLISHABLE_KEY;
const email = process.env.KW_LIVE_TEST_EMAIL;
const password = process.env.KW_LIVE_TEST_PASSWORD;
const secondEmail = process.env.KW_LIVE_TEST_SECOND_EMAIL;
const secondPassword = process.env.KW_LIVE_TEST_SECOND_PASSWORD;

if (!url || !key || !email || !password)
    throw new Error("Live Storage tests require KW_LIVE staging URL, key, email and password");

const bucket = "community-property-photos";
const objectKey = `storage-verification/${crypto.randomUUID()}.png`;
const png = Buffer.from("89504e470d0a1a0a", "hex");

describe("live community Storage staging", () => {
    let owner: SupabaseClient;
    let second: SupabaseClient | null = null;

    test("owner controls a synthetic private attachment", async () => {
        owner = createClient(url!, key!, { auth: { persistSession: false } });
        const login = await owner.auth.signInWithPassword({ email: email!, password: password! });
        expect(login.error).toBeNull();

        try {
            const uploaded = await owner.storage.from(bucket).upload(objectKey, png, {
                contentType: "image/png",
                upsert: false,
            });
            expect(uploaded.error).toBeNull();

            const downloaded = await owner.storage.from(bucket).download(objectKey);
            expect(downloaded.error).toBeNull();
            expect(downloaded.data).toBeInstanceOf(Blob);

            if (secondEmail && secondPassword) {
                second = createClient(url!, key!, { auth: { persistSession: false } });
                const secondLogin = await second.auth.signInWithPassword({
                    email: secondEmail,
                    password: secondPassword,
                });
                expect(secondLogin.error).toBeNull();
                const denied = await second.storage.from(bucket).download(objectKey);
                expect(denied.error).not.toBeNull();
            }
        } finally {
            await owner.storage.from(bucket).remove([objectKey]);
        }
    });

    test("anonymous visitors cannot upload or read private attachments", async () => {
        const anonymous = createClient(url!, key!, { auth: { persistSession: false } });
        const deniedRead = await anonymous.storage.from(bucket).download(objectKey);
        expect(deniedRead.error).not.toBeNull();

        const deniedUpload = await anonymous.storage.from(bucket).upload(
            `storage-verification/anonymous-${crypto.randomUUID()}.png`,
            png,
            { contentType: "image/png", upsert: false },
        );
        expect(deniedUpload.error).not.toBeNull();
    });

    afterAll(async () => {
        await second?.auth.signOut();
        await owner?.auth.signOut();
    });
});
