"use client";

import Image from "next/image";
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
          <div className="compare-actions">
            <Link className="cw-pill blue" href="/houses">{houses.length >= 2 ? "Edit selection" : "Browse homes"} →</Link>
            <Link href="/create">Compare my homes</Link>
          </div>
        </div>
        <Image className="compare-photo" src="/landing/plan-examples.webp" alt="" width={960} height={540}
          sizes="(max-width:760px) 92vw, 490px" preload />
      </div>
    </section>
    {houses.length >= 2 && <HouseBreakdown enabled={enabled} houses={houses} />}
  </>;
}
