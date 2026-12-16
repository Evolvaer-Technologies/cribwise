"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase-browser";

export default function AuthReturn() {
  const router = useRouter();
  const [retry, setRetry] = useState("");
  useEffect(() => {
    let active = true;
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
        router.replace(query ? "/groups" + query : flow.login ? "/groups?private=1" : "/onboarding");
      } catch {
        if (active) setRetry(fallback);
      }
    }
    void complete();
    return () => { active = false; };
  }, [router]);
  return <section className="content">
    {retry ? <>
      <h1>Sign-in didn’t finish</h1>
      <p>Try the provider again or continue with email.</p>
      <Link className="button" href={retry}>Back to Kribwise</Link>
    </> : <p role="status">Finishing sign-in…</p>}
  </section>;
}
