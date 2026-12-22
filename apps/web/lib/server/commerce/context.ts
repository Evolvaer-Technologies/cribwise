import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@evolvaer/contracts";

export async function commerceUser(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return null;
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: `Bearer ${token}` },
      fetch: (input, init) => fetch(input, {
        ...init,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
      }),
    },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.id || data.user.is_anonymous) return null;
  return { client, user: data.user };
}

const credentials = {
  store:"KRIBWISE_STORE_RPC_TOKEN",
  api:"KRIBWISE_API_RPC_TOKEN",
  partner:"KRIBWISE_PARTNER_RPC_TOKEN",
  payment:"KRIBWISE_PAYMENT_RPC_TOKEN",
} as const;

export function commerceServiceClient(scope:keyof typeof credentials): SupabaseClient<Database> | null {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const token=process.env[credentials[scope]];
  if(!url || !key || !token) return null;
  // Supabase verifies the token and enforces the database role. Never fall back to a privileged key.
  return createClient<Database>(url,key,{
    accessToken:async()=>token,
    global:{fetch:(input,init)=>fetch(input,{
      ...init,redirect:"error",cache:"no-store",
      signal:AbortSignal.any([...(init?.signal?[init.signal]:[]),AbortSignal.timeout(8000)]),
    })},
  });
}
