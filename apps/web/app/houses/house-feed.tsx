"use client";

import { measure } from "@/lib/growth";
import { MoveIn } from "../my-home/residence";
import "../my-home/living.css";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { FinancialPlanner } from "../financial-planner";
import { Discovery, DiscoveryHelp, homePath, locationMatches, type SearchRecord } from "./discovery";
import { useAccount } from "../account-session";
import { useLibrary } from "../library";
import { useHousingProfiles } from "../housing-profiles";
import { recordHousingFeedback } from "../../lib/housing-feedback";
import { evaluateHardConstraints, evaluateWeightedPreferences } from "../../lib/housing-preferences";

import type { Feed } from "../../lib/server/listings";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { money, total, useFlatDemo } from "../flat-demo";
import { ListingEntry } from "../listing-entry";
import { catalog as samples, listingPhoto, sources, type Listing } from "./catalog";

const filters = {
  "Bills included": (h: Listing) => !h.bills,
  "Garden": (h: Listing) => h.garden,
  "Under 15 min commute": (h: Listing) => parseInt(h.commute) < 15,
  "51 weeks": (h: Listing) => h.weeks === 51,
};
const initial = { where: "", move: "", beds: "", rent: "" };


export function HouseFeed({ feed, where, demoSelected, discovery }: { discovery?: SearchRecord[]; feed: Feed; where: string; demoSelected: boolean }) {
  const { profile } = useAccount();
  const { activeProfile } = useHousingProfiles();
  const demo = useFlatDemo();
  const sample = feed.mode === "sample";
  const catalog = feed.mode === "sample" ? samples : feed.listings;
  const [fields, setFields] = useState({ ...initial, where });
  const [query, setQuery] = useState({ ...initial, where });
  const [showFilters, setShowFilters] = useState(false);
  const [source, setSource] = useState("");
  const [active, setActive] = useState<string[]>([]);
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
  const weeklyCost = (home: Listing) => (Math.round(home.rent * 100) + Math.round(home.bills * 100)) / 100;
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
  const matches = catalog.filter(h => {
    return (!preferred.length || preferred.some(area => h.area.toLowerCase().includes(area.toLowerCase()))) &&
      (discovery ? locationMatches(search,h,entries.get(h.id)) : !search || `${h.name} ${h.area}`.toLowerCase().includes(search)) &&
      (!query.move || h.move === query.move) && h.beds >= Number(query.beds) &&
      (!query.rent || h.rent <= Number(query.rent)) && (!source || source === h.source) &&
      (!onlySaved || saved.includes(h.id)) && (!withinBudget || fits(h)) &&
      Object.entries(filters).every(([label, test]) => !active.includes(label) || test(h));
  });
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
  const compareHref = "/compare?homes=" + tray.join(",") + (feed.mode === "sample" ? "&sample=1" : "");
  const filterCount = active.length + [source, query.move, query.beds, query.rent].filter(Boolean).length;
  const filtered = withinBudget || preferred.length || source || active.length || onlySaved || Object.values(query).some(Boolean);

  return <>
    <section className="cw-wrap house-search" data-expanded={showFilters}>
      <div className="house-cover">
        <Image src="/landing/plan-houses.webp" alt="" width={960} height={540} sizes="(max-width:1400px) 92vw, 1248px" preload />
        <p className="cw-kicker">Homes · {feed.mode === "sample" ? "Example listings" : "Kribwise"}</p>
        <h1>Homes to rent</h1>
        <p>{feed.mode === "sample" ? "Explore sample prices and illustrative photos." : "Compare rent, bills and contract lengths."}</p>
      </div>
      <form onSubmit={e => {
        e.preventDefault();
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
          {[1,2,3,4,5,6].map(n => <option key={n} value={n}>{n+"+"}</option>)}
        </select></label>
        <label>Max rent (£/wk)<input type="number" inputMode="decimal" min="0" step="any" value={fields.rent} placeholder="Any rent" onChange={e => setFields({...fields, rent:e.target.value})} /></label>
        <button className="cw-pill blue">Search</button>
      </form>
      <div className="house-tools">
        <button className="feed-toggle" aria-controls="extra-filters" aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}>
          {showFilters ? "Hide filters" : "Filters"}{filterCount > 0 && ` (${filterCount})`}
        </button>
        <button aria-pressed={onlySaved} onClick={() => {setOnlySaved(!onlySaved); setLimit(6);}}>Saved ({saved.length})</button>
        {!!filtered && <button onClick={reset}>Clear all</button>}
        <button onClick={() => providers.current?.showModal()}>View sites ↗</button>
        {feed.mode !== "sample" ? <Link href="/houses?sample=1">Example homes</Link> : demoSelected && <Link href="/houses">All listings</Link>}
      </div>
      <div id="extra-filters" className="feed-filters">
        <select aria-label="Listing source" value={source} onChange={e => {setSource(e.target.value); setLimit(6);}}>
          <option value="">All sources</option>
          {Object.keys(sources).map(name => <option key={name}>{name}</option>)}
        </select>
        {Object.keys(filters).map(label => <button key={label} aria-pressed={active.includes(label)}
          onClick={() => {setLimit(6); setActive(active.includes(label) ? active.filter(item => item !== label) : [...active,label]);}}>{label}</button>)}
      </div>
      {discovery && <Discovery catalog={catalog} records={discovery} term={search} showRecords={!onlySaved && !withinBudget && !active.length && !source && !query.move && !query.beds && !query.rent}
        onArea={area => { reset(); setFields({...initial,where:area}); setQuery({...initial,where:area}); results.current?.focus(); }}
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
          <h2 aria-live="polite">{matches.length} {feed.mode === "sample" && "example "}{matches.length === 1 ? "house" : "houses"} {preferred.length ? "in your areas" : search ? "matching “"+query.where+"”" : ""}</h2>
          <label>Sort <select value={order} onChange={e => setOrder(e.target.value)}>
            {["Best match","Lowest rent","Lowest total","Shortest commute"].map(label => <option key={label}>{label}</option>)}
          </select></label>
        </div>
        {message && <p role="status">{message}</p>}
        {!matches.length && <div className="feed-empty">
          <p>{feed.mode === "unavailable" ? "Listings are temporarily unavailable. Please try again later." : !catalog.length ? "No homes have been published yet." : onlySaved ? "No saved homes match this view. Use a heart to save a house." : "Try a different area or a higher rent limit."}</p>
          <p>Looking elsewhere? <Link href="/create">Compare your own listings from any location →</Link></p>
          {!!catalog.length && <button className="cw-pill dark" onClick={reset}>Show all houses</button>}
        </div>}
        <div className="feed-grid">
          {matches.slice(0,limit).map(h => {
            const approved = entries.get(h.id)?.photos?.[0];
            const favourite = saved.includes(h.id);
            const added = tray.includes(h.id);
            return <article key={h.id} data-selected={added}>
              <div className="feed-photo">
                {discovery && !sample ? approved ? <>
                  <Image unoptimized src={approved.src} alt={approved.alt} width={583} height={436}/>
                  <small className="feed-credit">{approved.credit}</small></> :
                  <div className="feed-no-photo">Photos unavailable</div> : <Image unoptimized={!!h.imageUrl} referrerPolicy="no-referrer" src={h.imageUrl ?? listingPhoto(h.image)} alt="" width={583} height={436} sizes="(max-width:600px) 91vw, (max-width:1000px) 44vw, 28vw" />}
                <span>{sample ? "Example" : h.source}</span>
                {discovery && (sample || approved) && <Link className="photo-passport" href={homePath(h)}
                  prefetch={false} aria-label={`View photos and details for ${h.name}`} />}
                <button disabled={!ready} aria-label={`Save ${h.name}`} aria-pressed={favourite} onClick={() => toggle(h.id,"house")}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill={favourite ? "currentColor" : "none"}><path d="M12 21 3.5 12.3C-2 6.5 6.3-.5 12 6c5.7-6.5 14 .5 8.5 6.3Z" /></svg>
                </button>
              </div>
              <div className="feed-details">
                <div className="feed-title">
                  <h3>{discovery ? <Link prefetch={false} href={homePath(h)}>{h.name}</Link> : h.name}</h3>
                  <span><strong className="display">{money(h.rent)}</strong>/wk</span>
                </div>
                <p className="feed-area">{h.area}</p>
                <div className="feed-facts">
                  <span>{!discovery && h.beds === 1 ? "Studio" : h.beds+" bed"}</span>
                  <span>{h.weeks} weeks</span>
                  <span>{h.move}</span>
                  {h.garden && <span>Garden</span>}
                </div>
                <div className="feed-tags"><span data-extra={!!h.bills}>{h.bills ? `+ ${money(h.bills)} bills` : "Bills included"}</span>{h.commute && <span>{h.commute}</span>}</div>
                {budget !== undefined && <span className="house-gap" data-over={!fits(h)}>
                  {money(weeklyCost(h))}/wk with bills · {fits(h) ? "Within budget" : money(weeklyCost(h) - budget) + " over"}
                </span>}
                <p className="feed-basis">{discovery ? "Rent basis unknown" : "Rent per person"}
                  {h.bills > 0 && budget === undefined && ` · ${money(weeklyCost(h))}/wk with bills`}</p>
                {discovery && <Link className="feed-passport" prefetch={false} href={homePath(h)}>View Property Passport →</Link>}
                <div className="house-actions">
                  <button className="cw-pill blue" disabled={!ready} aria-pressed={added} onClick={() => toggle(h.id,"tray")}>{added ? "✓ Added" : "Add to compare"}</button>
                  <a href={h.listingUrl ?? sources[h.source]} target="_blank" rel="noopener noreferrer">{h.source} ↗</a>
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
        {selected.length > 0 && <div className="feed-selection">
          <details><summary>{selected.length} selected</summary><p>{selected.map(h => h.name).join(" · ")}</p></details>
          {selected.length > 1 ? <Link className="cw-pill yellow" href={compareHref}>Compare ({selected.length})</Link> : <span>Pick another house</span>}
          <button disabled={!ready} onClick={() => sample ? demo.clearTray() : library.clearTray().catch(() => setMessage("Couldn’t clear the selection."))}>Clear</button>
        </div>}
      </div>
    </section>
    <div className="cw-wrap"><ExplanationPanel area="homes" basis={feed.mode === "unavailable" ? "No current listings are available. This is general guidance." : feed.mode === "sample" ? "Example listings and prices." : "Prices shown on the listing cards."} /></div>
    {discovery && <div className="cw-wrap"><DiscoveryHelp /></div>}
    <section className="blue feed-import"><div className="cw-wrap">
      <h2>Can’t find it here? Paste a link.</h2>
      <ListingEntry houses />
    </div></section>
  </>;
}
