"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  checkoutResponse,
  regionalCatalogue, formatAmount, ukFormat,
  type CommercialPrice,
  type CommercialProduct,
} from "@evolvaer/contracts";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";

function priceText(price: CommercialPrice) {
  const formatted = formatAmount({currency:price.currency,minorUnits:price.amountMinor},ukFormat());
  if (price.billingInterval === "one_time") return `${formatted} once`;
  const unit = price.billingInterval === "month" ? "month" : "year";
  return `${formatted} every ${price.intervalCount === 1 ? "" : `${price.intervalCount} `}${unit}${price.intervalCount === 1 ? "" : "s"}`;
}

export function PricingPage({ organizationId }: { organizationId?: string } = {}) {
  const { profile } = useAccount();
  return <Catalogue key={JSON.stringify([profile?.userId, organizationId])}
    organizationId={organizationId} signedIn={!!profile?.userId} />;
}

function Catalogue({ organizationId, signedIn }: { organizationId?: string; signedIn: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [billing, setBilling] = useState("All");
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
      const parsed = regionalCatalogue("GB",data);
      if (parsed.status === "unavailable") {
        setNotice(parsed.reason === "missing_prices"
          ? "No plans are available for purchase right now."
          : "Plan information could not be displayed safely.");
        return;
      }
      const plans = parsed.value.filter(p => (p.key === "business_relocation") === !!organizationId);
      setProducts(plans);
      setNotice(plans.length ? "" : "No plans are available for purchase right now.");
    }
    void load().catch(() => {
      if (active) setNotice("Could not load current plans and pricing.");
    });
    return () => { active = false; };
  }, [organizationId, attempt]);

  async function beginCheckout(price: CommercialPrice) {
    if (!supabase || busy || !signedIn || !accepted[price.id]) return;
    setBusy(price.id);
    setNotice("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (sessionError || !token) {
        setNotice("Sign in again before starting checkout.");
        return;
      }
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

  const paymentType = (price: CommercialPrice) => price.billingInterval === "one_time" ? "One-off" : "Recurring";
  const types = new Set(products.flatMap(product => product.prices.map(paymentType)));
  const canFilter = !organizationId && types.size > 1;
  const visible = !canFilter || billing === "All" ? products : products
    .map(product => ({ ...product, prices: product.prices.filter(price => paymentType(price) === billing) }))
    .filter(product => product.prices.length > 0);

  return <section className="pricing-page">
    {organizationId ? <header>
      <p className="pricing-kicker">Kribwise plans</p>
      <h3>Relocation billing</h3>
      <p>Core housing search and reviewed explanations remain available without a paid plan.</p>
    </header> : <header className="plans-heading">
      <h2>Paid options</h2>
      {canFilter && <div role="group" aria-label="Payment type">
        {["All", "One-off", "Recurring"].map(type => (
          <button type="button" key={type} aria-pressed={billing === type}
            onClick={() => setBilling(type)}>{type}</button>
        ))}
      </div>}
    </header>}
    {notice && <div className="pricing-notice">
      <p role="status">{notice}</p>
      {!products.length && supabase && notice !== "Loading available plans…" &&
        <button type="button" className="cw-pill" onClick={() => {
          setNotice("Loading available plans…");
          setAttempt(n => n + 1);
        }}>Retry plans</button>}
    </div>}
    {!organizationId && visible.reduce((n, p) => n + p.prices.length, 0) > 1 &&
      <nav className="plan-compare" aria-label="Compare prices">
        {visible.flatMap(product => product.prices.map(price =>
          <a key={price.id} href={"#offer-" + price.id}>
            <span className="plan-kind" data-once={price.billingInterval === "one_time"}>{paymentType(price)}</span>
            <strong>{product.name}</strong>
            <span>{priceText(price)}</span>
            <span aria-hidden="true">↓</span>
          </a>))}
      </nav>}
    {products.length > 0 && <div className="pricing-grid">
      {visible.map((product) => <ProductCard key={product.id} product={product}
        signedIn={signedIn} accepted={accepted} busy={busy}
        onAccept={(id, value) => setAccepted((current) => ({ ...current, [id]: value }))}
        onCheckout={(price) => void beginCheckout(price)} />)}
    </div>}
  </section>;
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
    {product.prices.map((price) => <section className="pricing-option" key={price.id} id={"offer-" + price.id} tabIndex={-1}>
      <h3>{priceText(price)}</h3>
      <p className="pricing-terms">{price.terms}</p>
      {signedIn && <label className="pricing-accept">
        <input type="checkbox" checked={!!accepted[price.id]}
          onChange={(event) => onAccept(price.id, event.target.checked)} />
        I have read and accept these purchase terms ({price.termsVersion}).
      </label>}
      {signedIn ? <button className="button" type="button" disabled={!accepted[price.id] || busy !== null}
        onClick={() => onCheckout(price)}>
        {busy === price.id ? "Opening secure checkout…" : "Continue to secure checkout"}
      </button> : <p><Link href="/login">Sign in</Link> to purchase this plan.</p>}
    </section>)}
  </article>;
}
