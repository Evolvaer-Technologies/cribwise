"use client";

import { useEffect, useState } from "react";
import { catalog, sources, type Listing } from "./houses/catalog";
import { ListingEntry } from "./listing-entry";
import { examples, money, people, total, useFlatDemo } from "./flat-demo";
import { SiteHeader, SiteFooter } from "./site-frame";
import Image from "next/image";
import Link from "next/link";
import { readLocalComparisons } from "../lib/local-comparisons";

const listingSites = ["Rightmove", "SpareRoom", "Amber", "StuRents", "OpenRent"] as const;

const features = [
  {
    title: "Budget check", href: "/budget", colour: "dark",
    text: "Set a weekly limit and see which homes still fit once you add bills.",
    icon: "M20 8H5a2 2 0 0 1 0-4h13v4 M3 6v12a2 2 0 0 0 2 2h15V8 M20 12h-4a2 2 0 0 0 0 4h4",
  },
  {
    title: "Examples", href: "/examples", colour: "pink",
    text: "Compare 44 and 48 weeks. Adjust the bills to see which room costs less.",
    icon: "M4 4h6v16H4z M14 4h6v16h-6z M6 8h2 M16 8h2 M6 12h2 M16 12h2",
  },
  {
    title: "My group", href: "/groups#shortlist", colour: "cream",
    text: "Try a group vote and see which house your flatmates would pick.",
    icon: "M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4a4 4 0 0 1 0 7 M18 14q4 1 4 6",
  },
  {
    title: "Community", href: "/community", colour: "yellow",
    text: "Read student questions about deposits, landlords and life in a shared house.",
    icon: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2z M8 9h8 M8 13h5",
  },
  {
    title: "Browse houses", href: "/houses", colour: "blue",
    text: "Explore sample homes in Manchester and Salford. Filter by rent, bedrooms and travel time to campus.",
    icon: "M2 11 12 3l10 8 M5 9v12h5v-7h4v7h5V9",
  },
];

const [oak, mill] = examples;
const saving = total(oak) - total(mill);

function CostPreview() {
  const [homes, setHomes] = useState(catalog.slice(0, 2));
  const [weekly, setWeekly] = useState(false);
  const cost = (house: Listing) => weekly ? house.rent + house.bills : total(house);
  const difference = cost(homes[0]) - cost(homes[1]);
  const cheaper = homes[difference < 0 ? 0 : 1];
  const maximum = weekly ? 200 : Math.ceil(Math.max(...homes.map(cost)) / 2000) * 2000;
  const period = weekly ? "per week" : "over the contract";
  return <div className="cw-wrap cw-section cw-budget">
    <div>
      <p className="cw-kicker">The real price</p>
      <h2>Which house costs less?</h2>
      <p>Pick two example homes. See how bills and contract length change the answer.</p>
      <div className="cw-picks">
        {homes.map((home, index) => <label key={index}>
          <Image src={`/houses/${home.image}.png`} alt="" width={76} height={64} />
          <select aria-label={index === 0 ? "First home" : "Second home"} value={home.id}
            onChange={event => {
              const next = catalog.find(item => item.id === event.target.value);
              if (next) setHomes(homes.map((item, i) => i === index ? next : item));
            }}>
            {catalog.map(item => <option key={item.id} value={item.id} disabled={item === homes[1-index]}>{item.name}</option>)}
          </select>
          <span>{money(home.rent + home.bills)}/wk with bills · {home.weeks} weeks</span>
        </label>)}
      </div>
      <div className="cw-cost-links">
        <Link className="cw-pill yellow" href={`/compare?homes=${homes.map(home => home.id).join(",")}`}>See the breakdown</Link>
        <Link href="/houses">Browse houses →</Link>
      </div>
    </div>
    <figure className="cw-chart">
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
        {homes.map(house => {
          const amount = cost(house);
          return <div key={house.name} style={{height: 100 * amount / maximum + "%"}}>
            <i style={{height: 100 * house.bills / (house.rent + house.bills) + "%"}} />
            <b>{money(amount)}</b><span>{house.name}</span>
          </div>;
        })}
      </div>
    </div>
    <p className="sr-only" aria-live="polite">{homes.map(house =>
      `${house.name} costs ${money(cost(house))} ${period} including bills.`).join(" ")}</p>
    <p className="cw-result" aria-live="polite">{difference === 0
      ? `Both homes cost the same ${period}.`
      : <><strong>{cheaper.name}</strong> costs <strong>{money(Math.abs(difference))} less</strong> {period}.</>}</p>
    </figure>
  </div>;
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
  return <div className="landing cw-home">
    <SiteHeader />
    <RecentComparison />
    <section className="cream">
      <div className="cw-wrap cw-hero">
        <div>
          <p className="cw-kicker">For students, by students</p>
          <h1>Find the house.<br />Split the bills.<br />Skip the drama.</h1>
          <p>Compare two or more student homes by rent, bills and travel time. See what each costs for the whole contract.</p>
          <ListingEntry />
          <div className="cw-hero-links">
            <Link href="/create">Enter details manually</Link>
            <Link href="/examples">Try an example →</Link>
          </div>
          <small>Free to compare. No account needed.</small>
        </div>
        <div className="cw-photo">
          <Image src="/landing/housemates.png" width={874} height={653} alt="Four housemates comparing listings over pizza" sizes="(max-width: 850px) 80vw, 40vw" preload />
          <Link href="/groups#shortlist" className="cw-sticker yellow">{voted} of {votes.length} housemates<br />have voted · try voting →</Link>
          <a href="#budget" className="cw-sticker white">{mill.name} · {mill.weeks} weeks<strong>{money(mill.rent + mill.bills)}/wk</strong><b>With bills · saves {money(saving)} vs {oak.name}</b></a>
        </div>
      </div>
    </section>
    <div className="cw-wrap cw-sites">
      <span>Find a listing</span>
      {listingSites.map(site =>
        <a key={site} href={sources[site]} target="_blank" rel="noopener noreferrer">
          <b>{site}</b> <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>)}
    </div>
    <section className="cw-wrap cw-section" id="how">
      <Link className="cw-kicker cw-guide-link" href="/how-it-works">How it works →</Link>
      <h2>From 40 browser tabs<br />to one decision.</h2>
      <div className="cw-steps">
        <article className="blue"><h3>Paste</h3><p>Drop in a listing link. We’ll pull out rent, bills and contract length where available.</p>
          <ListingEntry /></article>
        <article className="yellow"><h3>Compare</h3><p>See the full cost over the whole contract, plus the commute to campus.</p>
          <Link href="/compare?homes=oak,mill" className="white">{mill.name} · full contract<div><strong>{money(total(mill))}</strong><b>{mill.commute}</b></div></Link></article>
        <article className="pink"><h3>Decide</h3><p>Share with your group. Compare notes and agree on a place together.</p>
          <Link href="/groups#shortlist" className="white"><div className="cw-dots">{people.map(name => <i key={name} />)}</div>{voted} of {votes.length} voted · try the demo →</Link></article>
      </div>
    </section>
    <section className="blue" id="budget">
      <CostPreview />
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
      <div className="cw-features">
        {features.map(({ title, href, colour, text, icon }) =>
          <Link className={colour} href={href} key={href}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={icon} />
            </svg>
            <h3>{title}</h3>
            <p>{text}</p>
            {href === "/houses" && <div className="cw-snapshots" aria-hidden="true">
              {[0, 3].map(photo => <Image key={photo} src={`/houses/${photo}.png`} width={180} height={150} alt="" />)}
            </div>}
          </Link>)}
      </div>
    </section>
    <section className="cw-wrap cw-questions" aria-labelledby="help-title">
      <h2 id="help-title">Before you compare</h2>
      <div>
        <details>
          <summary>Can I start without a listing link?</summary>
          <p>Yes. <Link href="/create">Enter at least two place names</Link> and leave anything you don’t know blank. You can add prices, photos and notes later.</p>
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
        <div><h2>Your next house is<br />one paste away.</h2><Link className="cw-pill yellow" href="/create">Compare houses</Link></div>
        <div aria-hidden="true" className="blue"><strong className="pink">Sorted.</strong></div>
      </div>
    </section>
    <SiteFooter />
  </div>;
}
