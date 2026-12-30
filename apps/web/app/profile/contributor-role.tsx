"use client";

import { useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase-browser";

const roles = ["renter", "landlord", "agent"] as const;
type Role = typeof roles[number];
type RoleRequest = { requestedRole: Role; status: "pending" | "approved" | "rejected" };
export type ContributorProfile = {
  role: Role;
  verificationStatus: "unverified" | "pending" | "verified" | "rejected" | "revoked";
  roleRequest: RoleRequest | null;
};

function isRole(value: unknown): value is Role {
  return typeof value === "string" && roles.some(role => role === value);
}

function isVerificationStatus(value: unknown): value is ContributorProfile["verificationStatus"] {
  return value === "unverified" || value === "pending" || value === "verified" ||
    value === "rejected" || value === "revoked";
}

function isRoleRequest(value: unknown): value is RoleRequest {
  return !!value && typeof value === "object" && "requestedRole" in value && "status" in value &&
    isRole(value.requestedRole) && (value.status === "pending" || value.status === "approved" || value.status === "rejected");
}

export function contributorProfile(value: unknown): ContributorProfile | undefined {
  if (!value || typeof value !== "object" || !("role" in value) ||
      !("verificationStatus" in value) || !("roleRequest" in value) ||
      !isRole(value.role) || !isVerificationStatus(value.verificationStatus) ||
      (value.roleRequest !== null && !isRoleRequest(value.roleRequest))) return;
  return { role: value.role, verificationStatus: value.verificationStatus, roleRequest: value.roleRequest };
}

export function ContributorRole({ account, profile, onChange }: {
  account: string; profile: ContributorProfile; onChange: (profile: ContributorProfile) => void;
}) {
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = profile.roleRequest?.status === "pending";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!supabase) {
      setStatus("Role changes are temporarily unavailable.");
      return;
    }
    if (!isRole(role) || role === profile.role) {
      setStatus("Choose a different role.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const { data, error } = await supabase.rpc("cribwise_request_contributor_role", {
        p_role: role, p_expected_account: account, p_expected_role: profile.role,
      });
      const result = contributorProfile(data);
      if (error || !result) throw new Error("Role request unavailable");
      onChange(result);
      setRole("");
      setStatus("Request submitted for staff review.");
    } catch {
      setStatus("Unable to submit the request. Refresh your profile and try again.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="profile-verification" aria-labelledby="contributor-role-title">
    <h2 id="contributor-role-title">Community role</h2>
    <p>Current role: <strong>{profile.role}</strong>. This label appears on your contributions, including anonymous posts; it is not verification.</p>
    <p>Changes require staff review. If approved, identity verification and listing authority must be reviewed again.
      Your current role will also appear on past contributions.</p>
    {profile.roleRequest && <p>Most recent request: {profile.roleRequest.requestedRole} — {profile.roleRequest.status}.</p>}
    {!pending && <form onSubmit={submit}>
      <label>Requested role
        <select required value={role} onChange={event => setRole(event.target.value)}>
          <option value="">Select a role</option>
          {roles.filter(item => item !== profile.role).map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <button type="submit" className="cw-pill blue" disabled={busy}>Request role change</button>
    </form>}
    <p role="status">{status}</p>
  </section>;
}
