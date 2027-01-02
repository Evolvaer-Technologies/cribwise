"use client";

import Link from "next/link";
import { useAccount } from "../../account-session";
import { useExperience } from "../../account/role";
import { ListingPreview } from "./listing-preview";

export function ListingPreviewAccess() {
  const { profile } = useAccount();
  const role = useExperience();
  if (!profile || role === "pending") return <p role="status">Loading your workspace…</p>;
  if (!profile.userId) return <p className="cw-wrap">Sign in to preview listing preparation. <Link href="/login">Log in</Link></p>;
  if (role === "unavailable" || role === "expired" || role === "denied") return <p className="cw-wrap" role="alert">Your professional workspace is unavailable. Reload or sign in again.</p>;
  if (role !== "landlord" && role !== "agent") return <p className="cw-wrap">This preview is for landlord and agent accounts.</p>;
  return <ListingPreview key={profile.userId + ":" + role} />;
}
