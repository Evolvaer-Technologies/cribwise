"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { useAccount } from "../account-session";
import { supabase } from "@/lib/supabase-browser";
import "./services.css";

const service = z.strictObject({
  id: z.uuid(), partner: z.string(), host: z.string(), title: z.string(), version: z.int(),
  service: z.enum(["removals", "storage", "cleaning"]), disclosure: z.literal("affiliate-v1"),
});
type Offer = z.infer<typeof service>;
type Context = "housing" | "moving";

export function PartnerServices({ context }: { context: Context }) {
  const { profile } = useAccount();
  const [offers, setOffers] = useState<Offer[]>([]);
  useEffect(() => {
    if (!profile?.userId || !supabase) return;
    let current = true;
    void supabase.rpc("list_cribwise_partner_services", { p_context: context }).then(({ data, error }) => {
      const checked = service.array().safeParse(data);
      if (current) setOffers(!error && checked.success ? checked.data : []);
    });
    return () => { current = false; };
  }, [profile?.userId, context]);
  if (!profile?.userId || !offers.length) return null;
  return <aside className="kw-partners" aria-label="Optional paid partner services">
    <h2>Ad · Optional moving services</h2>
    <p>Kribwise may earn a commission. Payments never affect home rankings.
      These UK offers appear because you are {context === "moving" ? "planning a move" : "browsing homes"}.</p>
    {offers.map(offer => <OfferCard key={offer.id} offer={offer} context={context} />)}
  </aside>;
}

function OfferCard({ offer, context }: { offer: Offer; context: Context }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function visit(consent: boolean) {
    if (!supabase || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("open_cribwise_partner_service", {
        p_offer: offer.id, p_context: context, p_disclosure: offer.disclosure, p_consent: consent,
      });
      if (error) throw error;
      const url = new URL(data);
      if (url.protocol !== "https:" || url.host !== offer.host || url.username || url.password || url.hash ||
          (consent ? !/^\?kw_ref=[a-f0-9]{64}$/.test(url.search) : !!url.search)) throw Error();
      const link = document.createElement("a");
      link.href = url.href;
      link.rel = "noreferrer noopener sponsored";
      link.referrerPolicy = "no-referrer";
      link.click();
    } catch { setMessage("Offer unavailable. You can check existing referrals in your profile."); }
    finally { setBusy(false); }
  }
  return <article>
    <strong>Ad · {offer.partner} · {offer.service}</strong>
    <h3>{offer.title}</h3>
    <p>Destination · {offer.host}</p>
    <p>If you agree, we send {offer.partner} a random code to match a purchase for commission for up to 30 days.
      We send no profile or housing details. Neither option signs you up for marketing. You can <Link href="/profile#partner-privacy">withdraw in your profile</Link>.
      The partner’s own privacy rules apply on their site.</p>
    <button disabled={busy} onClick={() => visit(false)}>Visit without referral code</button>
    <button disabled={busy} onClick={() => visit(true)}>Agree and visit with referral code</button>
    <details><summary>Optional service feedback</summary>
      <p>We link your response to your account for up to 90 days. You can delete it in your profile.</p>
      <form onSubmit={async e => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const result = await supabase?.rpc("cribwise_partner_feedback", {
          p_offer: offer.id, p_context: context, p_relevant: fields.get("relevant") === "yes",
          p_conflict: fields.get("conflict") === "yes", p_rating: fields.get("rating") ? Number(fields.get("rating")) : null,
        });
        setMessage(result && !result.error ? "Feedback saved." : "Feedback unavailable.");
      }}>
        <label>Was this offer relevant? <Choice name="relevant" /></label>
        <label>Did the partnership appear to influence home recommendations? <Choice name="conflict" /></label>
        <label>Service satisfaction if used (1 low to 5 high) <input type="number" name="rating" min="1" max="5" /></label>
        <button>Submit feedback</button>
      </form>
    </details>
    <p role="status">{message}</p>
  </article>;
}

function Choice({ name }: { name: string }) {
  return <select required name={name} defaultValue="">
    <option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option>
  </select>;
}

type Permission = { id: string; partner: string; title: string; expiresAt: string };

export function PartnerPrivacy() {
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [status, setStatus] = useState("Checking referral permissions…");
  useEffect(() => {
    let current = true;
    void supabase?.rpc("cribwise_partner_permissions").then(({ data, error }) => {
      if (!current) return;
      if (!error) setPermissions(data);
      setStatus(error ? "Referral controls unavailable." : data.length ? "" : "No active referral codes.");
    });
    return () => { current = false; };
  }, []);
  return <section className="kw-partners" id="partner-privacy">
    <h2>Partner privacy</h2>
    <p>Withdrawal stops future matching. Previously recorded transactions can still be reversed.</p>
    {permissions.map(item => <article key={item.id}>
      {item.partner} · {item.title} · Expires {new Date(item.expiresAt).toLocaleString()}
      <button onClick={async () => {
        const result = await supabase?.rpc("withdraw_cribwise_partner_consent", { p_referral: item.id });
        if (!result || result.error) return setStatus("Withdrawal unavailable. Please retry.");
        setPermissions(items => items.filter(x => x.id !== item.id));
        setStatus("Referral permission removed.");
      }}>Withdraw consent</button>
    </article>)}
    <button onClick={async () => {
      const result = await supabase?.rpc("clear_cribwise_partner_feedback");
      setStatus(result && !result.error ? "Partner feedback deleted." : "Deletion unavailable.");
    }}>Delete all partner feedback</button>
    <p role="status">{status}</p>
  </section>;
}
