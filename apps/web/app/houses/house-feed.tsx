"use client";

import { useLibrary } from "../library";

import type { Feed } from "../../lib/server/listings";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { money, total, useFlatDemo } from "../flat-demo";
import { ListingEntry } from "../listing-entry";
import { catalog as samples, sources, type Listing } from "./catalog";

const filters = {
  "Bills included": (h: Listing) => !h.bills,
  "Garden": (h: Listing) => h.garden,
  "Under 15 min to campus": (h: Listing) => parseInt(h.commute) < 15,
  "51 weeks": (h: Listing) => h.weeks === 51,
};
const initial = { where: "", move: "", beds: "", rent: "" };
const tones = ["blue", "yellow", "pink", "emerald", "dark", "blue"];

export function HouseFeed({ feed, where }: { feed: Feed; where: string }) {
  const { profile } = useFlatDemo();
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
  const saved = library.house.filter(id => catalog.some(home => home.id === id));
  const tray = library.tray.filter(id => catalog.some(home => home.id === id));
  const [message, setMessage] = useState("");
  const [onlySaved, setOnlySaved] = useState(false);
  const ready = library.ready && !library.busy;
  const results = useRef<HTMLElement>(null);
  const providers = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setOnlySaved(params.has("saved"));

  }, [catalog]);

  useEffect(() => {
    if (!where && !new URLSearchParams(location.search).has("saved")) setPreferred(profile?.preferredAreas ?? []);
  }, [profile, where]);

  async function toggle(id: string, kind: "house" | "tray") {
    setMessage("");
    try {
      await library.toggle(kind, id);
      if (!library.signedIn) setMessage("Guest selections clear when you close or refresh this tab.");
    } catch {
      setMessage("Couldn’t update your selection. Please try again.");
    }
  }

  function reset() {
    setFields(initial);
    setQuery(initial);
    setPreferred([]);
    setSource("");
    setActive([]);
    setOnlySaved(false);
    setLimit(6);
    setOrder("Best match");
  }

  const search = query.where.trim().toLowerCase();
  const matches = catalog.filter(h => {
    return (!preferred.length || preferred.some(area => h.area.toLowerCase().includes(area.toLowerCase()))) &&
      (!search || `${h.name} ${h.area}`.toLowerCase().includes(search)) &&
      (!query.move || h.move === query.move) && h.beds >= Number(query.beds) &&
      (!query.rent || h.rent <= Number(query.rent)) && (!source || source === h.source) &&
      (!onlySaved || saved.includes(h.id)) &&
      Object.entries(filters).every(([label, test]) => !active.includes(label) || test(h));
  });
  if (order === "Lowest rent") matches.sort((a,b) => a.rent - b.rent);
  if (order === "Lowest total") matches.sort((a,b) => total(a) - total(b));
  if (order === "Shortest commute") matches.sort((a,b) => parseInt(a.commute) - parseInt(b.commute));
  const selected = catalog.filter(h => tray.includes(h.id));
  const compareHref = "/compare?homes=" + tray.join(",");
  const filtered = preferred.length || source || active.length || onlySaved || Object.values(query).some(Boolean);

  return <>
    <section className="cream">
      <div className="cw-wrap feed-search">
        <p className="cw-kicker">Houses · {feed.mode === "sample" ? "Sample listings" : "Kribwise"}</p>
        <h1>Find a home to rent</h1>
        <form onSubmit={e => {
          e.preventDefault();
          setQuery(fields);
          if (fields.where.trim()) setPreferred([]);
          setLimit(6);
          results.current?.focus();
          results.current?.scrollIntoView();
        }}>
          <label>Where<input type="search" value={fields.where} placeholder={preferred.length ? "My areas" : "City, area or house"} onChange={e => setFields({...fields, where:e.target.value})} /></label>
          <label>Move in<select value={fields.move} onChange={e => setFields({...fields, move:e.target.value})}>
            <option value="">Any date</option>
            {Array.from(new Set(catalog.map(home => home.move))).map(month => <option key={month}>{month}</option>)}
          </select></label>
          <label>Min. bedrooms<select value={fields.beds} onChange={e => setFields({...fields, beds:e.target.value})}>
            <option value="">Any size</option>
            {[1,2,3,4,5,6].map(n => <option key={n} value={n}>{n+"+"}</option>)}
          </select></label>
          <label>Max rent (£/wk)<input type="number" min="0" step="any" value={fields.rent} placeholder="Any rent" onChange={e => setFields({...fields, rent:e.target.value})} /></label>
          <button className="cw-pill blue">Search</button>
        </form>
        <button className="feed-toggle" aria-controls="extra-filters" aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}>
          {showFilters ? "Hide filters" : "More filters"}{(source || active.length > 0 || onlySaved) && " (" + (Number(!!source) + active.length + Number(onlySaved)) + ")"}
        </button>
        <div id="extra-filters" className="feed-filters">
          <select aria-label="Listing source" value={source} onChange={e => {setSource(e.target.value); setLimit(6);}}>
            <option value="">All sources</option>
            {Object.keys(sources).map(name => <option key={name}>{name}</option>)}
          </select>
          {Object.keys(filters).map(label => <button key={label} aria-pressed={active.includes(label)}
            onClick={() => {setLimit(6); setActive(active.includes(label) ? active.filter(item => item !== label) : [...active,label]);}}>{label}</button>)}
          <button aria-pressed={onlySaved} onClick={() => {setOnlySaved(!onlySaved); setLimit(6);}}>Saved ({saved.length})</button>
          {!!filtered && <button onClick={reset}>Clear all</button>}
        </div>
      </div>
    </section>
    <div className="cw-wrap feed-tray yellow" data-empty={!selected.length}>
      <div aria-live="polite">
        <h2>{selected.length ? `${selected.length} selected for comparison` : "Compare your shortlist"}</h2>
        <p>{selected.length ? selected.map(h => h.name).join(" · ") : feed.mode !== "sample" ? "Select two or more houses to see their full contract costs." : "Compare sample houses here or visit the listing sites to look for live properties."}</p>
      </div>
      {selected.length >= 2 ? <Link className="cw-pill dark" href={compareHref}>Compare ({selected.length})</Link> :
        <button className="cw-pill dark" onClick={() => {setMessage("Choose at least two houses using Add to compare."); results.current?.scrollIntoView();}}>Compare</button>}
      <button className="cw-pill white" onClick={() => providers.current?.showModal()}>View sites ↗</button>
    </div>
    <dialog ref={providers} className="white" aria-labelledby="source-heading">
      <h2 id="source-heading">Listing sites</h2>
      <p>Browse current listings directly on each site.</p>
      {Object.entries(sources).map(([name,url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name} ↗</a>)}
      <button className="cw-pill dark" onClick={() => providers.current?.close()}>Close</button>
    </dialog>
    <section className="feed-results" ref={results} tabIndex={-1} id="comparisons" aria-label="House results">
      <div className="cw-wrap">
        <div className="feed-heading">
          <h2 aria-live="polite">{matches.length} {feed.mode === "sample" && "sample "}{matches.length === 1 ? "house" : "houses"} {preferred.length ? "in your areas" : search ? "matching “"+query.where+"”" : ""}</h2>
          <label>Sort <select value={order} onChange={e => setOrder(e.target.value)}>
            {["Best match","Lowest rent","Lowest total","Shortest commute"].map(label => <option key={label}>{label}</option>)}
          </select></label>
        </div>
        {message && <p role="status">{message}</p>}
        {!matches.length && <div className="feed-empty">
          <p>{feed.mode === "unavailable" ? "Listings are temporarily unavailable. Please try again later." : !catalog.length ? "No homes have been published yet." : onlySaved ? "No saved homes match this view. Use a heart to save a house." : "Try a different area or a higher rent limit."}</p>
          <p>Looking elsewhere? <Link href="/create">Compare your own listings from any location →</Link></p>
          <button className="cw-pill dark" onClick={reset}>Show all houses</button>
        </div>}
        <div className="feed-grid">
          {matches.slice(0,limit).map(h => {
            const favourite = saved.includes(h.id);
            const added = tray.includes(h.id);
            return <article key={h.id}>
              <div className="feed-photo">
                <Image unoptimized={!!h.imageUrl} referrerPolicy="no-referrer" src={h.imageUrl ?? `/houses/${h.image}.png`} alt="" width={583} height={436} sizes="(max-width:600px) 91vw, (max-width:1000px) 44vw, 28vw" />
                <span>via {h.source}</span>
                <button disabled={!ready} aria-label={`Save ${h.name}`} aria-pressed={favourite} onClick={() => toggle(h.id,"house")}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill={favourite ? "currentColor" : "none"}><path d="M12 21 3.5 12.3C-2 6.5 6.3-.5 12 6c5.7-6.5 14 .5 8.5 6.3Z" /></svg>
                </button>
              </div>
              <div className="feed-details">
                <h3>{h.name}</h3>
                <p>{h.area} · {h.beds === 1 ? "studio" : h.beds+" bed"}</p>
                <div><strong className="display">{money(h.rent)}</strong> per person / wk</div>
                <div className="feed-tags"><span data-extra={!!h.bills}>{h.bills ? `+ ${money(h.bills)} bills` : "Bills included"}</span><span>{h.commute}</span></div>
                <p>{h.move} · {h.weeks} weeks{h.garden ? " · Garden" : ""}</p>
                <button className={`cw-pill ${tones[h.image]}`} disabled={!ready} aria-pressed={added} onClick={() => toggle(h.id,"tray")}>{added ? "✓ Added to compare" : "Add to compare"}</button>
                <a href={h.listingUrl ?? sources[h.source]} target="_blank" rel="noopener noreferrer">Visit {h.source} ↗</a>
              </div>
            </article>;
          })}
        </div>
        {limit < matches.length && <button className="cw-pill dark load-houses" onClick={() => setLimit(limit+6)}>Load more houses</button>}
        <Link className="feed-examples" href="/examples">Browse example comparisons →</Link>
        {selected.length > 0 && <div className="feed-selection">
          <span>{selected.length} selected</span>
          {selected.length > 1 ? <Link className="cw-pill yellow" href={compareHref}>Compare ({selected.length})</Link> : <span>Pick another house</span>}
          <button disabled={!ready} onClick={() => library.clearTray().catch(() => setMessage("Couldn’t clear the selection."))}>Clear</button>
        </div>}
      </div>
    </section>
    <section className="blue feed-import"><div className="cw-wrap">
      <h2>Can’t find it here? Paste a link.</h2>
      <ListingEntry houses />
    </div></section>
  </>;
}
