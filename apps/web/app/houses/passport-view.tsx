"use client";

import { HomeGallery } from "./home-gallery";
import { Overview, LivingCosts } from "./overview";
import { useEffect, useState, type ReactNode } from "react";
import { PropertyPassportSchema, type PassportFact, type PropertyPassport } from "@evolvaer/contracts";
import type { DirectoryEntry } from "../../lib/server/homes";
import { catalog, type Listing } from "./catalog";
import { ViewedHome } from "./discovery";
import { InterfaceState } from "../intelligence/state";

const sections = [
  ["Energy", "epc", "heating", "insulation"],
  ["Council tax", "council_tax"],
  ["Utilities", "utility_expenses"],
  ["Connectivity", "broadband"],
  ["Community", "community", "neighbourhood", "maintenance", "property_condition"],
];
export const label = (key: string) => (key === "epc" ? "EPC" : key.replaceAll("_", " "));
export function showValue(f: PassportFact) {
  const v = f.value;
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
export function Facts({ items }: { items: PassportFact[] }) {
  return items.length ? (
    <ul className="pp-facts">
      {items.map((f) => (
        <li key={f.id + ":" + f.revision}>
          <strong>
            {label(f.attribute)} · {showValue(f)}
          </strong>
          <div className="kw-caption">
            {label(f.source)} · {label(f.verification)} ·{" "}
            {f.freshness === "unknown" ? "Freshness unknown" : label(f.freshness)} ·{" "}
            {f.observedAt ? "Observed" : "Retrieved"} {(f.observedAt ?? f.retrievedAt).slice(0, 10)}
          </div>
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
      {(facts.length > 0 || offset === null) && <Facts items={facts} />}
      {error && <p role="alert">Records are temporarily unavailable.</p>}
      {offset !== null && (
        <button className="kw-action" disabled={busy} onClick={load}>
          {busy ? "Loading…" : offset ? "Load more" : "View " + section}
        </button>
      )}
    </div>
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
  if (!home && !entry) return <InterfaceState state="unavailable" />;
  const facts = data?.facts ?? [];
  const address = [entry?.address, entry?.postcode].filter(Boolean).join(", ");
  return (
    <>
      <ViewedHome path={"/houses/" + homeId} />
      <div className="pp-hero">
        <header className="pp-head">
          <span className="pp-badge">
            {demo ? "Demo · fictional listing" : home ? "Published listing" : "Property record"}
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
              <Facts
                items={facts.filter(
                  (f) =>
                    keys.includes(f.attribute) || (title === "Community" && f.source === "community"),
                )}
              />
            </Panel>
          ))}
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
          <LivingCosts home={home} />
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
