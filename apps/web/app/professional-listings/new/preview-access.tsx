"use client";

import { useSearchParams } from "next/navigation";
import { useDrafts } from "../drafts";
import Link from "next/link";
import { useAccount } from "../../account-session";
import { useExperience } from "../../account/role";
import { ListingPreview } from "./listing-preview";

export function ListingPreviewRoute() {
  const params = useSearchParams();
  return <ListingPreviewAccess id={params.get("draft")}/>;
}

export function ListingPreviewAccess({id}: {id?:string|null}) {
  const store = useDrafts();
  const { profile } = useAccount();
  const role = useExperience();
  if (!profile || role === "pending") return <p role="status">Loading your workspace…</p>;
  if (!profile.userId) return <p className="cw-wrap">Sign in to preview listing preparation. <Link href="/login">Log in</Link></p>;
  if (role === "unavailable" || role === "expired" || role === "denied") return <p className="cw-wrap" role="alert">Your professional workspace is unavailable. Reload or sign in again.</p>;
  if (role !== "landlord" && role !== "agent") return <p className="cw-wrap">This preview is for landlord and agent accounts.</p>;
  const draft = store?.items.find(item=>item.id===id);
  if (id!=null && !draft) return <p className="cw-wrap" role="status">Draft unavailable. <Link href="/">Return to dashboard</Link></p>;
  return <ListingPreview key={profile.userId + ":" + role + ":" + id} draft={draft} />;
}
