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
  return <Status key={JSON.stringify([profile?.userId, purchaseId])} purchaseId={purchaseId} signedIn={!!profile?.userId} />;
}

function Status({ purchaseId, signedIn }: { purchaseId: string | null; signedIn: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(true);
  const [message, setMessage] = useState("Checking payment confirmation…");

  useEffect(() => {
    let active = true;
    async function check() {
      if (!purchaseId || !z.uuid().safeParse(purchaseId).success || !signedIn || !supabase) {
        setMessage(signedIn ? "Purchase status is unavailable. Check your purchase link." :
          "Sign in to view this purchase status, or return to plans.");
        return;
      }
      const { data, error } = await supabase.rpc("get_cribwise_purchase_status", {
        p_purchase_id: purchaseId,
      });
      if (!active) return;
      const parsed = purchase.safeParse(data);
      if (error || !parsed.success || parsed.data.id !== purchaseId) {
        setMessage("Purchase status is unavailable. Please try again.");
        return;
      }
      const messages = {
        paid: "Payment confirmed.",
        partially_refunded: "Part of this payment has been refunded.",
        refunded: "This payment has been refunded.",
        failed: "Payment failed.",
        cancelled: "Checkout was cancelled.",
        pending: "Waiting for payment confirmation. Check again shortly.",
        checkout_pending: "Waiting for checkout confirmation. Check again shortly.",
      };
      setMessage(messages[parsed.data.status]);
    }
    void check().catch(() => {
      if (active) setMessage("Purchase status is unavailable. Please try again.");
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [signedIn, purchaseId, attempt]);

  return <div className="landing cw-home plans">
    <section className="cw-wrap purchase-status">
      <p className="cw-kicker">Purchase status</p>
      <h1>Checkout update</h1>
      <p role="status">{checking ? "Checking payment confirmation…" : message}</p>
      {signedIn && z.uuid().safeParse(purchaseId).success && supabase &&
        <button className="cw-pill blue" disabled={checking} onClick={() => {
          setChecking(true);
          setAttempt(n => n + 1);
        }}>Check again</button>}
      {!signedIn && <Link className="cw-pill blue" href="/login">Sign in</Link>}
      <Link className="cw-pill" href="/pricing">Back to plans</Link>
    </section>
  </div>;
}
