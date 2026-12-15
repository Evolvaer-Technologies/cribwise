"use client";

import { useEffect, useRef, useState } from "react";
import { ListingEntry } from "./listing-entry";
import { examples, money, people, total, useFlatDemo } from "./flat-demo";
import { SiteHeader, SiteFooter } from "./site-frame";
import Image from "next/image";
import Link from "next/link";
import { readLocalComparisons } from "../lib/local-comparisons";

const features = [
  ["Budget check", "Compare rent and estimated bills against your budget."],
  ["Commute", "Compare walking and bus times to campus."],
  ["Contract length", "Spot 44 vs 51 week lets at a glance."],
  ["Deposits", "Compare what you pay up front."],
  ["Viewing notes", "Save what you liked and what you still need to check for each home."],
];

const [oak, mill] = examples;
const saving = total(oak) - total(mill);

function Chart() {
  const [weekly, setWeekly] = useState(false);
  const maximum = weekly ? 200 : 8000;
  const period = weekly ? "per week" : "over the contract";
  return <figure className="cw-chart">
    <figcaption>Rent and bills · example</figcaption>
    <div className="cw-period" role="group" aria-label="Compare costs">
      <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>Full contract</button>
      <button aria-pressed={weekly} onClick={() => setWeekly(true)}>Per week</button>
    </div>
    <div className="cw-key"><span>Rent</span><span>Bills</span></div>
    <div className="cw-plot" aria-hidden="true">
      {[4,3,2,1,0].map(value =>
        <div className="cw-line" key={value}>{money(value * maximum / 4)}</div>)}
      <div className="cw-bars">
        {[oak, mill].map(house => {
          const amount = weekly ? house.rent + house.bills : total(house);
          return <div key={house.name} style={{height: 100 * amount / maximum + "%"}}>
            <i style={{height: 100 * house.bills / (house.rent + house.bills) + "%"}} />
            <b>{money(amount)}</b><span>{house.name}</span>
          </div>;
        })}
      </div>
    </div>
    <p className="sr-only" aria-live="polite">{[oak, mill].map(house =>
      `${house.name} costs ${money(weekly ? house.rent + house.bills : total(house))} ${period} including bills.`).join(" ")}</p>
  </figure>;
}

function StartComparison() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <div className="cw-actions">
      <button className="cw-pill blue" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>Paste a listing</button>
      <Link className="cw-pill white" href="/groups#shortlist">Try group voting</Link>
    </div>
    <dialog ref={dialog} className="cw-start" aria-labelledby="start-heading">
      <h2 id="start-heading">Add your first place</h2>
      <p>Paste a public listing link. You’ll be able to check the details and add a second place next.</p>
      <ListingEntry onStart={() => dialog.current?.close()} />
      <Link href="/create" onClick={() => dialog.current?.close()}>Enter details manually</Link>
      <button aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
    </dialog>
  </>;
}

function RecentComparison() {
  const [recent, setRecent] = useState<{ id: string; count: number } | null>(null);
  useEffect(() => {
    function refresh() {
      const items = readLocalComparisons();
      setRecent(items.length ? { id: items[0].id, count: items.length } : null);
    }
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  if (!recent) return null;
  return <div className="cw-wrap cw-resume">
    <span>{recent.count} {recent.count === 1 ? "comparison" : "comparisons"} saved in this browser</span>
    <Link href={`/my-comparisons/${encodeURIComponent(recent.id)}`}>Open latest →</Link>
    <Link href="/my-comparisons">My comparisons</Link>
  </div>;
}

export function Homepage() {
  const { houses, votes } = useFlatDemo();
  const voted = votes.filter(vote => vote !== null).length;
  return <div className="landing">
    <SiteHeader />
    <RecentComparison />
    <section className="cream">
      <div className="cw-wrap cw-hero">
        <div>
          <p className="cw-kicker">For students, by students</p>
          <h1>Find the house.<br />Split the bills.<br />Skip the drama.</h1>
          <p>Compare two student homes by rent, bills and travel time. See what each costs for the whole contract.</p>
          <StartComparison />
          <small>Compare for free. No account needed.</small>
        </div>
        <div className="cw-photo">
          <Image src="/landing/housemates.png" width={874} height={653} alt="Four housemates comparing listings over pizza" sizes="(max-width: 850px) 80vw, 40vw" preload />
          <Link href="/groups#shortlist" className="cw-sticker yellow">{voted} of {votes.length} housemates<br />have voted · demo</Link>
          <a href="#budget" className="cw-sticker white">{mill.name} · {mill.weeks} weeks<strong>{money(mill.rent + mill.bills)}/wk</strong><b>With bills · saves {money(saving)} vs {oak.name}</b></a>
        </div>
      </div>
    </section>
    <div className="cw-wrap cw-sites"><span>Example listing sites</span>{["Rightmove","SpareRoom","Amber","StuRents","OpenRent"].map(site => <b key={site}>{site}</b>)}</div>
    <section className="cw-wrap cw-section" id="how">
      <p className="cw-kicker">How it works</p>
      <h2>From 40 browser tabs<br />to one decision.</h2>
      <div className="cw-steps">
        <article className="blue"><h3>Paste</h3><p>Drop in a listing link. We’ll pull out rent, bills and contract length where available.</p>
          <ListingEntry /></article>
        <article className="yellow"><h3>Compare</h3><p>See the full cost over the whole contract, plus the commute to campus.</p>
          <Link href="/compare" className="white">{mill.name} · full contract<div><strong>{money(total(mill))}</strong><b>{mill.commute}</b></div></Link></article>
        <article className="pink"><h3>Decide</h3><p>Share with your group. Compare notes and agree on a place together.</p>
          <Link href="/groups#shortlist" className="white"><div className="cw-dots">{people.map(name => <i key={name} />)}</div>{voted} of {votes.length} voted · try the demo →</Link></article>
      </div>
    </section>
    <section className="blue" id="budget">
      <div className="cw-wrap cw-section cw-budget">
        <div><p className="cw-kicker">The real price</p>
          <h2>Which house costs less?</h2>
          <p>{mill.name} costs {money(mill.rent + mill.bills - oak.rent)} more each week with bills, but its {mill.weeks}-week contract saves you {money(saving)} compared with {oak.weeks} weeks at {oak.name}. Deposits are separate.</p>
          <Link className="cw-pill yellow" href="/compare">See the breakdown</Link>
        </div>
        <Chart />
      </div>
    </section>
    <section className="yellow">
      <div className="cw-wrap cw-section cw-group">
        <Image src="/landing/vote.png" width={653} height={874} sizes="(max-width: 850px) 90vw, 34vw" alt="Three students looking at a phone together" />
        <div><p className="cw-kicker">Group decisions · example</p>
          <h2>See where everyone stands.</h2>
          <ul>{people.map((name, i) => {
            const vote = votes[i];
            return <li key={name}><i />{name}<span>{vote === null ? "Waiting…" : houses[vote].name}</span></li>;
          })}</ul>
          <Link className="cw-pill dark" href="/groups#shortlist">{votes[3] === null ? "Try voting as Sam" : "Change Sam’s vote"}</Link>
        </div>
      </div>
    </section>
    <section className="cw-wrap cw-section">
      <p className="cw-kicker">Built for student life</p>
      <h2>Everything your house hunt needs.</h2>
      <div className="cw-features">{features.map(([title, text], i) =>
        <article className={["dark","pink","cream","cream","blue"][i]} key={title}><h3>{title}</h3><p>{text}</p></article>)}</div>
    </section>
    <section className="cw-wrap cw-questions" aria-labelledby="help-title">
      <h2 id="help-title">Before you compare</h2>
      <div>
        <details>
          <summary>Can I start without a listing link?</summary>
          <p>Yes. <Link href="/create">Enter two place names</Link> and leave anything you don’t know blank. You can add prices, photos and notes later.</p>
        </details>
        <details>
          <summary>What if a listing won’t import?</summary>
          <p>Some sites block imports or show several prices. Check the original listing and fill in any missing details, especially rent, bills and contract length.</p>
        </details>
        <details>
          <summary>What’s included in the total?</summary>
          <p>Contract rent is weekly rent multiplied by the number of weeks. In a saved comparison, use the cost planner to include estimated bills. Deposits appear separately.</p>
        </details>
        <details>
          <summary>Where are my comparisons saved?</summary>
          <p>They stay in this browser. Download a backup from <Link href="/my-comparisons">My comparisons</Link> before switching devices or clearing browser data. Your saved choice stays private when you share a copy with a group.</p>
        </details>
      </div>
    </section>
    <section className="dark">
      <div className="cw-wrap cw-section cw-end">
        <div><h2>Your next house is<br />one paste away.</h2><Link className="cw-pill yellow" href="/create">Compare two places</Link></div>
        <div aria-hidden="true" className="blue"><strong className="pink">Sorted.</strong></div>
      </div>
    </section>
    <SiteFooter />
  </div>;
}
