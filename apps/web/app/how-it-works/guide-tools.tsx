"use client";

import Link from "next/link";
import { useState } from "react";
import { money, total } from "../flat-demo";
import { catalog } from "../houses/catalog";
import { useLibrary } from "../library";

export function GuideActions() {
  const { work, signedIn } = useLibrary();
  return <div className="walk-actions">
    <Link className="cw-pill blue" href="/create">{work.draft ? "Resume comparison" : "Start a comparison"} →</Link>
    <Link href="/c/demo">View a sample comparison</Link>
    {!signedIn && <small>Try it as a guest. <Link href="/login">Sign in</Link> before starting to save or export.</small>}
  </div>;
}

const pair = catalog.slice(0, 2);

export function RentExample() {
  const [weekly, setWeekly] = useState(true);
  const amounts = pair.map(home => weekly ? home.rent + home.bills : total(home));
  const gap = amounts[0] - amounts[1];
  return <div className="walk-calculator">
    <div role="group" aria-label="Compare rent and bills">
      <button aria-pressed={weekly} onClick={() => setWeekly(true)}>Weekly</button>
      <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>Full contract</button>
    </div>
    {pair.map((home, index) =>
      <div className="walk-row" key={home.id}>
        <div><strong>{home.name}</strong><small>{money(home.rent + home.bills)} × {home.weeks} weeks</small></div>
        <b>{money(amounts[index])}</b>
      </div>)}
    <p aria-live="polite">{gap === 0 ? "Both homes cost the same" :
      `${pair[gap < 0 ? 0 : 1].name} costs ${money(Math.abs(gap))} less`} {weekly ? "per week" : "over the contract"}.</p>
    <Link href={`/compare?homes=${pair.map(h => h.id).join(",")}&sample=1`}>See the full breakdown →</Link>
  </div>;
}
