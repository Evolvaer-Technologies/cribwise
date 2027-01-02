"use client";

import { AccountFrame } from "../../account/account-frame";
import { ConfirmPassword } from "../../account/confirm-password";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase-browser";

export default function AuthReturn() {
  const router = useRouter();
  const [cancelled, setCancelled] = useState(false);
  const [retry, setRetry] = useState("");
  const [recovery, setRecovery] = useState<"checking" | "ready" | null>(null);
  const [password, setPassword] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [roleFailure, setRoleFailure] = useState(false);
  useEffect(() => {
    let active = true;
    const resetting = new URLSearchParams(location.search).get("mode") === "recovery";
    if (resetting) setRecovery("checking");
    async function complete() {
      let fallback = "/signup";
      try {
        const flow = resetting ? null : JSON.parse(sessionStorage.getItem("cribwise-oauth") ?? "null");
        const query = typeof flow?.invite === "string" && flow.invite
          ? "?invite=" + encodeURIComponent(flow.invite) : "";
        const resumeSetup = flow?.login === true && flow.resumeSetup === true && !query;
        fallback = resumeSetup ? "/login?mode=onboarding" : (flow?.login ? "/login" : "/signup") + query;
        const hash = new URLSearchParams(location.hash.slice(1));
        const reason = hash.get("error") ?? new URLSearchParams(location.search).get("error");
        if (!supabase || reason !== null) {
          setCancelled(reason === "access_denied" || reason === "cancelled");
          throw new Error("Sign-in cancelled");
        }
        // The shared Supabase browser client processes the OAuth fragment on startup.
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;
        if (error || !data.session) throw new Error("No session");
        if (resetting) {
          sessionStorage.removeItem("cribwise-oauth");
          sessionStorage.removeItem("cribwise-contributor-role");
          setRecovery("ready");
          return;
        }
        if (!flow || typeof flow !== "object" || typeof flow.login !== "boolean" ||
          (!flow.login && !["renter", "landlord", "agent"].includes(flow.contributorRole))) {
          setRoleFailure(true);
          throw new Error("Signup details unavailable");
        }
        if (!flow.login) {
          setRoleFailure(true);
          const account = data.session.user?.id;
          if (typeof account !== "string" || !account) throw new Error("Account unavailable");
          const { data: savedRole, error: roleError } = await supabase.rpc("cribwise_set_contributor_role", {
            p_role: flow.contributorRole, p_expected_account: account,
          });
          if (!active) return;
          if (roleError || savedRole !== flow.contributorRole) {
            throw new Error("Community role unavailable");
          }
          setRoleFailure(false);
        }
        sessionStorage.removeItem("cribwise-oauth");
        sessionStorage.removeItem("cribwise-contributor-role");
        const invited = query && (flow.login || flow.contributorRole === "renter");
        router.replace(invited ? "/groups" + query : flow.login && !resumeSetup ? "/groups?private=1" : "/onboarding");
      } catch {
        if (active) {
          sessionStorage.removeItem("cribwise-oauth");
          sessionStorage.removeItem("cribwise-contributor-role");
          setRetry(fallback);
        }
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
  return <AccountFrame>
    <div className="signup-heading" role="alert">
      <h1 id="signup-title">{cancelled ? "Sign-in cancelled" : "Sign-in didn’t finish"}</h1>
      <p>{roleFailure ? "Your community role could not be confirmed. Please contact support before posting." :
        "Try the provider again or continue with email."}</p>
    </div>
    <Link className="signup-recovery" href={retry}>{retry.startsWith("/login") ? "Back to log in" : "Back to sign up"}</Link>
  </AccountFrame>;
}
