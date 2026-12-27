"use client";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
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
const Recent = createContext<{ paths: string[]; remember: (path: string) => void }>({
  paths: [],
  remember: () => {},
});
export function RecentHomes({ children }: { children: ReactNode }) {
  const [paths, update] = useState<string[]>([]);
  const [remember] = useState(
    () => (path: string) => update((old) => [path, ...old.filter((item) => item !== path)].slice(0, 6)),
  );
  return <Recent.Provider value={{ paths, remember }}>{children}</Recent.Provider>;
}
export function ViewedHome({ path }: { path: string }) {
  const { remember } = useContext(Recent);
  useEffect(() => remember(path), [path, remember]);
  return null;
}
export function Discovery({
  catalog,
  records,
  term,
  onArea,
  onSearch,
  showRecords,
}: {
  catalog: Listing[];
  records: SearchRecord[];
  term: string;
  onArea: (area: string) => void;
  onSearch: (filters: HousingSearchInterpretation["filters"]) => void;
  showRecords: boolean;
}) {
  const { paths } = useContext(Recent);
  const [prompt, setPrompt] = useState("");
  const [searchStatus, setSearchStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const areas = Array.from(new Set(catalog.map((item) => item.area))).slice(0, 6);
  const standalone = records.filter((item) => !item.listingId);
  const names = new Map(catalog.map((home) => [homePath(home), home.name]));
  for (const item of standalone) names.set("/houses/property-" + item.propertyId, item.label!);
  const recent = paths.filter((path) => names.has(path));
  const historical = standalone.filter((item) => locationMatches(term, undefined, item));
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
      onSearch(result.filters);
      setSearchStatus(result.clarification ?? result.notice);
    } catch (error) {
      setSearchStatus(error instanceof Error ? error.message : "Could not interpret those search details.");
    } finally {
      setSearching(false);
    }
  }
  return (
    <div className="discover-homes">
      <details className="guided-search">
        <summary>Describe what you need</summary>
        <form className="kw-assistant-form" onSubmit={(event) => void interpret(event)}>
          <label htmlFor="natural-housing-search">Describe the home you’re looking for</label>
          <textarea
            id="natural-housing-search"
            value={prompt}
            maxLength={300}
            rows={2}
            placeholder="For example: 2 bedrooms near Bristol, under £200 per week"
            onChange={(event) => setPrompt(event.target.value)}
          />
          <button type="submit" disabled={searching || !prompt.trim()}>
            {searching ? "Interpreting…" : "Interpret search"}
          </button>
          {searchStatus && <p role="status">{searchStatus}</p>}
        </form>
      </details>
      {!!recent.length && (
        <nav aria-label="Recently viewed homes">
          <strong>Recently viewed</strong>
          {recent.map((path) => (
            <Link prefetch={false} key={path} href={path}>
              {names.get(path)}
            </Link>
          ))}
        </nav>
      )}
      {!!areas.length && (
        <nav aria-label="Explore areas">
          <strong>Explore areas</strong>
          {areas.map((area) => (
            <button type="button" key={area} onClick={() => onArea(area)}>
              {area}
            </button>
          ))}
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
