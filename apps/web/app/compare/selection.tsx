"use client";

import { GrowthContext } from "../growth-context";
import { RetryListings } from "../retry-listings";
import Link from "next/link";
import { CompareHero } from "./compare-hero";
import type { Feed } from "../../lib/server/listings";
import { catalog as samples } from "../houses/catalog";
import { HouseBreakdown } from "./compare-board";
import { PropertyChangePreview } from "../property-watching";
import { sampleCardPulseEnabled } from "../houses/property-pulse";

export function Selection({ ids, feed, enabled }: { enabled: boolean; ids: string; feed: Feed }) {
  const catalog = feed.mode === "sample" ? samples : feed.listings;
  const requested = new Set(ids.split(","));
  const houses = catalog.filter(h => requested.has(h.id));
  return <>
    <CompareHero>
      <div>
        <p className="cw-kicker">Houses · {feed.mode === "sample" ? "Sample listings" : "Compare listings"}</p>
        <h1>{feed.mode === "unavailable" ? "Listings temporarily unavailable" : houses.length >= 2 ? "Your shortlist" : "Select at least two available houses"}</h1>
        {houses.length < 2 && <p>Browse homes or add your own listings from any location.</p>}
      </div>
      <div className="compare-actions">
        <Link className="cw-pill blue" href={feed.mode === "sample" ? "/houses?sample=1" : "/houses"}>{houses.length >= 2 ? "Edit selection" : "Browse homes"} →</Link>
        {feed.mode === "sample" && houses.length >= 2 &&
          <Link href={"/budget?homes="+houses.map(home=>home.id).join(",")+"&sample=1"}>Check my budget →</Link>}
        {feed.mode === "unavailable" && <RetryListings />}
        <Link href="/create">Compare my homes</Link>
      </div>
    </CompareHero>
    {feed.mode==="published" && houses.length>=2 && <div className="cw-wrap"><GrowthContext homes={houses}/></div>}
    {feed.mode === "sample" && (!sampleCardPulseEnabled || houses.length < 2) && houses.slice(0, 2).map((house) => (
      <div className="cw-wrap" key={house.id}>
        <PropertyChangePreview propertyKey={house.id} title={house.name} />
      </div>
    ))}
    {houses.length >= 2 && <HouseBreakdown enabled={enabled && feed.mode === "published"} houses={houses} />}
  </>;
}
