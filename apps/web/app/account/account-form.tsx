"use client";

import { ConfirmPassword } from "./confirm-password";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useLibrary } from "../library";
import { supabase } from "../../lib/supabase-browser";

const providers = { google: "Google", apple: "Apple", facebook: "Facebook" };
type Provider = keyof typeof providers;

export function GuestWarning() {
  const { signedIn, comparisons, house, tray, work } = useLibrary();
  if (signedIn || !(work.draft || comparisons.length || house.length || tray.length)) return null;
  return <p role="status">Signing in ends your guest session. Your current comparisons and selections won’t transfer. <Link href={work.draft ? "/create" : "/my-comparisons"}>Return to comparisons</Link></p>;
}

export function AccountForm({ login, destination, children }: { login: boolean; destination: string; children?: ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Provider | "email" | null>(null);
  const [contributorRole, setContributorRole] = useState<"renter" | "landlord" | "agent">("renter");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const [mismatch, setMismatch] = useState(false);
  const [visible, setVisible] = useState(false);
  const [enabled, setEnabled] = useState<Partial<Record<Provider, boolean>> | null>(null);
  const [recovery, setRecovery] = useState(false);
  const [recoverySent, setRecoverySent] = useState("");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    fetch(new URL("/auth/v1/settings", url), {
      headers: { apikey: key }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error("Provider settings unavailable");
      const data = await response.json();
      setEnabled(data.external ?? {});
    }).catch(() => setEnabled({})).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, []);

  const choices = Object.keys(providers) as Provider[];
  const displayed = choices.filter(provider => (login && provider !== "google") || enabled?.[provider]);

  async function connect(provider: Provider) {
    if (!supabase || busy || !enabled?.[provider]) return;
    setError("");
    setBusy(provider);
    try {
      const invite = new URL(destination, location.origin).searchParams.get("invite");
      sessionStorage.setItem("cribwise-oauth", JSON.stringify({ login, invite, contributorRole }));
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: window.location.origin + "/auth/return",
        },
      });
      if (error) {
        sessionStorage.removeItem("cribwise-oauth");
        setError(error.message);
      }
    } catch {
      sessionStorage.removeItem("cribwise-oauth");
      setError(`Couldn’t connect to ${providers[provider]}. Please try again.`);
    } finally {
      setBusy(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email")).trim();
    setError("");
    const confirmPassword = fields.get("confirmPassword");
    if (!login && !recovery && (!confirmPassword || confirmPassword !== fields.get("password"))) {
      setMismatch(true);
      event.currentTarget.querySelector<HTMLInputElement>("#confirm-password")?.focus();
      return;
    }
    setBusy("email");
    try {
      if (recovery) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/auth/return?mode=recovery",
        });
        if (error) setError(error.message);
        else setRecoverySent(email);
        return;
      }
      const credentials = { email, password: String(fields.get("password")) };
      const { data, error } = login
        ? await supabase.auth.signInWithPassword(credentials)
        : await supabase.auth.signUp({
            ...credentials,
            options: {
              emailRedirectTo: window.location.origin + destination,
              data: { cribwise_contributor_role: contributorRole },
            },
          });
      if (error) setError(error.message);
      else if (data.session) {
        if (!login) {
          const { data: savedRole, error: roleError } = await supabase.rpc("cribwise_set_contributor_role", {
            p_role: contributorRole, p_expected_account: data.session.user.id,
          });
          if (roleError || savedRole !== contributorRole) {
            setError("Account created, but your community role could not be confirmed. Log in and contact support before posting.");
            return;
          }
        }
        router.replace(destination);
      }
      else if (!login) setConfirmation(email);
      else setError("Login didn’t complete. Please try again.");
    } catch {
      setError("Couldn’t reach Kribwise. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (confirmation) return (
    <>
      {children}
      <div className="signup-confirm" role="status">
        <h2>Check your inbox</h2>
        <p>Look for a confirmation link at <strong>{confirmation}</strong> to finish signing up.</p>
        <button type="button" onClick={() => setConfirmation("")}>Use another email</button>
      </div>
    </>
  );

  if (recoverySent) return (
    <div className="signup-confirm" role="status">
      <h1 id="signup-title">Check your inbox</h1>
      <p>If an account exists for <strong>{recoverySent}</strong>, a password reset link is on its way.</p>
      <button type="button" onClick={() => { setRecovery(false); setRecoverySent(""); }}>Back to log in</button>
    </div>
  );

  return (
    <>
      {recovery ? (
        <div className="signup-heading" aria-live="polite">
          <h1 id="signup-title">Forgot your password?</h1>
          <p>Enter your account email and we’ll send you a reset link.</p>
        </div>
      ) : children}
      <form onInput={() => setMismatch(false)} onSubmit={submit} method="post" aria-busy={busy !== null}>
        {!login && !recovery && (
          <label className="signup-role">Community role
            <select disabled={!!busy} name="contributorRole" value={contributorRole}
              onChange={event => setContributorRole(event.target.value as "renter" | "landlord" | "agent")}>
              <option value="renter">Renter or resident</option>
              <option value="landlord">Landlord</option>
              <option value="agent">Property agent</option>
            </select>
          </label>
        )}
        {!recovery && displayed.length > 0 && <div className="provider-buttons">
          {displayed.map(provider =>
            <button key={provider} type="button" disabled={!!busy || !enabled?.[provider]} onClick={() => connect(provider)}>
              <ProviderIcon provider={provider} />
              <span>
                {busy === provider ? "Connecting…" : providers[provider]}
                {!enabled?.[provider] && <small>{supabase && !enabled ? "Checking…" : "Unavailable"}</small>}
              </span>
            </button>
          )}
        </div>}
        {!recovery && displayed.length > 0 && <div className="signup-or">or use email</div>}
        <label>Email address
          <input name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        </label>
        {!recovery && (
          <div className="signup-password">
            <div className="password-label-row">
              <label htmlFor="account-password">Password</label>
              {login && (
                <button type="button" className="password-recovery" disabled={!!busy} onClick={() => { setError(""); setVisible(false); setRecovery(true); }}>
                  Forgot password?
                </button>
              )}
            </div>
            <input id="account-password" name="password" type={visible ? "text" : "password"} autoComplete={login ? "current-password" : "new-password"}
              minLength={login ? undefined : 8} placeholder={login ? "Enter your password" : "At least 8 characters"} required />
            <button type="button" aria-controls="account-password" aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>
          </div>
        )}
        {!login && !recovery && <ConfirmPassword mismatch={mismatch} />}
        <button type="submit" disabled={!supabase || !!busy}>
          {busy === "email"
            ? (recovery ? "Sending reset…" : login ? "Logging in…" : "Creating account…")
            : recovery ? "Send reset link" : login ? "Log in" : "Create account"}
        </button>
        {error && <p role="alert">{error}</p>}
        {!supabase && <p role="status">Authentication is unavailable in this preview. <Link href="/onboarding">Preview onboarding</Link></p>}
        {recovery && (
          <button type="button" className="signup-recovery" disabled={!!busy}
            onClick={() => { setError(""); setRecovery(false); }}>
            Back to log in
          </button>
        )}
      </form>
    </>
  );
}

function ProviderIcon({ provider }: { provider: Provider }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      {provider === "facebook" && <>
        <circle cx="12" cy="12" r="12" fill="#0866ff" />
        <path fill="white" d="M14 24v-9h3l.5-3.5H14V9c0-1.1.4-1.7 1.8-1.7H18V4.2c-.7-.1-1.7-.2-2.8-.2C12 4 10 5.9 10 9v2.5H7V15h3v9a12 12 0 0 0 4 0Z" />
      </>}
      {provider === "google" && <>
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.1-4.1 1.1-3.1 0-5.8-2-6.8-5H1.1v3.1C3.1 21.3 7.2 24 12 24Z" />
        <path fill="#FBBC05" d="M5.2 14.2a7.4 7.4 0 0 1 0-4.4V6.7H1.1a12 12 0 0 0 0 10.6Z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8L20.1 3A12 12 0 0 0 1.1 6.7l4.1 3.1c1-3 3.7-5 6.8-5Z" />
      </>}
      {provider === "apple" && <path fill="currentColor" d="M16.9.6c.1 1.4-.5 2.8-1.4 3.8-.9 1-2.2 1.7-3.6 1.6-.2-1.4.5-2.8 1.3-3.7.9-1 2.4-1.7 3.7-1.7ZM21 8.2c-3.9 2.3-3.2 7.2.5 8.7-.5 1.5-1.1 2.7-2 4-1.1 1.4-2.1 2.7-3.7 2.6-1.4 0-2.1-.9-3.8-.9s-2.4.9-3.8.9c-1.5.1-2.6-1.3-3.7-2.7C1.4 16.3.7 10.2 4 7.4c1.2-1 2.5-1.5 3.9-1.5 1.5 0 3.1 1 4.1 1 1 0 2.9-1.2 4.7-1.1 1.7.1 3.3.8 4.3 2.4Z" />}
    </svg>
  );
}
