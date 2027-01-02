"use client";

import { ContactShortcuts } from "../viewings/preview";

import { weeklyTotal as weeklyCost } from "@evolvaer/client/pricing";
import { preview } from "../intentions/entry";
import { IntentFilters } from "../intentions/filters";
import { examplePhotos } from "./home-gallery";
import { measure } from "@/lib/growth";
import { MoveIn } from "../my-home/residence";
import "../my-home/living.css";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { FinancialPlanner } from "../financial-planner";
import { Discovery, DiscoveryHelp, homePath, locationMatches, type SearchRecord } from "./discovery";
import { CardPulse } from "./property-pulse";
import { PulseDiscoveryCarousel } from "../pulse-discovery";
import { useAccount } from "../account-session";
import { useLibrary } from "../library";
import { useHousingProfiles } from "../housing-profiles";
import { recordHousingFeedback } from "../../lib/housing-feedback";
import { evaluateHardConstraints, evaluateWeightedPreferences } from "../../lib/housing-preferences";

import type { Feed } from "../../lib/server/listings";

import Image from "next/image";
import { RetryListings } from "../retry-listings";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { money, total, useFlatDemo } from "../flat-demo";
import { ListingEntry } from "../listing-entry";
import { catalog as samples, listingPhoto, sources, type Listing } from "./catalog";

const factIcons = {
  bills: "M5 3h14v18l-4-2-3 2-3-2-4 2V3Zm4 5h6m-6 4h6",
  bed: "M3 19V6m0 10h18v3M3 11h18v5M6 11V8h5v3",
  calendar: "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-8 7h2m4 0h2",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l4 2",
  leaf: "M4 17C2 6 13 7 20 3c1 11-3 18-13 15M3 21l12-11",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  filters: "M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z",
};

function FactIcon({ name }: { name: keyof typeof factIcons }) {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={factIcons[name]} />
  </svg>;
}

function SamplePhotos({ home }: { home: Listing }) {
  const cover = listingPhoto(home.image);
  return (
    <div className="sample-photos">
      <Image src={cover} alt="" width={583} height={436} sizes="(max-width:600px) 66vw, (max-width:1000px) 33vw, 23vw" />
      {examplePhotos.filter(photo => photo.src !== cover).slice(0, 2).map(photo =>
        <Image key={photo.src} src={photo.src} alt={photo.alt} width={240} height={160}
          sizes="(max-width:600px) 27vw, (max-width:1000px) 14vw, 10vw" />
      )}
    </div>
  );
}

function SavedCosts({ homes }: { homes: Listing[] }) {
  if (homes.length < 2) return null;
  const maximum = Math.max(...homes.map(weeklyCost));
  return (
    <section className="saved-costs" aria-label="Saved weekly costs">
      <header>
        <h3>Weekly costs</h3>
        <div><span>Rent</span><span>Bills</span></div>
      </header>
      {homes.map(home => (
        <a key={home.id} href={`#saved-${home.id}`}>
          <span>{home.name}</span>
          <strong>{money(weeklyCost(home))}/wk</strong>
          <span className="sr-only">{money(home.rent)} rent, {money(home.bills)} bills</span>
          <span className="saved-track" aria-hidden="true">
            <span style={{ width: maximum ? weeklyCost(home) / maximum * 100 + "%" : "0%" }}>
              <i style={{ flex: home.rent }} />
              <i style={{ flex: home.bills }} />
            </span>
          </span>
        </a>
      ))}
    </section>
  );
}

const filters = {
  "Bills included": (h: Listing) => !h.bills,
  "Garden": (h: Listing) => h.garden,
  "Under 15 min commute": (h: Listing) => parseInt(h.commute) < 15,
  "51 weeks": (h: Listing) => h.weeks === 51,
  "Reviewed listing claim": (h: Listing) => h.verifiedContributor === true,
};
const filterIcons = {
  "Bills included": "bills", Garden: "leaf", "Under 15 min commute": "clock", "51 weeks": "calendar",
  "Reviewed listing claim": "pin",
} satisfies Record<keyof typeof filters, keyof typeof factIcons>;
const initial = { where: "", move: "", beds: "", rent: "" };
const verificationFilter = "Reviewed listing claim";


export function HouseFeed({ feed, where, demoSelected, discovery }: { discovery?: SearchRecord[]; feed: Feed; where: string; demoSelected: boolean }) {
  const { profile } = useAccount();
  const { activeProfile } = useHousingProfiles();
  const demo = useFlatDemo();
  const sample = feed.mode === "sample";
  const catalog = feed.mode === "sample" ? samples : feed.listings;
  const [fields, setFields] = useState({ ...initial, where });
  const [selectedArea, setSelectedArea] = useState("");
  const [query, setQuery] = useState({ ...initial, where });
  const [showFilters, setShowFilters] = useState(false);
  const [source, setSource] = useState("");
  const [active, setActive] = useState<string[]>([]);
  const verificationAvailable = feed.mode === "published" && feed.verification === "available";
  const activeFilters = verificationAvailable ? active : active.filter(label => label !== verificationFilter);
  const [order, setOrder] = useState("Best match");
  const [limit, setLimit] = useState(6);
  const [preferred, setPreferred] = useState<string[]>([]);
  const library = useLibrary();
  const marks = sample ? demo.marks : library;
  const saved = marks.house.filter(id => catalog.some(home => home.id === id));
  const tray = marks.tray.filter(id => catalog.some(home => home.id === id));
  const [message, setMessage] = useState("");
  const [withinBudget, setWithinBudget] = useState(false);
  const [rejecting, setRejecting] = useState("");
  const [rejectionReason, setRejectionReason] = useState<"too_expensive" | "too_small" | "wrong_area" | "commute" | "condition" | "other">("too_expensive");
  const budget = activeProfile?.recommendationsEnabled
    ? activeProfile.weeklyBudget ?? undefined
    : profile?.preferences?.budget;
  const fits = (home: Listing) => budget === undefined || weeklyCost(home) <= budget;
  const [onlySaved, setOnlySaved] = useState(false);
  const ready = sample || (library.ready && !library.busy);
  const results = useRef<HTMLElement>(null);
  const providers = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setOnlySaved(params.has("saved"));

  }, [catalog]);

  useEffect(() => {
    if (!verificationAvailable) setActive(current => current.filter(label => label !== verificationFilter));
  }, [verificationAvailable]);

  useEffect(() => {
    if (!where && !new URLSearchParams(location.search).has("saved"))
      setPreferred(activeProfile
        ? activeProfile.recommendationsEnabled ? activeProfile.preferredAreas : []
        : profile?.preferredAreas ?? []);
  }, [activeProfile, profile, where]);

  async function toggle(id: string, kind: "house" | "tray") {
    setMessage("");
    try {
      if (sample) {
        demo.toggle(kind, id);
        setMessage("Example selections last for this visit only.");
        return;
      }
      const listing = catalog.find(item => item.id === id);
      if (!listing || feed.mode !== "published") return;
      await library.toggle(kind, listing);
      if (kind==="house" && library.signedIn && !saved.includes(id)) void measure("save",[listing]);
      if (kind === "tray" && !tray.includes(id) && activeProfile) {
        try {
          await recordHousingFeedback(profile?.userId ?? null, activeProfile, {
            eventType: "shortlist_add",
            listingId: id,
            reason: null,
            observedWeeklyRentMinor: Math.round(listing.rent * 100),
            observedArea: listing.area,
            useful: null,
            suggestionKey: null,
          });
        } catch {
          setMessage("Home added, but opted-in preference activity could not be saved.");
        }
      }
      if (!library.signedIn) setMessage("Guest selections clear when you close or refresh this tab.");
    } catch {
      setMessage("Couldn’t update your selection. Please try again.");
    }
  }

  async function rejectListing(id: string) {
    const listing = catalog.find(item => item.id === id);
    if (!listing || feed.mode !== "published" || !activeProfile) return;
    try {
      const saved = await recordHousingFeedback(profile?.userId ?? null, activeProfile, {
        eventType: "recommendation_rejection",
        listingId: id,
        reason: rejectionReason,
        observedWeeklyRentMinor: Math.round(listing.rent * 100),
        observedArea: listing.area,
        useful: null,
        suggestionKey: null,
      });
      setMessage(saved ? "Private rejection reason recorded." :
        "Feedback permission is off or this guest profile cannot save activity.");
      setRejecting("");
    } catch {
      setMessage("Could not save your rejection reason. Please try again.");
    }
  }

  function reset() {
    setFields(initial);
    setSelectedArea("");
    setQuery(initial);
    setPreferred([]);
    setSource("");
    setActive([]);
    setOnlySaved(false);
    setWithinBudget(false);
    setLimit(6);
    setOrder("Best match");
  }

  const search = query.where.trim().toLowerCase();
  const entries = new Map(discovery?.map(record => [record.listingId,record]));
  function chooseArea(where: string) {
    setSelectedArea(where);
    setPreferred([]);
    setFields(current => ({ ...current, where }));
    setQuery(current => ({ ...current, where }));
    setLimit(6);
    results.current?.focus();
  }
  const eligible = catalog.filter(h =>
      (!query.move || h.move === query.move) && h.beds >= Number(query.beds) &&
      (!query.rent || h.rent <= Number(query.rent)) && (!source || source === h.source) &&
      (!onlySaved || saved.includes(h.id)) && (!withinBudget || fits(h)) &&
      Object.entries(filters).every(([label, test]) => !activeFilters.includes(label) || test(h))
  );
  const matches = eligible.filter(h => selectedArea
    ? h.area.trim().toLowerCase() === search
    : (!preferred.length || preferred.some(area => h.area.toLowerCase().includes(area.toLowerCase()))) &&
      (discovery ? locationMatches(search,h,entries.get(h.id)) : !search || `${h.name} ${h.area}`.toLowerCase().includes(search)));
  if (order === "Best match") matches.sort((a, b) => {
    if (activeProfile?.recommendationsEnabled) {
      const facts = (home: Listing) => ({
        weekly_rent: home.rent,
        bedrooms: home.beds,
        contract_weeks: home.weeks,
        bills_included: home.bills === 0,
        area: home.area,
      });
      const aFacts = facts(a);
      const bFacts = facts(b);
      const aViolations = evaluateHardConstraints(activeProfile.hardConstraints, aFacts)
        .filter(item => item.status === "violated").length;
      const bViolations = evaluateHardConstraints(activeProfile.hardConstraints, bFacts)
        .filter(item => item.status === "violated").length;
      if (aViolations !== bViolations) return aViolations - bViolations;
      const aScore = evaluateWeightedPreferences(activeProfile.weightedPreferences, aFacts).score ?? -1;
      const bScore = evaluateWeightedPreferences(activeProfile.weightedPreferences, bFacts).score ?? -1;
      if (aScore !== bScore) return bScore - aScore;
    }
    return budget === undefined ? 0 : Number(fits(b)) - Number(fits(a));
  });
  if (order === "Lowest rent") matches.sort((a,b) => a.rent - b.rent);
  if (order === "Lowest total") matches.sort((a,b) => total(a) - total(b));
  if (order === "Shortest commute") matches.sort((a,b) => parseInt(a.commute) - parseInt(b.commute));
  const selected = catalog.filter(h => tray.includes(h.id));
  const weeklyTotals = selected.map(home => Math.round(weeklyCost(home) * 100));
  const weeklyGap = selected.length > 1 ? (Math.max(...weeklyTotals) - Math.min(...weeklyTotals)) / 100 : 0;
  const compareHref = "/compare?homes=" + tray.join(",") + (feed.mode === "sample" ? "&sample=1" : "");
  function removeField(key: keyof typeof initial) {
    setQuery(current => ({ ...current, [key]: "" }));
    setFields(current => current[key] === query[key] ? { ...current, [key]: "" } : current);
  }
  const applied = [
    { label: selectedArea ? "area " + selectedArea : search && "location " + query.where.trim(),
      clear: () => { setSelectedArea(""); removeField("where"); } },
    { label: preferred.length ? "My areas" : "", clear: () => setPreferred([]) },
    { label: query.move, clear: () => removeField("move") },
    { label: query.beds && query.beds + "+ bedrooms", clear: () => removeField("beds") },
    { label: query.rent && "Up to £" + query.rent + "/wk", clear: () => removeField("rent") },
    { label: source, clear: () => setSource("") },
    ...activeFilters.map(label => ({ label, clear: () => setActive(current => current.filter(item => item !== label)) })),
  ].filter(item => item.label);
  const filterCount = applied.length;
  const filtered = withinBudget || preferred.length || source || activeFilters.length || onlySaved || Object.values(query).some(Boolean);

  return <>
    <section className="cw-wrap house-search" data-expanded={showFilters}>
      <div className="house-cover">
        <Image src="/landing/plan-houses.webp" alt="" width={960} height={540} sizes="(max-width:1400px) 92vw, 1248px" preload />
        <p className="cw-kicker">{sample ? "Example prices · Illustrative photos" : "Kribwise"}</p>
        <h1>{onlySaved ? "Saved homes" : "Homes to rent"}</h1>
      </div>
      {preview && profile?.userId && <IntentFilters account={profile.userId} apply={filters => setFields({
        ...initial, where: filters.location ?? "", beds: String(filters.minBedrooms ?? ""),
        rent: filters.maxWeeklyRentMinor === null ? "" : String(filters.maxWeeklyRentMinor / 100),
      })}/>}
      <form id="homes-search" onSubmit={e => {
        e.preventDefault();
        if (fields.where !== selectedArea) setSelectedArea("");
        setQuery(fields);
        if (fields.where.trim()) setPreferred([]);
        setLimit(6);
        results.current?.focus();
        results.current?.scrollIntoView();
      }}>
        <label>Location<input type="search" value={fields.where} placeholder={preferred.length ? "My areas" : discovery ? "Address or postcode" : "City, area or house"} onChange={e => setFields({...fields, where:e.target.value})} /></label>
        <label>Move in<select value={fields.move} onChange={e => setFields({...fields, move:e.target.value})}>
          <option value="">Any date</option>
          {Array.from(new Set(catalog.map(home => home.move))).sort((a,b) => Date.parse(a) - Date.parse(b)).map(month => <option key={month}>{month}</option>)}
        </select></label>
        <label>Min. bedrooms<select value={fields.beds} onChange={e => setFields({...fields, beds:e.target.value})}>
          <option value="">Any size</option>
          {Array.from({length: Math.max(6, Number(fields.beds))}, (_,i) => i+1).map(n => <option key={n} value={n}>{n+"+"}</option>)}
        </select></label>
        <label>Max rent (£/wk)<input type="number" inputMode="decimal" min="0" step="any" value={fields.rent} placeholder="Any rent" onChange={e => setFields({...fields, rent:e.target.value})} /></label>
        <button className="cw-pill blue">Search</button>
      </form>
      <div className="house-tools">
        <button className="feed-toggle" aria-controls="homes-search extra-filters" aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}>
          <FactIcon name="filters" />{showFilters ? "Hide filters" : "Filters"}{filterCount > 0 && ` (${filterCount})`}
        </button>
        <button aria-pressed={onlySaved} onClick={() => {setOnlySaved(!onlySaved); setLimit(6);}}>Saved ({saved.length})</button>
        {!!filtered && <button onClick={reset}>Clear all</button>}
        {feed.mode !== "sample" ? <Link href="/houses?sample=1">Example homes</Link> : demoSelected && <Link href="/houses">All listings</Link>}
      </div>
      <div id="extra-filters" className="feed-filters">
        <select aria-label="Listing source" value={source} onChange={e => {setSource(e.target.value); setLimit(6);}}>
          <option value="">All sources</option>
          {Object.keys(sources).map(name => <option key={name}>{name}</option>)}
        </select>
        <button onClick={() => providers.current?.showModal()}>View sites ↗</button>
        {(Object.keys(filters) as (keyof typeof filters)[]).map(label => <button key={label} aria-pressed={activeFilters.includes(label)}
          disabled={label === verificationFilter && !verificationAvailable}
          aria-describedby={label === verificationFilter && !verificationAvailable ? "verification-filter-status" : undefined}
          onClick={() => {setLimit(6); setActive(activeFilters.includes(label) ? activeFilters.filter(item => item !== label) : [...activeFilters,label]);}}>
          <FactIcon name={filterIcons[label]} />{label}
        </button>)}
        <button type="submit" form="homes-search" className="apply-home-filters">Apply filters →</button>
      </div>
      {!onlySaved && <PulseDiscoveryCarousel />}
      {!verificationAvailable && <p id="verification-filter-status" role="status">
        {sample ? "Verification is not available for example homes." : "Reviewed listing claim filtering is temporarily unavailable. Please try again later."}
      </p>}
      {discovery && <Discovery catalog={catalog} records={discovery}
        compare={{ ready, tray, toggle: id => void toggle(id, "tray") }} term={search} showRecords={!onlySaved && !withinBudget && !activeFilters.length && !source && !query.move && !query.beds && !query.rent}
        areaHomes={eligible} selectedArea={selectedArea} sample={sample} onArea={chooseArea}
        onSearch={filters => {
          const next = {
            ...initial,
            where: filters.location ?? "",
            beds: filters.minBedrooms === null ? "" : String(filters.minBedrooms),
            rent: filters.maxWeeklyRentMinor === null
              ? ""
              : String(filters.maxWeeklyRentMinor / 100),
          };
          setPreferred([]);
          setFields(next);
          setSelectedArea("");
          setQuery(next);
          setLimit(6);
          results.current?.focus();
          results.current?.scrollIntoView();
        }} />}
    </section>
    <dialog ref={providers} className="white" aria-labelledby="source-heading">
      <h2 id="source-heading">Listing sites</h2>
      <p>Browse current listings directly on each site.</p>
      {Object.entries(sources).map(([name,url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name} ↗</a>)}
      <button className="cw-pill dark" onClick={() => providers.current?.close()}>Close</button>
    </dialog>
    <section className="feed-results" ref={results} tabIndex={-1} id="comparisons" aria-label="House results">
      <div className="cw-wrap">
        {budget !== undefined && <div className="house-budget">
          <button aria-pressed={withinBudget} onClick={() => { setWithinBudget(!withinBudget); setLimit(6); }}>
            {withinBudget ? "✓ " : ""}Within {money(budget)}/wk incl. bills
          </button>
          <Link href="/profile?edit=budget">Edit budget</Link>
        </div>}
        <div className="feed-heading">
          <h2 aria-live="polite">{feed.mode === "unavailable" ? "Search unavailable" : <>{matches.length} {sample ? "example" : "home"}{matches.length === 1 ? "" : "s"} {preferred.length ? "in your areas" : search ? "matching “"+query.where+"”" : ""}</>}</h2>
          {matches.length > 0 && <label><span className="sr-only">Sort</span><select value={order} onChange={e => setOrder(e.target.value)}>
            {["Best match","Lowest rent","Lowest total","Shortest commute"].map(label => <option key={label}>{label}</option>)}
          </select></label>}
        </div>
        {applied.length > 0 && (
          <div className="applied-home-filters" role="group" aria-label="Applied filters">
            {applied.map(item => (
              <button key={item.label} type="button" aria-label={"Remove " + item.label}
                onClick={() => { item.clear(); setLimit(6); }}>
                {item.label}<span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}
        {message && <p role="status">{message}</p>}
        {!matches.length && <div className="feed-empty">
          <svg className="empty-homes-art" aria-hidden="true" viewBox="0 0 144 96">
            <circle cx="44" cy="44" r="39" fill="#ffda51" />
            <path fill="#ff79a8" d="M8 85V52l28-22 28 22v33Z" />
            <path fill="#304ffe" d="M46 85V42L84 9l38 33v43Z" />
            <path fill="white" d="M63 46h12v13H63zm23 0h12v13H86zM23 61h12v24H23z" />
            <circle cx="109" cy="61" r="18" fill="#e8f0ff" stroke="#12121b" strokeWidth="6" />
            <path d="m123 75 15 15" stroke="#12121b" strokeWidth="7" strokeLinecap="round" />
          </svg>
          <p role="status">{feed.mode === "unavailable" ? "Listings are temporarily unavailable." : !catalog.length ? "No homes have been published yet." : onlySaved ? "No saved homes match." : "No homes match these filters."}</p>
          {feed.mode === "unavailable" && <RetryListings />}
          {!catalog.length && !sample && <p><Link href="/houses?sample=1">Browse example homes →</Link></p>}
          <p><Link href="/create">Compare your own listings →</Link></p>
          {!!catalog.length && <button className="cw-pill dark" onClick={() => { reset(); results.current?.focus(); }}>Show all houses</button>}
        </div>}
        {onlySaved && <SavedCosts homes={matches.slice(0, limit)} />}
        {onlySaved && sample && matches.length >= 2 &&
          <Link className="cw-pill blue" href={"/compare?homes="+matches.map(home=>home.id).join(",")+"&sample=1"}>
            Compare saved examples ({matches.length}) →
          </Link>}
        <div className="feed-grid" data-saved={onlySaved}>
          {matches.slice(0,limit).map(h => {
            const approved = entries.get(h.id)?.photos?.[0];
            const cost = weeklyCost(h);
            const rentShare = cost ? Math.round(h.rent * 100) / Math.round(cost * 100) : 0;
            const favourite = saved.includes(h.id);
            const added = tray.includes(h.id);
            return <article key={h.id} data-selected={added}
              id={onlySaved ? `saved-${h.id}` : undefined} tabIndex={onlySaved ? -1 : undefined}>
              <div className="feed-photo">
                {sample ? <SamplePhotos home={h} /> : discovery ? approved ? <>
                  <Image unoptimized src={approved.src} alt={approved.alt} width={583} height={436}/>
                  <small className="feed-credit">{approved.credit}</small></> :
                  <div className="feed-no-photo">Photos unavailable</div> : h.imageUrl ? <Image unoptimized referrerPolicy="no-referrer" src={h.imageUrl} alt="" width={583} height={436} sizes="(max-width:600px) 91vw, (max-width:1000px) 44vw, 28vw" /> : <div className="feed-no-photo">Photos unavailable</div>}
                <span>{sample ? "Example" : h.source}</span>
                {discovery && (sample || approved) && <Link className="photo-passport" href={homePath(h)}
                  prefetch={false} aria-label={`View photos and details for ${h.name}`} />}
                <button disabled={!ready} title={favourite ? "Remove from saved homes" : "Save home"} aria-label={`Save ${h.name}`} aria-pressed={favourite} onClick={() => toggle(h.id,"house")}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill={favourite ? "currentColor" : "none"}><path d="M12 21 3.5 12.3C-2 6.5 6.3-.5 12 6c5.7-6.5 14 .5 8.5 6.3Z" /></svg>
                </button>
              </div>
              <div className="feed-details">
                <div className="feed-title">
                  <h3>{discovery ? <Link prefetch={false} href={homePath(h)}>{h.name}</Link> : h.name}</h3>
                  <span className="listing-total"><small>Rent + bills</small><strong className="display">{money(cost)}</strong>/wk</span>
                </div>
                {verificationAvailable && h.verifiedContributor && <span className="verified-contributor-badge">Reviewed listing claim · Not publisher identity verification</span>}
                <p className="feed-area"><FactIcon name="pin" />{h.area}</p>
                <div className="feed-facts">
                  <span><FactIcon name="bed" />{!discovery && h.beds === 1 ? "Studio" : h.beds+" bed"}</span>
                  <span><FactIcon name="calendar" />{h.move} · {h.weeks} weeks</span>
                  {h.garden && <span><FactIcon name="leaf" />Garden</span>}
                  {h.commute && <span><FactIcon name="clock" />{h.commute}</span>}
                </div>
                <div className="weekly-split" role="group" aria-label="Weekly rent and bills">
                  <div aria-hidden="true"><i style={{ width: `${100 * rentShare}%` }} /></div>
                  <span>{money(h.rent)} rent</span>
                  <span data-extra={h.bills > 0}>{h.bills ? money(h.bills) + " bills" : "Bills included"}</span>
                </div>
                <p className="feed-basis">{discovery ? "Rent basis unknown" : "Rent per person"}
                  {budget !== undefined && <span className="house-gap" data-over={!fits(h)}>
                    {fits(h) ? "Within budget" : money(cost - budget) + " over"}
                  </span>}
                </p>
                {onlySaved&&sample&&<CardPulse home={h} account={profile?.userId??null}/>}
                <div className="listing-links">
                  {discovery && <Link className="feed-passport" prefetch={false} href={homePath(h)}>Property Passport →</Link>}
                  <a href={h.listingUrl ?? sources[h.source]} target="_blank" rel="noopener noreferrer">{h.source} ↗</a>
                </div>
                {sample && <ContactShortcuts home={h}/>}
                <div className="house-actions">
                  <button className="cw-pill blue" disabled={!ready} aria-pressed={added} onClick={() => toggle(h.id,"tray")}>
                    {!added && <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 3v12M3 9h12" /></svg>}
                    {added ? "✓ Added" : "Add to compare"}
                  </button>
                </div>
                {process.env.NEXT_PUBLIC_LIVING_ENABLED === "true" && feed.mode === "published" && profile?.userId &&
                  <MoveIn id={h.id} name={h.name} />}
                {feed.mode === "published" && profile?.userId && activeProfile?.feedbackProcessingAllowed && (
                  <div className="housing-feedback">
                    {rejecting === h.id ? <>
                      <label>Why is this home unsuitable?
                        <select value={rejectionReason} onChange={event => setRejectionReason(event.target.value as typeof rejectionReason)}>
                          <option value="too_expensive">Too expensive</option>
                          <option value="too_small">Too small</option>
                          <option value="wrong_area">Wrong area</option>
                          <option value="commute">Commute does not work</option>
                          <option value="condition">Condition or features</option>
                          <option value="other">Other reason</option>
                        </select>
                      </label>
                      <button type="button" onClick={() => void rejectListing(h.id)}>Save private feedback</button>
                      <button type="button" onClick={() => setRejecting("")}>Cancel</button>
                    </> : <button type="button" onClick={() => setRejecting(h.id)}>Not suitable</button>}
                  </div>
                )}
              </div>
            </article>;
          })}
        </div>
        {limit < matches.length && <button className="cw-pill dark load-houses" onClick={() => setLimit(limit+6)}>Load more houses</button>}
        <FinancialPlanner homes={matches.slice(0, limit).map(h => ({name:h.name, rent:h.rent, bills:h.bills, perPerson:!discovery}))} />
        <Link className="feed-examples" href="/examples">Browse example comparisons →</Link>
        {selected.length > 0 && <div className="feed-selection" role="region" aria-label="Selected homes">
          <ul>
            {selected.map(home => {
              const photo = entries.get(home.id)?.photos?.[0];
              const src = sample ? listingPhoto(home.image) : discovery ? (photo?.credit ? null : photo?.src) : home.imageUrl;
              return <li key={home.id}>
                {src ? <Image src={src} alt="" width={40} height={40} unoptimized={!sample} referrerPolicy="no-referrer" />
                  : <span aria-hidden="true">{home.name.slice(0, 1)}</span>}
                <div><strong title={home.name}>{home.name}</strong>{money(weeklyCost(home))}/wk</div>
                <button disabled={!ready} aria-label={`Remove ${home.name} from comparison`}
                  onClick={() => void toggle(home.id, "tray")}>×</button>
              </li>;
            })}
          </ul>
          <span role="status" title="Highest minus lowest weekly rent and bills">
            {selected.length === 1 ? "Pick another home" : weeklyGap ? money(weeklyGap) + "/wk gap" : "Same weekly cost"}
          </span>
          {selected.length > 1 && <Link className="cw-pill yellow" href={compareHref}>Compare ({selected.length})</Link>}
          <button disabled={!ready} onClick={() => sample ? demo.clearTray() : library.clearTray().catch(() => setMessage("Couldn’t clear the selection."))}>Clear</button>
        </div>}
      </div>
    </section>
    <div className="cw-wrap"><ExplanationPanel area="homes" basis={feed.mode === "unavailable" ? "No current listings are available. This is general guidance." : feed.mode === "sample" ? "Example listings and prices." : "Prices shown on the listing cards."} /></div>
    {discovery && <div className="cw-wrap"><DiscoveryHelp /></div>}
    <section className="blue feed-import"><div className="cw-wrap">
      <h2>Paste a listing link</h2>
      <ListingEntry houses />
    </div></section>
  </>;
}
