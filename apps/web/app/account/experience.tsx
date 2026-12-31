"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";
import { Experience, useExperience, type Role } from "./role";
import { contributorProfile } from "../profile/contributor-role";
import { ProfessionalHome } from "./professional-home";

// Presentation only. The account-specific RPC supplies the recorded role, not proof of ownership.
export function ExperienceProvider({ children }: { children: ReactNode }) {
  const { profile } = useAccount();
  const account = profile?.userId;
  const path = usePathname();
  const authenticating = ["/auth/return", "/signup", "/login"].includes(path);
  const [result, setResult] = useState<{ account: string; role: Role | "unavailable" }>();
  useEffect(() => {
    const client = supabase;
    if (!account || authenticating || !client) return;
    let current = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const read = async () => {
      let role: Role | "unavailable" = "unavailable";
      try {
        const response = await client.rpc("cribwise_contributor_profile").abortSignal(controller.signal);
        if (!response.error) role = contributorProfile(response.data)?.role ?? "unavailable";
      } catch { /* Keep role-dependent actions unavailable. */ }
      clearTimeout(timeout);
      if (current && account) setResult({ account, role });
    };
    void read();
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [account, authenticating]);
  const role = !profile && supabase ? "pending" : !account ? "renter" :
    result?.account === account ? result.role : "pending";
  return <Experience.Provider value={role}>{children}</Experience.Provider>;
}

export function ExperiencePage({ children }: { children: ReactNode }) {
  const role = useExperience();
  const { profile } = useAccount();
  const path = usePathname();
  const router = useRouter();
  const professional = role === "landlord" || role === "agent";
  useEffect(() => {
    if (professional && path === "/groups") router.replace("/");
  }, [professional, path, router]);
  if (path === "/profile" && role === "pending") return <p role="status">Loading profile…</p>;
  if (!["/", "/groups", "/onboarding", "/community"].includes(path)) return children;
  if (!profile && path === "/") return children;
  if (role === "pending") return <p role="status">Loading Kribwise…</p>;
  if (role === "unavailable") return <div className="cw-wrap">
    <p role="alert">We couldn’t load your account role.</p>
    <button className="cw-pill blue" onClick={() => location.reload()}>Try again</button>
  </div>;
  if (professional) {
    if (path === "/groups") return <p role="status">Opening your homepage…</p>;
    if (path === "/" || path === "/onboarding") return <ProfessionalHome role={role} setup={path === "/onboarding"} />;
  }
  return children;
}
