"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RetryListings() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button type="button" className="cw-pill blue" disabled={pending}
    onClick={() => start(() => router.refresh())}>
    {pending ? "Retrying…" : "Retry listings"}
  </button>;
}
