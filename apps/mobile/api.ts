import { nativeServices } from "./native-services";
import { fetch as nativeFetch } from "expo/fetch";
import { assistantRequest, assistantResponse, EntityIdSchema, PropertyPassportSchema } from "@evolvaer/contracts";
import { catalogue } from "@evolvaer/client/homes";
import { communityRepository } from "@evolvaer/client/community";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export function settings(origin?: string, url?: string, key?: string) {
  try {
    if (!origin || !url || !key || !/^sb_publishable_[\w-]+$/.test(key)) return null;
    for (const value of [origin,url]) {
      const parsed = new URL(value);
      if (parsed.protocol !== "https:" || parsed.origin !== value) return null;
    }
    return { origin, url, key };
  } catch { return null; }
}
export type Config = NonNullable<ReturnType<typeof settings>>;

export async function timedFetch(input: RequestInfo | URL, options: RequestInit = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, 18000);
  if (options.signal?.aborted) cancel();
  options.signal?.addEventListener("abort", cancel);
  try {
    const response = await nativeFetch(input, {
      ...options, signal: controller.signal, redirect: "error", credentials: "omit",
    });
    if (response.redirected) throw Error("Unexpected redirect");
    const max = 2_000_000;
    if (Number(response.headers.get("content-length")) > max) throw Error("Response too large");
    const reader = response.body?.getReader();
    if (!reader) return response;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (controller.signal.aborted) throw Error("Cancelled");
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error("Response too large");
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new Response(size ? bytes : null, { status: response.status, headers: response.headers });
  } catch {
    cancel();
    throw Error("Network unavailable");
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

export function authClient(config: Config) {
  return createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: timedFetch },
  });
}

// Each private client is pinned to the identity that created its screen.
export async function bearer(auth: SupabaseClient, owner: string) {
  const { data: { session }, error } = await auth.auth.getSession();
  if (error || !session || session.user.id !== owner || session.user.is_anonymous)
    throw Error("Session ended");
  return session.access_token;
}

export function parseAnswer(text: string) {
  if (text.length > 512000) throw Error("Oversized answer");
  for (const block of text.split(/\r?\n\r?\n/)) {
    if (block.startsWith("event: error")) break;
    const match = /^event: result\r?\ndata: (.+)$/.exec(block);
    if (match) return assistantResponse.parse(JSON.parse(match[1]));
  }
  throw Error("No supported answer");
}

export function services(config: Config, auth: SupabaseClient, owner: string) {
  const token = () => bearer(auth, owner);
  const client = createClient(config.url, config.key, {
    accessToken: token, db: { retry: false }, global: { fetch: timedFetch },
  });
  const community = communityRepository(client, owner);
  return {
    community,
    native: nativeServices(client, owner, config.origin, token, timedFetch),
    async homes(signal: AbortSignal) {
      const response = await timedFetch(config.origin + "/api/mobile/homes", { signal });
      if (!response.ok) throw Error("Unavailable");
      return catalogue.parse(await response.json());
    },
    async passport(id: string, signal: AbortSignal) {
      const property = EntityIdSchema.parse(id);
      const response = await timedFetch(config.origin + "/api/properties/" + property + "?section=passport", { signal });
      if (!response.ok) throw Error("Unavailable");
      const data = PropertyPassportSchema.parse(await response.json());
      if (data.identity.id !== property) throw Error("Property mismatch");
      return data;
    },
    async createGroup(name: string) {
      const { error } = await client.from("cribwise_groups").insert({
        name: z.string().trim().min(2).max(60).parse(name), owner_id: owner,
      });
      if (error) throw Error("Group not confirmed");
    },
    async ask(question: string, allowAI: boolean, propertyId: string | undefined, signal: AbortSignal) {
      const body = assistantRequest.parse({
        tool: "explain_housing", question, context: { propertyId }, allowAI,
      });
      const response = await timedFetch(config.origin + "/api/assistant", {
        method: "POST", signal, headers: {
          Authorization: "Bearer " + await token(), "Content-Type": "application/json",
        }, body: JSON.stringify(body),
      });
      if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream"))
        throw Error("Unavailable");
      const answer = parseAnswer(await response.text());
      if ((answer.context.propertyId ?? undefined) !== propertyId) throw Error("Context mismatch");
      return answer;
    },
  };
}
export type Services = ReturnType<typeof services>;
