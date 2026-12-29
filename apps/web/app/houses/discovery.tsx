"use client";
import Link from "next/link";
import Image from "next/image";
import { listingPhoto } from "./catalog";
import { money } from "../flat-demo";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { DirectoryEntry } from "../../lib/server/homes";
import type { Listing } from "./catalog";
import { ExplanationPanel } from "../intelligence/explanation-panel";
import { ContextualAssistant } from "../intelligence/contextual-assistant";
import {
  housingSearchInterpretation,
  type HousingSearchInterpretation,
} from "@evolvaer/contracts";

export type SearchRecord = Pick<
  DirectoryEntry,
  "photos" | "label" | "address" | "postcode" | "propertyId" | "listingId"
>;
const compact = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]/gu, "");
export function locationMatches(term: string, home?: Listing, info?: SearchRecord) {
  const key = compact(term);
  return (
    !key ||
    compact([home?.name, home?.area, info?.label, info?.address, info?.postcode].join(" ")).includes(key)
  );
}
export function homePath(home: Listing) {
  return "/houses/" + (home.origin === "demo" ? "demo-" : "") + home.id;
}
const Recent = createContext<{ paths: string[]; clear: () => void; remember: (path: string) => void }>({
  paths: [], clear: () => {},
  remember: () => {},
});
export function RecentHomes({ children }: { children: ReactNode }) {
  const [paths, update] = useState<string[]>([]);
  const [remember] = useState(
    () => (path: string) => update((old) => [path, ...old.filter((item) => item !== path)].slice(0, 6)),
  );
  return <Recent.Provider value={{ paths, remember, clear: () => update([]) }}>{children}</Recent.Provider>;
}
export function ViewedHome({ path }: { path: string }) {
  const { remember } = useContext(Recent);
  useEffect(() => remember(path), [path, remember]);
  return null;
}
export function Discovery({
  catalog,
  areaHomes = catalog,
  selectedArea = "",
  sample,
  records,
  term,
  onArea,
  onSearch,
  showRecords,
  compare,
}: {
  catalog: Listing[];
  areaHomes?: Listing[];
  selectedArea?: string;
  sample?: boolean;
  records: SearchRecord[];
  term: string;
  onArea: (area: string) => void;
  onSearch: (filters: HousingSearchInterpretation["filters"]) => void;
  showRecords: boolean;
  compare?: { ready: boolean; tray: string[]; toggle: (id: string) => void };
}) {
  const { paths, clear } = useContext(Recent);
  const strip = useRef<HTMLUListElement>(null);
  function move(direction: number) {
    const row = strip.current;
    const card = row?.firstElementChild;
    if (!row || !card) return;
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    row.scrollBy({ left: direction * (card.getBoundingClientRect().width + gap) });
  }
  const [prompt, setPrompt] = useState("");
  const [searchStatus, setSearchStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const counts = new Map<string, { name: string; count: number }>();
  for (const home of areaHomes) {
    const name = home.area.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { name, count: 1 });
  }
  const areas = Array.from(counts.values());
  const standalone = records.filter((item) => !item.listingId);
  const listings = new Map(catalog.map(home => [homePath(home), home]));
  const archives = new Map(standalone.map(item => ["/houses/property-" + item.propertyId, item]));
  const recent = paths.filter(path => listings.has(path) || archives.has(path));
  const historical = standalone.filter((item) => locationMatches(term, undefined, item));
  const areaHint = areas.map(area => area.name.split(",")[0].trim())
    .find(name => /^[a-z][a-z' -]{1,48}$/i.test(name));
  const hints = [areaHint && "In " + areaHint, "2+ beds", "Up to £150/week"].filter(
    (hint): hint is string => !!hint,
  );
  function editPrompt(value: string) {
    setPrompt(value);
    setSearchStatus("");
  }
  async function interpret(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searching || !prompt.trim()) return;
    setSearching(true);
    setSearchStatus("");
    try {
      const response = await fetch("/api/assistant/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ question: prompt }),
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw Error("Could not interpret those search details.");
      const result = housingSearchInterpretation.parse(await response.json());
      if (Object.values(result.filters).every(value => value === null)) {
        setSearchStatus("Try “in Bristol”, “2 beds” or “£150/week”.");
        return;
      }
      onSearch(result.filters);
      setSearchStatus(result.clarification ?? result.notice);
    } catch {
      setSearchStatus("Kriby couldn’t read that search. Try again or use Filters.");
    } finally {
      setSearching(false);
    }
  }
  return (
    <div className="discover-homes">
      <details className="guided-search">
        <summary>
          <span aria-hidden="true">✦</span>
          <span><b>Search with Kriby</b><small>Describe what you need</small></span>
          <span aria-hidden="true">＋</span>
        </summary>
        <form className="kw-assistant-form" onSubmit={(event) => void interpret(event)}>
          <label className="sr-only" htmlFor="natural-housing-search">Describe the home you’re looking for</label>
          <textarea
            id="natural-housing-search"
            value={prompt}
            maxLength={300}
            rows={2}
            placeholder="Try 2 beds in Bristol under £200/week"
            readOnly={searching}
            onChange={(event) => editPrompt(event.target.value)}
          />
          <div className="kriby-hints" role="group" aria-label="Search suggestions">
            {hints.map(hint => {
              const parts = prompt.split(", ").filter(Boolean);
              const picked = parts.includes(hint);
              const next = (picked ? parts.filter(part => part !== hint) : [...parts, hint]).join(", ");
              return <button type="button" key={hint} aria-pressed={picked}
                disabled={searching || next.length > 300} onClick={() => editPrompt(next)}>
                {picked ? "✓" : "+"} {hint}
              </button>;
            })}
          </div>
          <button type="submit" disabled={searching || !prompt.trim()}>
            {searching ? "Searching…" : "Find homes →"}
          </button>
          {searchStatus && <p role="status">{searchStatus}</p>}
        </form>
      </details>
      {!!recent.length && (
        <nav className="recent-homes" aria-label="Recently viewed homes">
          <div className="recent-heading">
            <strong>Recently viewed</strong>
            <button type="button" aria-label="Clear history" onClick={clear}>Clear<span> history</span></button>
            {recent.length > 1 && <>
              <button type="button" aria-label="Previous homes" onClick={() => move(-1)}>←</button>
              <button type="button" aria-label="Next homes" onClick={() => move(1)}>→</button>
            </>}
          </div>
          <ul ref={strip}>
            {recent.map(path => {
              const home = listings.get(path);
              const record = home ? records.find(item => item.listingId === home.id) : archives.get(path);
              const example = home?.origin === "demo";
              const photo = record?.photos?.[0];
              const src = example ? listingPhoto(home.image) : photo?.src;
              const name = home?.name ?? record?.label;
              const added = home && compare?.tray.includes(home.id);
              return <li key={path}>
                <Link prefetch={false} href={path} aria-label={`Revisit ${name}`}>
                  {src ? <Image src={src} alt={example ? "" : photo?.alt ?? ""} width={320} height={180}
                    unoptimized={!example} /> : <span className="recent-empty">Photos unavailable</span>}
                  <strong>{name}</strong>
                  <small>{home ? (example ? "Example · " : "Rent · ") + money(home.rent) + "/wk" :
                    "Property record · Availability unknown"}</small>
                  {!example && photo && <small>{photo.credit}</small>}
                </Link>
                {home && compare && <button type="button" aria-pressed={!!added} disabled={!compare.ready}
                  aria-label={added ? `Remove ${name} from comparison` : `Add ${name} to compare`}
                  onClick={() => compare.toggle(home.id)}>
                  {added ? "✓ Added" : "+ Compare"}
                </button>}
              </li>;
            })}
          </ul>
        </nav>
      )}
      {!!areas.length && (
        <nav id="explore-areas" className="area-browser" aria-label="Explore areas">
          <div>
            <strong>Explore areas</strong>
            {areas.length > 6 && <button type="button" aria-controls="area-options" aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show fewer" : "All " + areas.length + " areas"}
            </button>}
          </div>
          <ul id="area-options" data-expanded={expanded}>
            {(expanded ? areas : areas.slice(0, 6)).map(({ name, count }) => {
              const selected = selectedArea.toLowerCase() === name.toLowerCase();
              return <li key={name}>
                <button type="button" aria-pressed={selected} onClick={() => onArea(selected ? "" : name)}>
                  <svg aria-hidden="true" viewBox="0 0 160 64" fill="currentColor">
                    <circle cx="120" cy="20" r="13" fill="#ffda51"/>
                    <path opacity=".3" d="M0 64V26h18v20h8V14h21v32h52V32h15v13h22V28h24v36Z"/>
                    <path d="M9 64V43l22-16 22 16v21M59 64V29L80 9l21 20v35M106 64V46l18-14 18 14v18"/>
                    <path stroke="white" strokeWidth="6" d="M22 47v7m15-7v17m34-32v7m17-7v7M71 48v7m17-7v16m30-14v7m12-7v14"/>
                  </svg>
                  <strong>{name}</strong>
                  <small>{selected && "✓ "}{count} {sample ? "example" : "listing"}{count !== 1 && "s"}</small>
                </button>
              </li>;
            })}
          </ul>
        </nav>
      )}
      {showRecords && !!historical.length && (
        <details open={!!term}>
          <summary>Property records ({historical.length}) · availability unknown</summary>
          <nav aria-label="Property records">
            {historical.map((item) => (
              <Link prefetch={false} key={item.propertyId} href={"/houses/property-" + item.propertyId}>
                {item.label}
              </Link>
            ))}
          </nav>
        </details>
      )}

    </div>
  );
}

export function DiscoveryHelp() {
  return (
      <details className="discovery-help">
        <summary>Search tips and housing questions</summary>
        <ExplanationPanel
          area="homes"
          landmarkLabel="Understanding search results"
          basis="Explore includes published rental listings and canonical property records. Availability, identity matches and listing details should be confirmed before acting."
        />
        <ContextualAssistant
          context={{ topic: "checks" }}
          headingTag="h2"
          heading="Ask a general housing question"
        />
      </details>
  );
}
