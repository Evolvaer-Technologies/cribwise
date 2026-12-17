// Inspect public provider settings only. Never print API keys or OAuth state.
const { NEXT_PUBLIC_SUPABASE_URL: origin, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: apikey } = process.env;

async function checkApple() {
  if (!origin || !apikey) throw new Error("Set the two public Supabase variables in apps/web/.env.local.");
  const callback = new URL("/auth/v1/callback", origin);
  console.log("Apple web domain", callback.hostname);
  console.log("Apple return URL", callback.href);

  const settings = await fetch(new URL("/auth/v1/settings", origin), {
    headers: { apikey }, signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!settings.ok) throw new Error(`Supabase settings returned HTTP ${settings.status}.`);
  const config = await settings.json();
  if (!config.external?.apple) throw new Error("Apple is disabled in Supabase Authentication → Providers.");
  if (config.disable_signup) throw new Error("Apple is enabled, but Supabase blocks new sign-ups.");
  console.log("Apple is enabled and new sign-ups are allowed. Test a real Apple login to verify the credentials and redirects.");
}

checkApple().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
