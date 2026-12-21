"use client";

import { useEffect, useRef, useState } from "react";
import {
  checkoutResponse,
  commercialCatalog,
  type CommercialPrice,
  type CommercialProduct,
} from "@evolvaer/contracts";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";

function priceText(price: CommercialPrice) {
  const digits = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: price.currency,
  }).resolvedOptions().maximumFractionDigits ?? 2;
  const amount = price.amountMinor / 10 ** digits;
  const formatted = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: price.currency,
  }).format(amount);
  if (price.billingInterval === "one_time") return `${formatted} once`;
  const unit = price.billingInterval === "month" ? "month" : "year";
  return `${formatted} every ${price.intervalCount === 1 ? "" : `${price.intervalCount} `}${unit}${price.intervalCount === 1 ? "" : "s"}`;
}

export function PricingPage({ organizationId }: { organizationId?: string } = {}) {
  const { profile } = useAccount();
  const [products, setProducts] = useState<CommercialProduct[]>([]);
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("Loading available plans…");
  const requestKeys = useRef(new Map<string, string>());

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        setNotice("Plan catalogue is unavailable. Please try again later.");
        return;
      }
      const { data, error } = await supabase.rpc("list_cribwise_commercial_catalog");
      if (!active) return;
      if (error) {
        setNotice("Could not load current plans and pricing.");
        return;
      }
      const parsed = commercialCatalog.safeParse(data);
      if (!parsed.success) {
        setNotice("Plan information could not be displayed safely.");
        return;
      }
      const plans = parsed.data.filter(p => (p.key === "business_relocation") === !!organizationId);
      setProducts(plans);
      setNotice(plans.length ? "" : "No plans are available for purchase right now.");
    }
    void load();
    return () => { active = false; };
  }, [organizationId]);

  async function beginCheckout(price: CommercialPrice) {
    if (!supabase || busy || !profile?.userId || !accepted[price.id]) return;
    setBusy(price.id);
    setNotice("");
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (sessionError || !token) {
      setBusy(null);
      setNotice("Sign in again before starting checkout.");
      return;
    }
    try {
      const response = await fetch("/api/commerce/checkout", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          organizationId,
          priceId: price.id,
          requestKey: requestKeys.current.get(price.id) ?? (() => {
            const key = crypto.randomUUID();
            requestKeys.current.set(price.id, key);
            return key;
          })(),
          termsVersion: price.termsVersion,
          termsAccepted: true,
        }),
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok) {
        setNotice(response.status === 401
          ? "Sign in again before starting checkout."
          : "Checkout could not be started. Please try again.");
        return;
      }
      const parsed = checkoutResponse.safeParse(await response.json());
      if (!parsed.success) {
        setNotice("Checkout returned an invalid response.");
        return;
      }
      const url = new URL(parsed.data.checkoutUrl);
      if (url.hostname !== "checkout.stripe.com") {
        setNotice("Checkout destination could not be verified.");
        return;
      }
      window.location.assign(url);
    } catch {
      setNotice("Checkout could not be started. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const Container = organizationId ? "section" : "main";
  return <Container className="pricing-page">
    <header>
      <p className="pricing-kicker">Kribwise plans</p>
      {organizationId ? <h3>Relocation billing</h3> : <h1>Choose the support that fits</h1>}
      <p>Core housing search and reviewed explanations remain available without a paid plan.</p>
    </header>
    {notice && <p className="pricing-notice" role="status">{notice}</p>}
    {products.length > 0 && <div className="pricing-grid">
      {products.map((product) => <ProductCard key={product.id} product={product}
        signedIn={!!profile?.userId} accepted={accepted} busy={busy}
        onAccept={(id, value) => setAccepted((current) => ({ ...current, [id]: value }))}
        onCheckout={(price) => void beginCheckout(price)} />)}
    </div>}
  </Container>;
}

function ProductCard({
  product,
  signedIn,
  accepted,
  busy,
  onAccept,
  onCheckout,
}: {
  product: CommercialProduct;
  signedIn: boolean;
  accepted: Record<string, boolean>;
  busy: string | null;
  onAccept: (id: string, value: boolean) => void;
  onCheckout: (price: CommercialPrice) => void;
}) {
  return <article className="pricing-card">
    <h2>{product.name}</h2>
    <p>{product.description}</p>
    {product.prices.map((price) => <section className="pricing-option" key={price.id}>
      <h3>{priceText(price)}</h3>
      <p className="pricing-terms">{price.terms}</p>
      <label className="pricing-accept">
        <input type="checkbox" checked={!!accepted[price.id]}
          onChange={(event) => onAccept(price.id, event.target.checked)} />
        I have read and accept these purchase terms ({price.termsVersion}).
      </label>
      {signedIn ? <button className="button" type="button" disabled={!accepted[price.id] || busy !== null}
        onClick={() => onCheckout(price)}>
        {busy === price.id ? "Opening secure checkout…" : "Continue to secure checkout"}
      </button> : <p>Sign in to purchase this plan.</p>}
    </section>)}
  </article>;
}
