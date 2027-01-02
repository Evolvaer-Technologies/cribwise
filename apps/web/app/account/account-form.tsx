"use client";

import { ConfirmPassword } from "./confirm-password";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useLibrary } from "../library";
import { supabase } from "../../lib/supabase-browser";

const providers = { google: "Google", apple: "Apple", facebook: "Facebook" };
type Provider = keyof typeof providers;

function focusHeading(node: HTMLHeadingElement | null) {
  node?.focus();
}

export function GuestWarning() {
  const { signedIn, comparisons, house, tray, work } = useLibrary();
  if (signedIn || !(work.draft || comparisons.length || house.length || tray.length)) return null;
  return <p role="status">Signing in ends your guest session. Your current comparisons and selections won’t transfer. <Link href={work.draft ? "/create" : "/my-comparisons"}>Return to comparisons</Link></p>;
}

export function AccountForm({ login, destination, children }: { login: boolean; destination: string; children?: ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Provider | "email" | null>(null);
  const [contributorRole, setContributorRole] = useState<"renter" | "landlord" | "agent">("renter");
  const target = !login && contributorRole !== "renter" ? "/onboarding" : destination;
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    if (!supabase || !confirmation || resending || cooldown) return;
    setResending(true);
    setResent(false);
    setError("");
    try {
      const result = await supabase.auth.resend({
        type: "signup", email: confirmation,
        options: { emailRedirectTo: location.origin + target },
      });
      if (result.error) throw result.error;
      setResent(true);
    } catch {
      setError("We couldn’t resend the link. Check your connection and try again in a minute.");
    } finally {
      setResending(false);
      setCooldown(60);
    }
  }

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
  const displayed = choices.filter(provider => provider !== "google" || enabled?.[provider]);

  async function connect(provider: Provider) {
    if (!supabase || busy || !enabled?.[provider]) return;
    setError("");
    setBusy(provider);
    try {
      const invite = new URL(target, location.origin).searchParams.get("invite");
      sessionStorage.setItem("cribwise-oauth", JSON.stringify({
        login, invite, contributorRole,
        resumeSetup: login && target === "/onboarding" ? true : undefined,
      }));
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
              emailRedirectTo: window.location.origin + target,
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
        router.replace(target);
      }
      else if (!login) {
        setCooldown(60);
        setConfirmation(email);
      }
      else setError("Login didn’t complete. Please try again.");
    } catch {
      setError("Couldn’t reach Kribwise. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (confirmation) return (
    <div className="signup-verify">
      <svg aria-hidden="true" viewBox="0 0 64 64" width="72" height="72" fill="none">
        <rect width="64" height="64" rx="21" fill="#304ffe" />
        <path d="M13 20h38v26H13z" fill="white" />
        <path d="m13 21 19 14 19-14" stroke="#304ffe" strokeWidth="3" />
        <circle cx="50" cy="46" r="11" fill="#ffda51" />
        <path d="m45 46 4 4 6-8" stroke="#12121b" strokeWidth="3" />
      </svg>
      <div role="status">
        <h1 id="signup-title" tabIndex={-1} ref={focusHeading}>Check your inbox</h1>
        <p>Open the confirmation link sent to <strong>{confirmation}</strong> to {target.startsWith("/groups?") ? "review your group invitation" : "set up your profile"}.</p>
        {resent && <p>New link requested. Check your inbox again.</p>}
      </div>
      <p>Can’t find it? Check your spam or junk folder.</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={resending || cooldown > 0} onClick={resend}>
        {resending ? "Sending…" : cooldown ? "Resend link in " + cooldown + "s" : "Resend link"}
      </button>
      <button type="button" disabled={resending} onClick={() => {
        setConfirmation(""); setError(""); setResent(false); setCooldown(0); setVisible(false);
      }}>Use another email</button>
      <Link href={target.startsWith("/groups?") ? target.replace("/groups?", "/login?") : "/login?mode=onboarding"}>Already verified? Log in</Link>
    </div>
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
          <label className="signup-role">Sign up as
            <select disabled={!!busy} name="contributorRole" value={contributorRole}
              onChange={event => setContributorRole(event.target.value as "renter" | "landlord" | "agent")}>
              <option value="renter">Renter or resident</option>
              <option value="landlord">Landlord</option>
              <option value="agent">Property agent</option>
            </select>
          </label>
        )}
        {!login && !recovery && contributorRole !== "renter" && <p role="status">
          {target !== destination ? "Group invitations are for renters. " : ""}
          {contributorRole === "agent" ? "Agent" : "Landlord"} setup includes listing verification and local discussions.
        </p>}
        {!recovery && displayed.length > 0 && <div className="provider-buttons">
          {displayed.map(provider =>
            <button key={provider} type="button" disabled={!!busy || !enabled?.[provider]} onClick={() => connect(provider)}>
              <ProviderIcon provider={provider} />
              <span>
                {busy === provider ? "Connecting…" : providers[provider]}
                {!enabled?.[provider] && <small>{supabase && !enabled ? "Checking…" : login ? "Unavailable" : "Coming soon"}</small>}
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
