"use client";

import { AccountFrame } from "../../account/account-frame";
import { ConfirmPassword } from "../../account/confirm-password";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase-browser";

export default function AuthReturn() {
  const router = useRouter();
  const [retry, setRetry] = useState("");
  const [recovery, setRecovery] = useState<"checking" | "ready" | null>(null);
  const [password, setPassword] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    let active = true;
    const resetting = new URLSearchParams(location.search).get("mode") === "recovery";
    if (resetting) setRecovery("checking");
    async function complete() {
      let fallback = "/signup";
      try {
        const flow = JSON.parse(sessionStorage.getItem("cribwise-oauth") ?? "{}");
        const query = typeof flow.invite === "string" && flow.invite
          ? "?invite=" + encodeURIComponent(flow.invite) : "";
        fallback = (flow.login ? "/login" : "/signup") + query;
        const hash = new URLSearchParams(location.hash.slice(1));
        if (!supabase || hash.has("error") || new URLSearchParams(location.search).has("error")) {
          throw new Error("Sign-in cancelled");
        }
        // The shared Supabase browser client processes the OAuth fragment on startup.
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;
        if (error || !data.session) throw new Error("No session");
        sessionStorage.removeItem("cribwise-oauth");
        if (resetting) {
          setRecovery("ready");
          return;
        }
        router.replace(query ? "/groups" + query : flow.login ? "/groups?private=1" : "/onboarding");
      } catch {
        if (active) setRetry(fallback);
      }
    }
    void complete();
    return () => { active = false; };
  }, [router]);
  async function updatePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || pending || password.length < 8) return;
    setStatus("");
    if (new FormData(event.currentTarget).get("confirmPassword") !== password) {
      setMismatch(true);
      return;
    }
    setPending(true);
    const { error } = await supabase.auth.updateUser({ password });
    setPending(false);
    if (error) setStatus(error.message);
    else {
      setStatus("Password updated.");
      setTimeout(() => router.replace("/profile"), 800);
    }
  }
  if (recovery && retry) return (
    <AccountFrame>
      <div className="signup-heading" role="alert">
        <h1 id="signup-title">We couldn’t verify this link</h1>
        <p>Return to log in and choose “Forgot password?” to request a new link.</p>
      </div>
      <Link className="signup-recovery" href="/login">Back to log in</Link>
    </AccountFrame>
  );
  if (!retry && recovery !== "ready") return (
    <AccountFrame><h1 id="signup-title" role="status">{recovery ? "Checking your reset link…" : "Just a moment…"}</h1></AccountFrame>
  );
  if (recovery === "ready") return (
    <AccountFrame>
      <div className="signup-heading">
        <h1 id="signup-title">Choose a new password</h1>
        <p>Use at least 8 characters.</p>
      </div>
      <form method="post" onInput={() => setMismatch(false)} onSubmit={updatePassword} aria-busy={pending}>
        <div className="signup-password">
          <label htmlFor="account-password">New password</label>
          <input id="account-password" type={visible ? "text" : "password"} minLength={8}
            autoComplete="new-password" placeholder="Enter your new password"
            value={password} onChange={e=>setPassword(e.target.value)} required />
          <button type="button" aria-controls="account-password" aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>
        </div>
        <ConfirmPassword mismatch={mismatch} />
        <button type="submit" disabled={pending || password.length<8}>
          {pending ? "Updating…" : "Update password"}
        </button>
      </form>
      {status && <p role="status">{status}</p>}
    </AccountFrame>
  );
  return <section className="content">
    <h1>Sign-in didn’t finish</h1>
    <p>Try the provider again or continue with email.</p>
    <Link className="button" href={retry}>Back to Kribwise</Link>
  </section>;
}
