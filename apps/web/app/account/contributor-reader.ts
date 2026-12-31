import { supabase } from "../../lib/supabase-browser";
import { contributorProfile } from "../profile/contributor-role";
import { claimHistory } from "./claim-summary";
import type { DashboardData } from "./claim-panel";
import type { Role } from "./role";

export type AccessFailure = "expired" | "denied" | "unavailable";
type ExperienceResult =
  | { role: "renter" | AccessFailure; dashboard: null }
  | { role: Exclude<Role, "renter">; dashboard: DashboardData };

export type ContributorReader = (account: string, signal: AbortSignal) => Promise<ExperienceResult>;

export const readContributor: ContributorReader = async (account, signal) => {
  const client = supabase;
  const unavailable = { role: "unavailable", dashboard: null } as const;
  if (!client) return unavailable;
  const expired = { role: "expired", dashboard: null } as const;
  const current = async () => (await client.auth.getSession()).data.session?.user.id === account;
  if (!await current()) return expired;
  const response = await client.rpc("cribwise_contributor_profile").abortSignal(signal);
  if (signal.aborted) return unavailable;
  if (response.status === 401 || !await current()) return expired;
  if (response.status === 403) return { role: "denied", dashboard: null };
  const contributor = !response.error && contributorProfile(response.data);
  if (!contributor) return unavailable;
  const { role, verificationStatus } = contributor;
  if (role === "renter") return { role, dashboard: null };
  const history = claimHistory(response.data);
  return { role, dashboard: { verification: verificationStatus,
    claims: history?.claims ?? null, records: history?.records ?? [] } };
};
