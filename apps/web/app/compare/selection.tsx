"use client";

import { GrowthContext } from "../growth-context";
import Link from "next/link";
import type { Feed } from "../../lib/server/listings";
import { catalog as samples } from "../houses/catalog";
import { HouseBreakdown } from "./compare-board";

export function Selection({ ids, feed, enabled }: { enabled: boolean; ids: string; feed: Feed }) {
  const catalog = feed.mode === "sample" ? samples : feed.listings;
  const requested = new Set(ids.split(","));
  const houses = catalog.filter(h => requested.has(h.id));
  return <>
    <section className="cream">
      <div className="cw-wrap compare-intro">
        <div>
          <p className="cw-kicker">Houses · {feed.mode === "sample" ? "Sample listings" : "Compare listings"}</p>
          <h1>{feed.mode === "unavailable" ? "Listings temporarily unavailable" : houses.length >= 2 ? "Your shortlist" : "Select at least two available houses"}</h1>
          <p>{houses.length >= 2 ? "See how rent, bills and contract length change what you’ll pay." :
            "Browse homes or add your own listings from any location."}</p>
        </div>
        <div className="compare-actions">
          <Link className="cw-pill blue" href={feed.mode === "sample" ? "/houses?sample=1" : "/houses"}>{houses.length >= 2 ? "Edit selection" : "Browse homes"} →</Link>
          <Link href="/create">Compare my homes</Link>
        </div>
      </div>
    </section>
    {feed.mode==="published" && houses.length>=2 && <div className="cw-wrap"><GrowthContext homes={houses}/></div>}
    {houses.length >= 2 && <HouseBreakdown enabled={enabled && feed.mode === "published"} houses={houses} />}
  </>;
}
