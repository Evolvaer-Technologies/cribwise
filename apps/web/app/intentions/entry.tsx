"use client";

import Link from "next/link";
import { useAccount } from "../account-session";
import { useExperience } from "../account/role";

export const preview = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_INTENT_PREVIEW === "fixture";
export const realIntentEnabled = process.env.NEXT_PUBLIC_INTENT_REAL === "fixture";

export function IntentLink({ label = "Housing intentions", close }: { label?: string; close?: () => void }) {
  return preview ? <RenterLink label={label} close={close}/> : null;
}
function RenterLink({label, close}: {label:string; close?: () => void}) {
  const {profile} = useAccount();
  const role = useExperience();
  return profile?.userId && role === "renter" ? <Link onClick={close} prefetch={false} href="/intentions">{label} →</Link> : null;
}
