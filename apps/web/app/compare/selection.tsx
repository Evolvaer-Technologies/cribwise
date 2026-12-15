"use client";

import Link from "next/link";
import type { Feed } from "../../lib/server/listings";
import { catalog as samples } from "../houses/catalog";
import { HouseBreakdown } from "./compare-board";

export function Selection({ ids, feed }: { ids: string; feed: Feed }) {
  const catalog = feed.mode === "sample" ? samples : feed.listings;
  const requested = new Set(ids.split(","));
  const houses = catalog.filter(h => requested.has(h.id));
  return <>
    <section className="cream">
      <div className="cw-wrap compare-intro">
        <div>
          <p className="cw-kicker">Houses · {feed.mode === "sample" ? "Sample listings" : "Compare listings"}</p>
          <h1>{feed.mode === "unavailable" ? "Listings temporarily unavailable" : houses.length >= 2 ? "Your shortlist" : "Select at least two available houses"}</h1>
          <p>Compare the full cost per person over each contract.</p>
          <Link className="cw-pill blue" href="/houses">Edit selection</Link>
        </div>
      </div>
    </section>
    {houses.length >= 2 && <HouseBreakdown houses={houses} />}
  </>;
}
