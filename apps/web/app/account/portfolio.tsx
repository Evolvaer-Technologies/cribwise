"use client";

import { CheckPulse } from "../pulse-studio/selection";
import { studioEnabled } from "../pulse-studio/service";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { publishedListings, publicHttps, type VerificationListing } from "../profile/verification-listings";
import { claimStates, type Claim } from "./claim-summary";

function Cover({src}: {src?:string}) {
  const [failed,setFailed] = useState(false);
  return <div className="portfolio-cover" aria-hidden="true">
    {src && publicHttps(src) && !failed ?
      <Image src={src} width={480} height={180} alt="" unoptimized loading="lazy"
        referrerPolicy="no-referrer" onError={()=>setFailed(true)}/> :
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M6 55h52M12 55V17L35 8v47m0-34 17 5v29M19 23h8m-8 9h8m-8 9h8m14-9h5m-5 9h5"/>
      </svg>}
  </div>;
}

export function Portfolio({ records, agent, passports }: {
  records: Claim[]; agent: boolean; passports: boolean;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [recordFilter,setRecordFilter] = useState("");
  const [limit, setLimit] = useState(12);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    records: Claim[]; listings: Map<string, VerificationListing> | null;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    async function load() {
      const listings = new Map<string, VerificationListing>();
      for (let i = 0; i < records.length; i += 40) {
        const ids = records.slice(i, i + 40).map(item => item.listingId);
        const rows = await publishedListings(undefined, { ids, signal });
        for (const row of rows) listings.set(row.id.toLowerCase(), row);
      }
      return listings;
    }
    void load().catch(() => null).then(listings => {
      if (!controller.signal.aborted) setResult({ records, listings });
    });
    return () => controller.abort();
  }, [records, attempt]);

  const listings = result?.records === records ? result.listings : undefined;
  const query = search.trim().toLowerCase();
  const matches = records.filter(({ listingId, status }) => {
    const row = listings?.get(listingId);
    if (listings && recordFilter && (recordFilter==="found")!==Boolean(row)) return false;
    return (!filter || filter === status) &&
      [listingId, row?.name, row?.area, row?.source].join(" ").toLowerCase().includes(query);
  });
  return <section className="portfolio" aria-labelledby="portfolio-title">
    <h2 className="display" id="portfolio-title" tabIndex={-1}>{agent ? "Claims for represented listings" : "Claims for your listings"}</h2>
    {agent && <p>These claims belong to your account. They don’t establish ownership or permission to act for a client.</p>}
    <p>Read-only · Move-in dates are advertised, not confirmed.</p>
    {listings === undefined && <p role="status">Loading public listings…</p>}
    {listings === null && <div role="alert">Couldn’t load public listings.{" "}
      <button className="cw-pill blue" onClick={() => { setResult(undefined); setAttempt(n => n + 1); }}>Retry listings</button>
    </div>}
    <div className="portfolio-tools claim-tools">
      <input type="search" aria-label="Search claims" placeholder="Name, area, source or reference"
        value={search} onChange={e => { setSearch(e.target.value); setLimit(12); }} />
      <select aria-label="Claim status" value={filter} onChange={e => { setFilter(e.target.value); setLimit(12); }}>
        <option value="">All claims</option>
        {claimStates.map(state => <option key={state} value={state}>{state[0].toUpperCase() + state.slice(1)}</option>)}
      </select>
      <select aria-label="Public listing record" disabled={!listings} value={recordFilter}
        onChange={e=>{setRecordFilter(e.target.value);setLimit(12);}}>
        <option value="">All records</option>
        <option value="found">Record found</option>
        <option value="missing">Record missing</option>
      </select>
    </div>
    <div className="portfolio-results"><p role="status">{matches.length ? `${matches.length} of ${records.length} claims` : "No matching claims"}</p>
      {(search || filter || recordFilter) && <button type="button" onClick={()=>{setSearch("");setFilter("");setRecordFilter("");setLimit(12);}}>Reset filters</button>}
    </div>
    <div className="portfolio-grid">
      {matches.slice(0, limit).map(({ listingId, status, reviewedAt }) => {
        const row = listings?.get(listingId);
        return <article key={listingId} className="portfolio-card">
          <Cover key={row?.image_url} src={row?.image_url}/>
          <div className="portfolio-meta">
            <strong data-state={status}>Claim · {status}</strong>
            <small>Ref · {listingId.slice(-8)}</small>
          </div>
          <h3 className="display">{row?.name ?? (listings ? "Listing unavailable" : "Listing reference")}</h3>
          {row && <>
            <p>{row.area}</p>
            <dl className="portfolio-facts">
              <div><dt>Beds</dt><dd>{row.beds}</dd></div>
              <div><dt>Weeks</dt><dd>{row.weeks}</dd></div>
              <div><dt>Move-in</dt><dd>{row.move}</dd></div>
            </dl>
            <small>{row.source}</small>
          </>}
          <p className="portfolio-availability">Availability unconfirmed</p>
          <details>
            <summary>Claim details</summary>
            <p>Listing reference</p><code>{listingId}</code>
            {reviewedAt && <p>Reviewed {new Date(reviewedAt).toLocaleDateString("en-GB")}</p>}
            <p>{status==="pending" ? "Awaiting review." : status==="verified" ? "Claim reviewed. Editing and publishing are unavailable." : "Check your contributor review for next steps."}</p>
          </details>
          <div className="portfolio-links">
          {row && (passports
            ? <Link className="cw-pill blue" prefetch={false} href={`/houses/${listingId}`}>Property Passport →</Link>
            : <a className="cw-pill blue" href={row.listing_url} rel="noopener noreferrer" target="_blank">View on {row.source} ↗</a>)}
          {studioEnabled && row && status==="verified" && <CheckPulse id={listingId}/>}
          </div>
        </article>;
      })}
    </div>
    {matches.length > limit && <button className="cw-pill blue" onClick={() => setLimit(n => n + 12)}>Show more claims</button>}
  </section>;
}
