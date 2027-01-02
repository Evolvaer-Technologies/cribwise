"use client";

import { PropertyContact } from "../viewings/preview";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ServiceDetail } from "./services";
import { CouncilTax, CouncilLinks, taxRecord } from "./council-tax";
import { EnergyCertificate, energyRecord } from "./energy";
import { PriceDisplay } from "../intelligence/finance";
import { HomeGallery } from "./home-gallery";
import { Overview, LivingCosts, PassportToolbar } from "./overview";
import { useEffect, useState, type ReactNode } from "react";
import { certificateStatus, displayMoney, PropertyPassportSchema, type PassportFact, type PropertyPassport } from "@evolvaer/contracts";
import type { DirectoryEntry } from "../../lib/server/homes";
import { catalog, type Listing } from "./catalog";
import { ViewedHome } from "./discovery";
import { InterfaceState } from "../intelligence/state";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";
import { communityRepository } from "../../lib/community";
import { PropertyPulse, realPropertyPulseEnabled } from "./property-pulse";
import { PropertyWatchControls, realPropertyWatchingEnabled } from "../property-watching";

const sectionIcons = {
  Transport: "M5 17h14V6c0-4-14-4-14 0v11Zm0-6h14M8 14h1m6 0h1M8 17l-3 4m11-4 3 4",
  Energy: "M14 2 4 14h7l-1 8 10-12h-7z",
  "Council tax": "M2 9 12 3l10 6H2Zm3 3v6m7-6v6m7-6v6M2 21h20",
  Utilities: "M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13ZM9 15q0 2 2 3",
  Connectivity: "M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-4 8 0M12 20v-.5",
  Community: "M3 4h18v13H9l-6 4V4Zm5 5h8m-8 4h5",
  "Supporting evidence": "M5 2h10l4 4v16H5zM9 9h6m-6 4h6m-6 4h3",
};
const sections = [
  { title: "Energy", empty: "EPC and heating details missing", keys: ["epc", "heating", "insulation"], hint: "Ask for the energy certificate and check how the home is heated." },
  { title: "Council tax", empty: "Band and charge unknown", keys: ["council_tax"], hint: "Check the band and local rate with the council." },
  { title: "Utilities", empty: "No utility costs reported", keys: ["utility_expenses", "water", "recurring_expenses"], hint: "Ask which bills are included and whether usage limits apply." },
  { title: "Connectivity", empty: "Broadband and mobile coverage unknown", keys: ["broadband", "mobile"], hint: "Check broadband at the exact address and test your mobile signal indoors." },
  { title: "Community", empty: "No local records reported", keys: ["community", "neighbourhood", "maintenance", "property_condition"], hint: "Ask about noise, repairs and shared spaces at your viewing." },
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
  return displayMoney({currency,minorUnits:minor},"en-GB");
}
export function Facts({ items, evidence = false }: { items: PassportFact[]; evidence?: boolean }) {
  return items.length ? (
    <ul className="pp-facts">
      {items.map((f) => (
        <li key={f.id + ":" + f.revision} data-flagged={f.freshness === "stale" ||
          f.verification === "disputed" || f.verification === "superseded"}>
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
          <div className="kw-caption pp-source">
            <span>{label(f.source)}</span>
            <span data-caution={["disputed", "unverified", "superseded"].includes(f.verification)}>{label(f.verification)}</span>
            <span data-caution={f.freshness === "stale"}>{f.freshness === "unknown" ? "Freshness unknown" : label(f.freshness)}</span>
            <span>{f.observedAt ? "Observed" : "Retrieved"} {(f.observedAt ?? f.retrievedAt).slice(0, 10)}</span>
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
export function Panel({ title, children, preview, warning, icon, visual }: {
  title: string; children: ReactNode; preview?: string; warning?: boolean; icon?: string; visual?: ReactNode;
}) {
  return (
    <details className="kw-panel pp-panel">
      <summary>
        {(icon || title === "Supporting evidence") && (
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d={icon ?? sectionIcons["Supporting evidence"]} />
          </svg>
        )}
        <span>{title}</span>
        {preview && <span className="pp-preview" data-warning={warning}>{preview}</span>}
        {visual}
      </summary>
      {children}
    </details>
  );
}
function sectionPreview(items: PassportFact[], empty: string) {
  const warnings = [];
  if (items.some(f => f.verification === "disputed")) warnings.push("Disputed");
  if (items.some(f => f.verification === "superseded")) warnings.push("Superseded");
  if (items.some(f => f.freshness === "stale")) warnings.push("Outdated");
  if (warnings.length) return { preview: warnings.join(" · "), warning: true };

  const known = items.filter(f => f.status === "known");
  if (items.length && items.every(f => f.status === "not_applicable")) return { preview: "Not applicable" };
  if (!known.length) return { preview: empty };
  const ratings = known.filter(f => f.attribute === "epc");
  const bands = known.filter(f => f.attribute === "council_tax");
  const record = ratings.length === 1 ? energyRecord(ratings[0]) : null;
  const tax = bands.length === 1 ? taxRecord(bands[0]) : null;
  const source = record ? ratings[0] : bands[0];
  const caution = source?.verification === "unverified" ? " · Unverified"
    : source?.freshness === "unknown" ? " · Freshness unknown" : "";
  if (record?.latest.grade) {
    const status = certificateStatus(record.latest, new Date().toISOString().slice(0, 10));
    return { preview: `EPC ${record.latest.grade} · ${status}${caution}`, warning: status.startsWith("Expired") || !!caution };
  }
  if (tax) return { preview: `Recorded band ${tax.band} · ${tax.year}–${tax.year + 1}${caution}`, warning: !!caution };
  const labels = [...new Set(known.map(f => label(f.attribute)))];
  return { preview: "Reported · " + labels.join(", ") };
}

function EnergyScale({ items }: { items: PassportFact[] }) {
  const ratings = items.filter(item => item.attribute === "epc" && item.status === "known");
  const rating = ratings.length === 1 ? ratings[0] : null;
  const record = rating && energyRecord(rating);
  const grade = record?.latest.grade;
  const current = rating?.freshness === "current" && rating.verification === "independently_verified" &&
    record && certificateStatus(record.latest, new Date().toISOString().slice(0, 10)) === "Within stated validity period";
  return (
    <span className="pp-grade-strip" aria-hidden="true">
      {Array.from("ABCDEFG", letter => (
        <span key={letter} data-active={!!current && grade === letter}>{letter}</span>
      ))}
    </span>
  );
}

function JourneyCard({ home }: { home?: Listing }) {
  const commute = home?.commute?.trim();
  return (
    <Panel title="Transport" icon={sectionIcons.Transport}
      preview={commute ? (home?.origin === "demo" ? "Example · " : "Listing estimate · ") + commute : "Journey time unavailable"}>
      {commute && <div className="pp-journey">
        <strong>{home?.area || "Home"}</strong>
        <span aria-hidden="true" />
        <strong>{commute}</strong>
      </div>}
      <p className="kw-caption">{commute
        ? "Unverified estimate. The destination and travel time of day are unconfirmed."
        : "No journey estimate is available for this home."}</p>
      <p className="pp-tip">Check both directions at your usual travel times, including the last service home.</p>
    </Panel>
  );
}

export function PassportSections({ facts, area, loading = false, failed = false }: {
  facts: PassportFact[]; area?: string; loading?: boolean; failed?: boolean;
}) {
  return sections.map(({ title, keys, hint, empty }) => {
    const items = facts.filter(f => keys.includes(f.attribute) || (title === "Community" && f.source === "community"));
    const preview = loading ? { preview: "Checking records…" }
      : failed ? { preview: "Records unavailable" } : sectionPreview(items, empty);
    const applicable = !items.length || items.some(f => f.status !== "not_applicable");
    const missing = !items.some(f => f.status === "known");
    const local = items.filter(item => ["community", "neighbourhood"].includes(item.attribute) && item.status === "known");
    return <Panel key={title} visual={title === "Energy" && !loading && !failed && applicable
      ? <EnergyScale items={items} /> : undefined} icon={sectionIcons[title as keyof typeof sectionIcons]} title={title === "Community" ? "Community & neighbourhood" : title} {...preview}>
      {title === "Community" && !loading && !failed && <div className="pp-local">
        <strong>{area || "Local area"}</strong>
        <span>{local.length ? `${local.length} local record${local.length === 1 ? "" : "s"}` : "Neighbourhood details unavailable"}</span>
      </div>}
      {title === "Community" && <p className="kw-caption">Renter reports may be unverified. Check the source and date of each claim.</p>}
      {items.length > 0 && <Facts items={items} />}
      {!loading && applicable && missing && <p className="pp-tip">{hint}</p>}
      {!loading && applicable && title === "Council tax" && !items.some(taxRecord) && <CouncilLinks />}
      {!loading && title === "Energy" && !missing && !items.some(f => f.attribute === "epc" && f.value !== null) &&
        <p>No matched Energy Performance Certificate available.</p>}
    </Panel>;
  });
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
    <article className="pp-offer" data-expired={!!expired}>
      <h3>
        {expired && "Historical · "}{label(offer.source)} · {label(offer.offerType)}
      </h3>
      <p>
        {amount ? amount + " per " + offer.period : label(offer.priceStatus)} · {basis[offer.basis]}
      </p>
      <p>Bills · {label(offer.bills)}</p>
      <p className="kw-caption">
        {label(offer.verification)} · {offer.freshness === "unknown" ? "Freshness unknown" : label(offer.freshness)} ·{" "}
        {expired
          ? "Expired"
          : offer.expiresAt
            ? "Listed expiry " + offer.expiresAt.slice(0, 10)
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
export function RentalOffers({ home, data, loading = false }: {
  home?: Listing; data?: PropertyPassport | null; loading?: boolean;
}) {
  const availability = data?.facts.filter(f => f.attribute === "availability") ?? [];
  const example = home?.origin === "demo";
  const deposit = home?.deposit;
  return (
    <section className="kw-panel kw-stack pp-rentals" aria-labelledby="pp-offers">
      <h2 id="pp-offers" tabIndex={-1}>Rental offers</h2>
      {home && (
        <article className="pp-offer pp-listing-offer">
          <h3>{example ? "Example rent" : "Advertised by " + home.source}</h3>
          <strong><PriceDisplay amount={home.rent} period="week" /></strong>
          <p>Basis unconfirmed</p>
          <p>{home.bills === 0 ? "Bills included" : <>
            Additional bills · <PriceDisplay amount={home.bills} period="week" />
          </>}</p>
        </article>
      )}
      {data && data.offers.length > 0 && <OfferPages data={data} />}
      {!home && !data?.offers.length && <p>{loading ? "Checking rental offers…" :
        data === null ? "Rental records unavailable." : "No current rental offer is recorded."}</p>}
      <div className="pp-availability">
        <h3>Availability</h3>
        {availability.length ? <Facts items={availability} /> :
          <p className="pp-availability-label">{example ? "Example only · Not for rent" :
            loading ? "Checking availability…" : "Availability unconfirmed"}</p>}
        {home?.origin === "published_listing" && home.listingUrl && (
          <a className="kw-action" href={home.listingUrl} target="_blank" rel="noopener noreferrer">
            Check listing on {home.source} ↗
          </a>
        )}
      </div>
      <dl className="pp-offer-deposit" data-known={deposit != null}>
        <dt>Deposit</dt>
        <dd>{deposit != null ? <PriceDisplay amount={deposit} /> : "Unavailable"}</dd>
      </dl>
      <Panel title="Tenancy" preview={home?.move ? "Move-in · " + home.move : "Move-in date unknown"}>
        <dl className="pp-tenancy">
          <div>
            <dt>Advertised move-in</dt>
            <dd>{home?.move || "Unavailable"}</dd>
          </div>
          <div>
            <dt>Contract length</dt>
            <dd>{home && home.weeks > 0 ? home.weeks + " weeks" : "Unavailable"}</dd>
          </div>
          <div>
            <dt>End date</dt>
            <dd>Unconfirmed</dd>
          </div>
        </dl>
        <p className="pp-tip">Confirm the exact dates, payment schedule and who the rent covers before committing.</p>
      </Panel>
    </section>
  );
}
type Observations = Awaited<ReturnType<ReturnType<typeof communityRepository>["passport"]>>;

function RenterReports({ id, userId }: { id?: string; userId: string | null }) {
  const [observations, setObservations] = useState<Observations | null>();
  useEffect(() => {
    if (!id || !supabase) return;
    const controller = new AbortController();
    communityRepository(supabase, userId)
      .passport(id, undefined, undefined, controller.signal)
      .then(rows => { if (!controller.signal.aborted) setObservations(rows); })
      .catch(() => { if (!controller.signal.aborted) setObservations(null); });
    return () => controller.abort();
  }, [id, userId]);
  const status = !id || !supabase || observations === null ? "Community observations unavailable."
    : !observations ? "Checking renter reports…"
    : observations.length ? "Unverified renter reports" : "No eligible community observations.";
  return (
    <Panel title="Renter observations" preview={status}>
      <p className="kw-caption">
        These are unverified accounts from renters.
      </p>
      {observations?.length ? observations.map((row) => (
        <article className="pp-offer" key={row.id}>
          <h3>{row.payload?.category ?? (row.level ? row.level + " observation" : "Property observation")}</h3>
          <p>{row.body}</p>
          {row.payload?.subject && <p><strong>{row.payload.subject}</strong>{row.payload.value ? " · " + row.payload.value : ""}</p>}
          {row.payload?.context && <p>{row.payload.context}</p>}
          <small>{new Date(row.created_at).toLocaleDateString("en-GB")}</small>
        </article>
      )) : null}
    </Panel>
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
  const [consistency, setConsistency] = useState<Record<string,unknown>|null>(null);
  const [propertyEvents, setPropertyEvents] = useState<Array<Record<string,unknown>>>([]);
  const { profile } = useAccount();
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
    if (demo || !listing?.id || !supabase) return;
    const controller = new AbortController();
    void supabase.rpc("cribwise_property_consistency",{p_listing_id:listing.id})
      .then(({data,error})=>{
        if(!error&&!controller.signal.aborted) setConsistency(typeof data==="object"?data as Record<string,unknown>:null);
      });
    void supabase.rpc("cribwise_property_events",{p_listing_id:listing.id,p_limit:20})
      .then(({data,error})=>{
        if(!error&&!controller.signal.aborted&&Array.isArray(data)) setPropertyEvents(data as Array<Record<string,unknown>>);
      });
    return () => controller.abort();
  }, [demo,listing?.id]);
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
      <PassportToolbar home={home} />
      {demo && home && <PropertyContact home={home} />}
      {(demo || realPropertyPulseEnabled) && <PropertyPulse
        home={home}
        propertyKey={demo ? (home?.id ?? homeId) : (listing?.id ?? entry?.listingId ?? id ?? homeId)}
        propertyId={id}
        account={profile?.userId ?? null}
      />}
      {(demo || realPropertyWatchingEnabled) && <PropertyWatchControls
        account={profile?.userId ?? null}
        propertyKey={demo ? (home?.id ?? homeId) : (listing?.id ?? entry?.listingId ?? id ?? homeId)}
        listingId={listing?.id ?? homeId}
        propertyId={id ?? null}
      />}
      <section className="pp-provenance" aria-label="Property information provenance">
        <div>
          <strong>{demo ? "Example publisher" : home?.origin === "published_listing" ? "Advertiser source" : "Property source"}</strong>
          <span>{demo ? "Illustrative agent" : home?.source ?? "Canonical property record"}</span>
        </div>
        <div>
          <strong>Verification</strong>
          <span>{demo ? "Synthetic · unverified" : home?.verifiedContributor ? "Listing claim reviewed · Publisher identity not verified by this label" : "Not independently verified"}</span>
        </div>
        <div>
          <strong>Identity</strong>
          <span>{id ? "Canonical property record" : "External or example listing"}</span>
        </div>
        <div>
          <strong>Freshness</strong>
          <span>{data ? "Public passport loaded" : id ? "Freshness could not be confirmed" : "Illustrative only"}</span>
        </div>
      </section>
      {consistency && (
        <section className="pp-provenance" aria-label="Current property consistency">
          <div><strong>Current rent</strong><span>{typeof consistency.rent==="number"?`£${consistency.rent}/week`:"Unknown"}</span></div>
          <div><strong>Availability</strong><span>{consistency.published?"Published":"Unavailable"}</span></div>
          <div><strong>Active Pulse updates</strong><span>{String(consistency.activeStatusCount??0)}</span></div>
          {!!consistency.latestEvent && <div><strong>Latest durable change</strong><span>{String((consistency.latestEvent as Record<string,unknown>).kind??"None")}</span></div>}
        </section>
      )}
      {!!propertyEvents.length && (
        <section className="pp-provenance" aria-label="Property history">
          <strong>Property history</strong>
          {propertyEvents.slice(0,5).map(event => (
            <div key={String(event.id)}>
              <strong>{String(event.kind)}</strong>
              <span>{String(event.provenance)} · {String(event.source)} · {typeof event.observedAt==="string"?event.observedAt.slice(0,10):"Date unavailable"}</span>
            </div>
          ))}
        </section>
      )}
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
          <h2 id="pp-details" tabIndex={-1}>Property Passport</h2>
          <Characteristics data={data} home={home} entry={entry} />
          <JourneyCard home={home} />
          <PassportSections area={home?.area ?? entry?.label} facts={facts} loading={!!id && data === undefined} failed={data === null} />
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
          <RenterReports key={profile?.userId ?? "guest"} id={id} userId={profile?.userId ?? null} />
          <Panel title="Location">
            <p>{address || home?.area || "Location unavailable"}</p>
            {!address && <p>Street address unavailable</p>}
          </Panel>
          {(["history", "evidence"] as const).map((section) => (
            <Panel key={section} title={section === "history" ? "History" : "Supporting evidence"}
              preview={section === "evidence" && data ? "Sources, dates and verification" : undefined}>
              {data ? (
                <Records id={data.identity.id} section={section} />
              ) : (
                <>
                  {section === "history" && demo && (
                    <ol className="pp-history" aria-label="Example property history">
                      <li><strong>Advertised rent example</strong><span>{home?.rent ?? "Unknown"} GBP per week</span><small>Historical listing observation · unverified</small></li>
                      <li><strong>Availability example</strong><span>Availability unconfirmed</span><small>Temporary fixture · no current availability claim</small></li>
                    </ol>
                  )}
                  {section === "history" && !demo && <p>Past observations do not establish current rent or availability.</p>}
                  <p>{section === "history" ? "Durable history unavailable." : "Supporting evidence unavailable."}</p>
                </>
              )}
            </Panel>
          ))}
        </section>
        <aside className="kw-stack">
          <RentalOffers home={home} data={data} loading={!!id && data === undefined} />
          <LivingCosts home={home} data={data} />
          <ExplanationPanel area="homes" propertyId={id} basis={demo ? "Illustrative home details." : "The rental offers and property records on this page."} />
        </aside>
      </div>
    </>
  );
}
