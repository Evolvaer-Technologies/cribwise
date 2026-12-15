"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase-browser";

const destination = "/groups?private=1";

export function SignupForm() {
  const router = useRouter();
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");

  async function google() {
    if (!supabase || busy) return;
    setError("");
    setBusy("google");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin + destination },
      });
      if (error) setError(error.message);
    } catch {
      setError("Couldn’t connect to Google. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function signup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email")).trim();
    setError("");
    setBusy("email");
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: String(fields.get("password")),
        options: { emailRedirectTo: window.location.origin + destination },
      });
      if (error) setError(error.message);
      else if (data.session) router.replace(destination);
      else setConfirmation(email);
    } catch {
      setError("Couldn’t reach Cribwise. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (confirmation) return (
    <div className="signup-confirm" role="status">
      <h2>Check your inbox</h2>
      <p>Look for a confirmation link at <strong>{confirmation}</strong> to finish signing up.</p>
      <button type="button" onClick={() => setConfirmation("")}>Use another email</button>
    </div>
  );

  return (
    <form onSubmit={signup} method="post" aria-busy={busy !== null}>
      <button type="button" disabled={!supabase || !!busy} onClick={google}>
        {busy === "google" ? "Connecting…" : "Continue with Google"}
      </button>
      <div className="signup-or">or</div>
      <label>University email
        <input name="email" type="email" autoComplete="email" placeholder="you@university.ac.uk" required />
      </label>
      <label>Password
        <input name="password" type="password" autoComplete="new-password" minLength={8} placeholder="At least 8 characters" required />
      </label>
      <button type="submit" disabled={!supabase || !!busy}>
        {busy === "email" ? "Creating account…" : "Create account"}
      </button>
      {error && <p role="alert">{error}</p>}
      {supabase ? <p>You may need to confirm your email before signing in.</p> :
        <p role="status">Account creation is unavailable in this preview. <Link href="/compare">Explore the demo</Link></p>}
    </form>
  );
}
