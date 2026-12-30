"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { sampleComparisons } from "../lib/demo-comparison";

import type { PublicComparison, PublicOption } from "@evolvaer/contracts";
import { illustrativePercentages } from "../lib/sample-poll";
import { money } from "./flat-demo";
import { useAccount } from "./account-session";
import { useHousingProfiles } from "./housing-profiles";

type Match = (comparison: PublicComparison, option: PublicOption) => boolean;

function SampleCard({ comparison, index, highlight }: { comparison: PublicComparison; index: number; highlight?: Match }) {
  const [a, b] = illustrativePercentages(comparison.publicId);
  return (
    <article className="example-card">
      <div className="example-photos">
        {comparison.options.map(option => {
          const photo = option.gallery?.[0];
          return <div key={option.side}>
            {photo && <Image src={photo.url} alt="" width={330} height={300} sizes="(max-width:600px) 45vw, 210px" />}
            <b>{option.side}</b>
            {option.roomType && <span>{option.roomType}</span>}
          </div>;
        })}
      </div>
      <div className="example-copy">
        <h3>{comparison.title}</h3>
        <ul>{comparison.options.map(option => <li key={option.side}>
          <b>{option.side}</b>
          <span>{option.displayName}<small>{option.area?.split(",")[0]}</small>
            {highlight?.(comparison, option) && <small className="example-match">✓ Matches filters</small>}</span>
          {option.rent && <strong>{money(option.rent.amount)}/{option.rent.period === "week" ? "wk" : "mo"}</strong>}
        </li>)}</ul>
        <div className="example-poll">
          <span>Sample poll</span><b>A {a}%</b><b>B {b}%</b>
          <div aria-hidden="true"><span style={{width: a + "%"}} /></div>
        </div>
        <Link className={`cw-pill ${["blue", "yellow", "pink"][index % 3]}`}
          aria-label={`Open comparison: ${comparison.title}`} href={`/c/${comparison.publicId}`}>Open comparison →</Link>
      </div>
    </article>
  );
}

function SampleGrid({ title, items, highlight }: { title: string; items: PublicComparison[]; highlight?: Match }) {
  const [limit, setLimit] = useState(6);
  return <section className="sample-grid" aria-label={title}>
    <div className="feed-heading">
      <h3>{title}</h3>
      <span role="status">{items.length} {items.length === 1 ? "comparison" : "comparisons"}</span>
    </div>
    {items.length ? <div className="feed-grid">
      {items.slice(0,limit).map((item,index) => <SampleCard key={item.publicId} comparison={item} index={index} highlight={highlight} />)}
    </div> : <p>No matches here. Try another area or clear your filters.</p>}
    {limit < items.length && <button className="cw-pill dark load-houses" onClick={() => setLimit(limit + 6)}>Load more examples</button>}
  </section>;
}

export function ComparisonBrowse() {
  const { profile } = useAccount();
  const { activeProfile } = useHousingProfiles();
  const selected = activeProfile?.recommendationsEnabled
    ? activeProfile.preferredAreas
    : profile?.preferredAreas ?? null;
  const [query, setQuery] = useState("");
  const [maxRent, setMaxRent] = useState("");
  const [billsIncluded, setBillsIncluded] = useState(false);
  const [roomType, setRoomType] = useState("any");
  const [allAreas, setAllAreas] = useState(false);

  const search = query.trim().toLowerCase();
  const matches: Match = (item, option) =>
    (!maxRent || (option.rent?.period === "week" && option.rent.amount <= Number(maxRent))) &&
    (!billsIncluded || option.bills === "included") &&
    (roomType === "any" || !!option.roomType?.toLowerCase().includes(roomType)) &&
    [item.title, option.displayName, option.area ?? ""].some(text => text.toLowerCase().includes(search));
  const resultsFor = (match: Match) => sampleComparisons.filter(item => item.options.some(option => match(item, option)));
  const filtered = query !== "" || maxRent !== "" || billsIncluded || roomType !== "any";
  const filterKey = JSON.stringify([query, maxRent, billsIncluded, roomType]);
  return (
    <section className="feed-results" id="comparisons" aria-labelledby="browse-title">
      <div className="cw-wrap">
        <div className="examples-heading">
          <div><p className="cw-kicker">Sample homes</p><h2 id="browse-title">Explore comparisons</h2></div>
          <Link className="cw-pill white" href="/my-comparisons">My private comparisons →</Link>
          <Link className="cw-pill white" href="/register?from=examples">{selected?.length ? "Edit my areas" : "Choose my areas"}</Link>
        </div>
        <p>These homes, photos and poll results are illustrative. Filter by the features you need in at least one home.</p>
        <div className="example-search" role="search">
          <label>Search comparisons
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="House, area or question" />
          </label>
          <label>Max rent (£/wk)
            <input type="number" min="0" value={maxRent} onChange={event => setMaxRent(event.target.value)} placeholder="Any rent" />
          </label>
          <button className="cw-pill" aria-pressed={billsIncluded} onClick={() => setBillsIncluded(!billsIncluded)}>Bills included</button>
        </div>
        <div className="example-types" role="group" aria-label="Room type">
          {[["any", "Any room"], ["studio", "Studio"], ["en-suite", "En-suite"], ["private", "Private room"]].map(([value, label]) =>
            <button key={value} type="button" aria-pressed={roomType === value} onClick={() => setRoomType(value)}>{label}</button>
          )}
        </div>
        <div className="feed-filters">
          {!!selected?.length && <button aria-pressed={!allAreas} onClick={() => setAllAreas(!allAreas)}>{allAreas ? "Show my areas" : "Show all areas"}</button>}
          {filtered && <button onClick={() => { setQuery(""); setMaxRent(""); setBillsIncluded(false); setRoomType("any"); }}>Clear filters</button>}
        </div>
        {selected === null ? <p role="status">Loading comparisons…</p> : selected.length && !allAreas ? selected.map(area => {
          const inArea: Match = (item, option) => !!option.area?.toLowerCase().includes(area.toLowerCase()) && matches(item, option);
          return <SampleGrid key={area + filterKey} title={area} items={resultsFor(inArea)} highlight={filtered ? inArea : undefined} />;
        }) : <SampleGrid key={filterKey} title="All areas" items={resultsFor(matches)} highlight={filtered ? matches : undefined} />}
      </div>
    </section>
  );
}
