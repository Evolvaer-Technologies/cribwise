"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { DraftProvider } from "../professional-listings/drafts";
import { StudioSelection } from "../pulse-studio/selection";
import { usePathname, useRouter } from "next/navigation";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";
import { Experience, RefreshContributor, useExperience, type Role } from "./role";
import Link from "next/link";
import { ProfessionalHome } from "./professional-home";
import { readContributor, type AccessFailure } from "./contributor-reader";
import type { DashboardData } from "./claim-panel";

const Dashboard = createContext<DashboardData | null>(null);

export function useProfessionalDashboard() { return useContext(Dashboard); }

// Presentation only. The account-specific RPC supplies the recorded role, not proof of ownership.
export function ExperienceProvider({ children }: { children: ReactNode }) {
  const { profile } = useAccount();
  const account = profile?.userId;
  const path = usePathname();
  const authenticating = ["/auth/return", "/signup", "/login"].includes(path);

  const [result, setResult] = useState<{ account: string; role: Role | AccessFailure; dashboard: DashboardData | null }>();
  const [selection,select]=useState<string>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!account || authenticating) { setResult(undefined); return; }
    let current = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    void readContributor(account, controller.signal)
      .catch(() => ({ role: "unavailable" as const, dashboard: null }))
      .then(response => {
        if (current) setResult({ account, ...response });
      }).finally(() => clearTimeout(timeout));
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [account, authenticating, revision]);
  const role = !profile && supabase ? "pending" : !account ? "renter" :
    result?.account === account ? result.role : "pending";
  return <Experience.Provider value={role}>
    <RefreshContributor.Provider value={() => setRevision(value => value + 1)}>
      <StudioSelection.Provider value={{id:selection,select}}>
      <Dashboard.Provider value={result?.account === account ? result?.dashboard ?? null : null}>
        {process.env.NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED === "true" && account && (role==="landlord" || role==="agent")
          ? <DraftProvider key={account+":"+role}>{children}</DraftProvider> : children}
      </Dashboard.Provider>
      </StudioSelection.Provider>
    </RefreshContributor.Provider>
  </Experience.Provider>;
}

export function ExperiencePage({ children, passports }: { children: ReactNode; passports: boolean }) {
  const role = useExperience();
  const dashboard = useContext(Dashboard);
  const { profile } = useAccount();
  const path = usePathname();
  const router = useRouter();
  const professional = role === "landlord" || role === "agent";
  useEffect(() => {
    if (professional && path === "/groups") router.replace("/");
  }, [professional, path, router]);
  if (path === "/profile" && role === "pending") return <p role="status">Loading profile…</p>;
  if (!["/", "/groups", "/onboarding", "/community", "/profile"].includes(path)) return children;
  if (role === "expired" || role === "denied") return <div className="cw-wrap">
    <p role="alert">{role === "expired" ? "Your session has expired. Sign in again." :
      "You don’t have access to this workspace."}</p>
    {role === "expired" ? <Link className="cw-pill blue" href="/login">Sign in again</Link> :
      <Link className="cw-pill blue" href="/houses">Browse homes</Link>}
  </div>;
  if (path === "/profile") return children;
  if (!profile && path === "/") return children;
  if (role === "pending") return <p role="status">Loading Kribwise…</p>;
  if (role === "unavailable") return <div className="cw-wrap">
    <p role="alert">We couldn’t load your account role.</p>
    <button className="cw-pill blue" onClick={() => location.reload()}>Try again</button>
  </div>;
  if (professional) {
    if (path === "/groups") return <p role="status">Opening your homepage…</p>;
    if (dashboard && (path === "/" || path === "/onboarding")) return <ProfessionalHome key={profile?.userId + role} passports={passports} dashboard={dashboard} role={role} setup={path === "/onboarding"} />;
  }
  return children;
}
