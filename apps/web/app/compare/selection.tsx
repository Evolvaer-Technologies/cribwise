"use client";

import Link from "next/link";
import { catalog } from "../houses/catalog";
import { HouseBreakdown } from "./compare-board";

export function Selection({ ids }: { ids: string }) {
  const requested = new Set(ids.split(","));
  const houses = catalog.filter(h => requested.has(h.id));
  return <>
    <section className="cream">
      <div className="cw-wrap compare-intro">
        <div>
          <p className="cw-kicker">Houses · Sample listings</p>
          <h1>{houses.length >= 2 ? "Your shortlist" : "Select at least two houses"}</h1>
          <p>Compare the full cost per person over each contract.</p>
          <Link className="cw-pill blue" href="/houses">Edit selection</Link>
        </div>
      </div>
    </section>
    {houses.length >= 2 && <HouseBreakdown houses={houses} />}
  </>;
}
