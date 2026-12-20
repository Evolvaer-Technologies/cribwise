"use client";

import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ServiceDetail } from "./services";
import { CouncilTax, CouncilLinks, taxRecord } from "./council-tax";
import { EnergyCertificate, energyRecord } from "./energy";
import { PriceDisplay } from "../intelligence/finance";
import { HomeGallery } from "./home-gallery";
import { Overview, LivingCosts } from "./overview";
import { useEffect, useState, type ReactNode } from "react";
import { PropertyPassportSchema, type PassportFact, type PropertyPassport } from "@evolvaer/contracts";
import type { DirectoryEntry } from "../../lib/server/homes";
import { catalog, type Listing } from "./catalog";
import { ViewedHome } from "./discovery";
import { InterfaceState } from "../intelligence/state";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";
import { communityRepository } from "../../lib/community";

const sections = [
  ["Energy", "epc", "heating", "insulation"],
  ["Council tax", "council_tax"],
  ["Utilities", "utility_expenses", "water", "recurring_expenses"],
  ["Connectivity", "broadband", "mobile"],
  ["Community", "community", "neighbourhood", "maintenance", "property_condition"],
];
export const label = (key: string) => (key === "epc" ? "EPC" : key.replaceAll("_", " "));
export function showValue(f: PassportFact) {
  if (f.attribute === "council_tax" && typeof f.value === "string" && f.value.startsWith("CT1:")) {
    const tax = taxRecord(f);
    return tax ? "Band " + tax.band : "Council tax details unavailable";
  }
  if (typeof f.value === "string" && f.value.startsWith("KWU1:")) return "Service record";
  const certificate = energyRecord(f);
  if (certificate) return certificate.latest.grade ?? "Rating unavailable";
  const v = f.value;
  if (f.attribute === "epc" && typeof v === "string" && v.startsWith("EPC1:")) return "Certificate details unavailable";
  if (v === null) return label(f.status);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v !== "object") return String(v);
  if ("minorUnits" in v) return formatMoney(v.minorUnits, v.currency);
  return v.amount + " " + v.unit;
}
export function formatMoney(minor: number, currency: string) {
  const money = new Intl.NumberFormat("en-GB", { style: "currency", currency });
  return money.format(minor / 10 ** (money.resolvedOptions().maximumFractionDigits ?? 2));
}
export function Facts({ items, evidence = false }: { items: PassportFact[]; evidence?: boolean }) {
  return items.length ? (
    <ul className="pp-facts">
      {items.map((f) => (
        <li key={f.id + ":" + f.revision}>
          {typeof f.value === "string" && f.value.startsWith("KWU1:") ? (
            <ServiceDetail fact={f} />
          ) : taxRecord(f) ? (
            <CouncilTax fact={f} />
          ) : f.attribute === "epc" && (energyRecord(f) || (typeof f.value === "string" && /^[A-G]$/.test(f.value))) ? (
            <EnergyCertificate fact={f} />
          ) : (
            <strong>
              {f.attribute === "rental_price" ? "Recorded rent" : label(f.attribute)} · {showValue(f)}
            </strong>
          )}
          <div className="kw-caption">
            {label(f.source)} · {label(f.verification)} ·{" "}
            {f.freshness === "unknown" ? "Freshness unknown" : label(f.freshness)} ·{" "}
            {f.observedAt ? "Observed" : "Retrieved"} {(f.observedAt ?? f.retrievedAt).slice(0, 10)}
          </div>
          {evidence && (
            <small>
              Evidence {f.id} · Revision {f.revision}
              {f.dimension && f.confidence !== null
                ? " · " + label(f.dimension) + " confidence " + Math.round(f.confidence * 100) + "%"
                : ""}
            </small>
          )}
        </li>
      ))}
    </ul>
  ) : (
    <p>Information unavailable</p>
  );
}
export function Characteristics({
  home,
  data,
  entry,
}: {
  home?: Listing;
  data?: PropertyPassport | null;
  entry?: DirectoryEntry;
}) {
  const identity = data?.identity;
  const extra = entry?.characteristics;
  const scoped =
    identity && extra && extra.target.id === identity.id && extra.target.level === identity.level
      ? extra
      : undefined;
  const facts = data?.facts ?? [];
  const attributes = [
    ["Property type", "physical_type", identity?.physicalType],
    ["Floor area", "floor_area"],
    ["Bedrooms", "bedrooms"],
    ["Bathrooms", "bathrooms"],
    ["Occupancy", "occupancy", identity?.occupancy],
    ["Furnishing", null, scoped?.furnishing],
    ["Parking", null, scoped?.parking],
    ["Accessibility", null, scoped?.accessibility],
    ["Outdoor space", null, scoped?.outdoorSpace],
  ] as const;
  return (
    <Panel title="Property characteristics">
      {home && (
        <p>
          Listing details · {home.beds} {home.beds === 1 ? "bedroom" : "bedrooms"} ·{" "}
          {home.garden ? "Garden advertised" : "No garden advertised"}
        </p>
      )}
      <p className="kw-caption">
        {identity
          ? "Property record · " + identity.level + " · " + label(identity.verification)
          : "No confirmed property level"}
      </p>
      <dl className="pp-rows">
        {attributes.map(([title, key, value]) => {
          const fact = facts.find((f) => f.attribute === key);
          return (
            <div key={title}>
              <dt>{title}</dt>
              <dd>
                {fact ? (
                  <>
                    {showValue(fact)}
                    <small>
                      {fact.source} · {label(fact.verification)} ·{" "}
                      {fact.freshness === "unknown" ? "Freshness unknown" : fact.freshness}
                    </small>
                  </>
                ) : value && value !== "unknown" ? (
                  <>
                    {key ? label(value) : value}
                    {!key && <small>Directory · unverified</small>}
                  </>
                ) : (
                  "Unavailable"
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </Panel>
  );
}
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="kw-panel pp-panel">
      <summary>{title}</summary>
      {children}
    </details>
  );
}
async function read(id: string, section: string, offset: number, signal: AbortSignal) {
  const result = await fetch("/api/properties/" + id + "?section=" + section + "&offset=" + offset, {
    signal,
    cache: "no-store",
    credentials: "omit",
  });
  if (!result.ok) throw Error();
  const data = PropertyPassportSchema.parse(await result.json());
  if (data.identity.id !== id || data.section !== section) throw Error();
  return data;
}
function Records({ id, section }: { id: string; section: "history" | "evidence" }) {
  const [facts, setFacts] = useState<PassportFact[]>([]);
  const [offset, setOffset] = useState<number | null>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    if (busy || offset === null) return;
    setBusy(true);
    setError(false);
    try {
      const page = await read(id, section, offset, AbortSignal.timeout(8000));
      setFacts((old) => [...old, ...page.facts]);
      setOffset(page.nextOffset);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="kw-stack">
      {section === "history" && <p>Past observations do not establish current rent or availability.</p>}
      {(facts.length > 0 || offset === null) && (
        <Facts items={facts} evidence={section === "evidence"} />
      )}
      {error && <p role="alert">Records are temporarily unavailable.</p>}
      {offset !== null && (
        <button className="kw-action" disabled={busy} onClick={load}>
          {busy ? "Loading…" : offset ? "Load more" : "View " + section}
        </button>
      )}
    </div>
  );
}
type Offer = PropertyPassport["offers"][number];
function OfferDetails({ offer }: { offer: Offer }) {
  const amount =
    offer.minorUnits !== null && offer.currency ? formatMoney(offer.minorUnits, offer.currency) : null;
  const basis = {
    room: "Per room",
    person: "Per person",
    property: "Whole property",
    unknown: "Basis unconfirmed",
  };
  const expired = offer.expiresAt && Date.parse(offer.expiresAt) <= Date.now();
  return (
    <article className="pp-offer">
      <h3>
        {expired ? "Historical" : label(offer.source)} · {label(offer.offerType)}
      </h3>
      <p>
        {amount ? amount + " per " + offer.period : label(offer.priceStatus)} · {basis[offer.basis]}
      </p>
      <p>Bills · {label(offer.bills)}</p>
      <p className="kw-caption">
        {offer.verification} ·{" "}
        {expired
          ? "Expired"
          : offer.expiresAt
            ? "Valid until " + offer.expiresAt.slice(0, 10)
            : "Expiry unknown"}
      </p>
    </article>
  );
}
function OfferPages({ data }: { data: PropertyPassport }) {
  const [offers, setOffers] = useState(data.offers);
  const [offset, setOffset] = useState<number | null>(data.moreOffers ? 20 : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    if (busy || offset === null) return;
    setBusy(true);
    setError(false);
    try {
      const next = await read(data.identity.id, "offers", offset, AbortSignal.timeout(8000));
      setOffers((old) => [...old, ...next.offers]);
      setOffset(next.nextOffset);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h3>Property record offers</h3>
      {offers.map((o) => (
        <OfferDetails key={o.id} offer={o} />
      ))}
      {error && <p role="alert">Couldn’t load additional offers.</p>}
      {offset !== null && (
        <button className="kw-action" disabled={busy} onClick={load}>
          {busy ? "Loading…" : "More offers"}
        </button>
      )}
    </>
  );
}
export function RentalOffers({ home, data }: { home?: Listing; data?: PropertyPassport | null }) {
  const availability = data?.facts.filter((f) => f.attribute === "availability") ?? [];
  return (
    <section className="kw-panel kw-stack">
      <h2>Rental offers</h2>
      {home && (
        <article className="pp-offer">
          <h3>{home.origin === "demo" ? "Example rent" : "Advertised by " + home.source}</h3>
          <p>
            <PriceDisplay amount={home.rent} period="week" /> · Basis unconfirmed
          </p>
          <p>
            {home.bills === 0 ? (
              "Bills included"
            ) : (
              <>
                Additional bills · <PriceDisplay amount={home.bills} period="week" />
              </>
            )}
          </p>
        </article>
      )}
      {data && data.offers.length > 0 && <OfferPages data={data} />}
      {!home && !data?.offers.length && <p>No current rental offer is recorded.</p>}
      <h3>Availability</h3>
      {availability.length ? <Facts items={availability} /> : <p>Availability unconfirmed</p>}
      <p className="kw-caption">
        Confirm the price, who it covers and the move-in date before committing.
      </p>
      <Panel title="Tenancy">
        <dl className="pp-rows">
          <div>
            <dt>Advertised move-in</dt>
            <dd>{home?.move ?? "Unavailable"}</dd>
          </div>
          <div>
            <dt>Contract length</dt>
            <dd>{home ? home.weeks + " weeks" : "Unavailable"}</dd>
          </div>
          <div>
            <dt>Deposit</dt>
            <dd>{home?.deposit != null ? <PriceDisplay amount={home.deposit} /> : "Unavailable"}</dd>
          </div>
        </dl>
        <p>Payment schedule and additional terms unavailable.</p>
      </Panel>
    </section>
  );
}
export function PassportView({
  homeId,
  listing,
  entry,
}: {
  homeId: string;
  listing?: Listing;
  entry?: DirectoryEntry;
}) {
  const demo = homeId.startsWith("demo-");
  const home = demo ? catalog.find((h) => homeId === "demo-" + h.id) : listing;
  const id = demo ? undefined : entry?.propertyId;
  const [data, setData] = useState<PropertyPassport | null>();
  const { profile } = useAccount();
  const [observations, setObservations] = useState<Array<{
    id:string;body:string;created_at:string;level?: "building"|"dwelling"|"room";audience?: "private"|"public"|"group";
    payload?: {category:string;value?:string|null;subject?:string|null;context?:string|null};
  }>>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    read(id, "passport", 0, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setData(null);
      });
    return () => controller.abort();
  }, [id]);
  useEffect(() => {
    if (!id || !supabase) return;
    const controller = new AbortController();
    communityRepository(supabase, profile?.userId ?? null)
      .passport(id, undefined, undefined, controller.signal)
      .then(setObservations)
      .catch(() => {
        if (!controller.signal.aborted) setObservations([]);
      });
    return () => controller.abort();
  }, [id, profile?.userId]);
  if (!home && !entry) return <InterfaceState state="unavailable" />;
  const facts = data?.facts ?? [];
  const address = [entry?.address, entry?.postcode].filter(Boolean).join(", ");
  return (
    <>
      <ViewedHome path={"/houses/" + homeId} />
      <div className="pp-hero">
        <header className="pp-head">
          <span className="pp-badge">
            {demo ? "Example · fictional listing" : home ? "Published listing" : "Property record"}
          </span>
          <h1>{home?.name ?? entry?.label}</h1>
          <p>
            {address || home?.area || "Location unavailable"} ·{" "}
            {data?.identity.level ?? "Property level unknown"}
          </p>
          <p>
            {demo
              ? "Illustrative only. This home is not offered for rent."
              : home
                ? "Check availability with the advertiser."
                : "A property record does not confirm availability."}
          </p>
        </header>
        <HomeGallery demo={demo} photos={entry?.photos} />
      </div>
      {id && !data && (
        <InterfaceState
          state={data === null ? "unavailable" : "loading"}
          message={
            data === null ? "The public passport could not be retrieved." : "Checking public records…"
          }
        />
      )}
      <Overview home={home} data={data} />
      <div className="pp-grid">
        <section className="kw-stack">
          <h2>Property Passport</h2>
          <Characteristics data={data} home={home} entry={entry} />
          {sections.map(([title, ...keys]) => (
            <Panel key={title} title={title}>
              {title === "Council tax" && !facts.some(taxRecord) && (
                <>
                  <p>No matched council tax charge for this property. Check the band and local rate.</p>
                  <CouncilLinks />
                </>
              )}
              {title === "Energy" && !facts.some(f => f.attribute === "epc" && f.value !== null) &&
                <p>No matched Energy Performance Certificate available.</p>}
              <Facts
                items={facts.filter(
                  (f) =>
                    keys.includes(f.attribute) || (title === "Community" && f.source === "community"),
                )}
              />
            </Panel>
          ))}
          {data?.insights.length ? (
            <Panel title="Derived insights">
              {data.insights.map((insight) => (
                <article key={insight.id} className="pp-offer">
                  <h3>
                    {insight.kind === "ai" ? "AI summary" : "Calculation"} ·{" "}
                    {insight.generatedAt.slice(0, 10)}
                  </h3>
                  <p>{insight.summary}</p>
                  <small>
                    {insight.evidence.length} supporting records · {insight.version}
                  </small>
                </article>
              ))}
            </Panel>
          ) : null}
          <Panel title="Community observations">
            <p className="kw-caption">
              Community posts are unverified renter observations, not property facts.
            </p>
            {observations?.length ? observations.map((row) => (
              <article className="pp-offer" key={row.id}>
                <h3>{row.payload?.category ?? (row.level ? row.level + " observation" : "Property observation")}</h3>
                <p>{row.body}</p>
                {row.payload?.subject && <p><strong>{row.payload.subject}</strong>{row.payload.value ? " · " + row.payload.value : ""}</p>}
                {row.payload?.context && <p>{row.payload.context}</p>}
                <small>{new Date(row.created_at).toLocaleDateString("en-GB")}</small>
              </article>
            )) : <p>{observations ? "No eligible community observations." : "Community observations unavailable."}</p>}
          </Panel>
          <Panel title="Location">
            <p>{address || home?.area || "Location unavailable"}</p>
            {!address && <p>Street address unavailable</p>}
          </Panel>
          {(["history", "evidence"] as const).map((section) => (
            <Panel key={section} title={section === "history" ? "History" : "Supporting evidence"}>
              {data ? (
                <Records id={data.identity.id} section={section} />
              ) : (
                <p>Information unavailable</p>
              )}
            </Panel>
          ))}
        </section>
        <aside className="kw-stack">
          <RentalOffers home={home} data={data} />
          <ExplanationPanel area="homes" propertyId={id} basis={demo ? "Illustrative home details." : "The rental offers and property records on this page."} />
          <LivingCosts home={home} data={data} />
          {home?.listingUrl && (
            <a className="kw-action" href={home.listingUrl} target="_blank" rel="noopener noreferrer">
              Check listing on {home.source} ↗
            </a>
          )}
        </aside>
      </div>
    </>
  );
}
