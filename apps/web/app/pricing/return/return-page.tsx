"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "../../../lib/supabase-browser";
import { useAccount } from "../../account-session";

const purchase = z.object({
  id: z.uuid(),
  status: z.enum([
    "pending", "checkout_pending", "paid", "partially_refunded", "refunded", "failed", "cancelled",
  ]),
  amountMinor: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export function CheckoutReturn() {
  const search = useSearchParams();
  const { profile } = useAccount();
  const purchaseId = search.get("purchase");
  const [message, setMessage] = useState("Checking payment confirmation…");

  useEffect(() => {
    let active = true;
    async function check() {
      if (!purchaseId || !z.uuid().safeParse(purchaseId).success || !profile?.userId || !supabase) {
        setMessage("Sign in to view this purchase status, or return to plans.");
        return;
      }
      const { data, error } = await supabase.rpc("get_cribwise_purchase_status", {
        p_purchase_id: purchaseId,
      });
      if (!active) return;
      const parsed = purchase.safeParse(data);
      if (error || !parsed.success) {
        setMessage("Purchase status is unavailable. Access is only enabled after provider confirmation.");
      } else if (parsed.data.status === "paid" || parsed.data.status === "partially_refunded") {
        setMessage("Payment confirmed. Your eligible access is now active.");
      } else if (parsed.data.status === "failed" || parsed.data.status === "cancelled" ||
        parsed.data.status === "refunded") {
        setMessage("This purchase was not completed. No paid access was activated.");
      } else {
        setMessage("Payment confirmation is pending. This page does not activate access; refresh shortly.");
      }
    }
    void check();
    return () => { active = false; };
  }, [profile?.userId, purchaseId]);

  return <main className="pricing-page">
    <p className="pricing-kicker">Purchase status</p>
    <h1>Checkout update</h1>
    <p role="status">{message}</p>
    <Link href="/pricing">Back to plans</Link>
  </main>;
}
