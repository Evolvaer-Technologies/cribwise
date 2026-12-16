"use client";

import { useLibrary } from "./library";

import type { Feed } from "../lib/server/listings";

import { useState } from "react";
import { catalog as samples, sources, type Listing } from "./houses/catalog";
import { ListingEntry } from "./listing-entry";
import { money, people, total, useFlatDemo } from "./flat-demo";
import { SiteHeader, SiteFooter } from "./site-frame";
import Image from "next/image";
import Link from "next/link";


const listingSites = ["Rightmove", "SpareRoom", "Amber", "StuRents", "OpenRent"] as const;

const features = [
  {
    title: "Budget check", href: "/budget", photo: "budget",
    text: "Set a weekly limit and see which homes still fit once you add bills.",
  },
  {
    title: "Examples", href: "/examples", photo: "examples",
    text: "Compare 44 and 48 weeks. Adjust the bills to see which room costs less.",
  },
  {
    title: "My group", href: "/groups#shortlist", photo: "group",
    text: "Try a group vote and see which house your flatmates would pick.",
  },
  {
    title: "Community", href: "/community", photo: "community",
    text: "Read renters’ questions about deposits, landlords and life in a shared house.",
  },
  {
    title: "Browse houses", href: "/houses", photo: "houses",
    text: "Search by city or area, filter by rent and bedrooms, and shortlist homes to compare.",
  },
];

function CostPreview({ catalog, sample }: { catalog: Listing[]; sample: boolean }) {
  const [ids, setIds] = useState(() => catalog.slice(0, 2).map(h => h.id));
  const homes = ids.every(id => catalog.some(home => home.id === id))
    ? ids.map(id => catalog.find(home => home.id === id)!)
    : catalog.slice(0, 2);
  const [weekly, setWeekly] = useState(false);
  const cost = (house: Listing) => weekly ? house.rent + house.bills : total(house);
  const difference = cost(homes[0]) - cost(homes[1]);
  const cheaper = homes[difference < 0 ? 0 : 1];
  const interval = weekly ? 100 : 2000;
  const maximum = Math.ceil(Math.max(...homes.map(cost)) / interval) * interval;
  const period = weekly ? "per week" : "over the contract";
  return <div className="cw-wrap cw-section cw-budget">
    <div>
      <p className="cw-kicker">The real price</p>
      <h2>Which house costs less?</h2>
      <p>Pick two {sample && "example "}homes. See how bills and contract length change the answer.</p>
      <div className="cw-picks">
        {homes.map((home, index) => <label key={index}>
          <Image unoptimized={!!home.imageUrl} referrerPolicy="no-referrer" src={home.imageUrl ?? `/houses/${home.image}.png`} alt="" width={76} height={64} />
          <select aria-label={index === 0 ? "First home" : "Second home"} value={home.id}
            onChange={event => {
              const next = catalog.find(item => item.id === event.target.value);
              if (next) setIds(homes.map((item, i) => i === index ? next.id : item.id));
            }}>
            {catalog.map(item => <option key={item.id} value={item.id} disabled={item === homes[1-index]}>{item.name}</option>)}
          </select>
          <span>{money(home.rent + home.bills)}/wk with bills · {home.weeks} weeks</span>
        </label>)}
      </div>
      <div className="cw-cost-links">
        <Link className="cw-pill yellow" href={`/compare?homes=${homes.map(home => home.id).join(",")}${sample ? "&sample=1" : ""}`}>See the breakdown</Link>
        <Link href="/houses">Browse houses →</Link>
      </div>
    </div>
    <figure className="cw-chart">
    <figcaption>Rent and bills{sample && " · example"}</figcaption>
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
          return <div key={house.id} style={{height: 100 * amount / maximum + "%"}}>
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
  const { comparisons, signedIn } = useLibrary();
  const recent = comparisons.length ? { id: comparisons[0].id, count: comparisons.length } : null;
  if (!recent) return null;
  return <div className="cw-wrap cw-resume">
    <span>{recent.count} {recent.count === 1 ? "comparison" : "comparisons"} {signedIn ? "in your account" : "in this tab"}</span>
    <Link href={`/my-comparisons/${encodeURIComponent(recent.id)}`}>Open latest →</Link>
    <Link href="/my-comparisons">My comparisons</Link>
  </div>;
}

export function Homepage({ feed }: { feed: Feed }) {
  const { work: { draft }, signedIn } = useLibrary();
  const catalog = feed.mode === "sample" ? samples : feed.listings;
  const sample = feed.mode !== "published" || catalog.length < 2;
  const preview = sample ? samples : catalog;
  const [higher, lower] = preview.slice(0, 2).sort((a, b) => total(b) - total(a));
  const saving = total(higher) - total(lower);
  const { houses, votes } = useFlatDemo();
  const voted = votes.filter(vote => vote !== null).length;
  return <div className="landing cw-home">
    <section className="rental-hero" aria-labelledby="hero-heading">
      <Image className="rental-scene" src="/landing/housemates.png" alt="" fill sizes="(max-width: 640px) 640px, 100vw" preload />
      <SiteHeader />
      <div className="rental-content">
        <h1 id="hero-heading">Find your next home.<br />Compare the full cost.</h1>
        <ListingEntry search />
        <div className="rental-links">
          <Link href="/create">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M17 4l3 3M9 15l1-4 9-9 3 3-9 9z" /></svg>
            {draft ? `Resume · Step ${draft.step + 1} of 4` : "Enter manually"}
          </Link>
          <Link href={feed.mode === "published" && catalog.length ? "/houses" : "/examples"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10l9-7 9 7v11h-7v-7h-4v7H3z" /></svg>
            {feed.mode === "published" && catalog.length ? "Browse homes" : "Try an example"}
          </Link>
          <Link href={draft ? "/my-comparisons" : "/how-it-works"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-9v.5" /></svg>
            {draft ? "My comparisons" : "How it works"}
          </Link>
        </div>
      </div>
    </section>
    {!signedIn && <p className="rental-note">Compare free as a guest. <Link href="/login">Sign in</Link> to save or export.</p>}
    <RecentComparison />
    <nav className="cw-wrap cw-journey" aria-label="Homepage sections">
      <a href="#find">Find a home</a>
      <a href="#budget">Compare costs</a>
      <a href="#decide">Decide</a>
    </nav>
    <section id="find" className="cw-wrap listing-banner" aria-labelledby="listing-title">
      <Image src="/houses/2.png" alt="" fill sizes="(max-width: 850px) 92vw, 1088px" />
      <h2 id="listing-title">Find a listing</h2>
      <div className="listing-options">
        <Link className="listing-local" href="/houses">Browse Kribwise homes <span aria-hidden="true">→</span></Link>
        <details onKeyDown={event => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary>Other listing sites</summary>
          <div>
            {listingSites.map(site =>
              <a key={site} href={sources[site]} target="_blank" rel="noopener noreferrer">
                {site}
                <span className="sr-only"> (opens in a new tab)</span>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 19 19 5M6 5h13v13" />
                </svg>
              </a>)}
          </div>
        </details>
      </div>
    </section>
    <section className="cw-wrap cw-section" id="how" aria-labelledby="how-title">
      <div className="cw-how-heading">
        <div>
          <h2 id="how-title">How to compare homes</h2>
        </div>
        <Link className="cw-guide-link" href="/how-it-works">Read the guide →</Link>
      </div>
      <ol className="cw-steps">
        <li className="blue">
          <h3><span>1</span> Paste a listing</h3>
          <p>Kribwise fills in the details it can find. Check them, fill any gaps and add another home.</p>
          <details className="cw-add-link">
            <summary>Paste a listing here</summary>
            <ListingEntry />
          </details>
          <svg className="cw-flow-arrow" viewBox="0 0 60 24" aria-hidden="true">
            <path d="M2 12H56M46 2l10 10-10 10" />
          </svg>
        </li>
        <li className="yellow">
          <h3><span>2</span> Compare the costs</h3>
          <p>See how weekly rent, bills and contract length change what you’ll pay in total.</p>
          <Link href={`/compare?homes=${higher.id},${lower.id}${sample ? "&sample=1" : ""}`} className="white">
            <div className="cw-home-pair">
              {[higher, lower].map(home => <div key={home.id}>
                <Image unoptimized={!!home.imageUrl} referrerPolicy="no-referrer"
                  src={home.imageUrl ?? `/houses/${home.image}.png`} alt="" width={360} height={240}
                  sizes="(max-width: 950px) 40vw, 150px" />
                <b>{home.name}</b>
                <span>{home.weeks} wks</span>
                <b>{money(total(home))}</b>
              </div>)}
            </div>
            <strong>{saving === 0 ? "Same total cost" : lower.name + " saves " + money(saving)}</strong>
            <span>See the {sample && "example "}comparison →</span>
          </Link>
          <svg className="cw-flow-fork" viewBox="0 0 60 200" preserveAspectRatio="none" aria-hidden="true">
            <path d="M1 100H13Q24 100 24 89V11Q24 1 34 1H57M13 100Q24 100 24 111V189Q24 199 34 199H57" />
            <path d="M48 -6L57 1 48 8M48 192L57 199 48 206" />
          </svg>
        </li>
        <li className="cw-outcomes" id="decide">
          <h3 className="sr-only">3. Choose how to decide</h3>
          <Link className="cream" href="/my-comparisons">
            <h4>Choosing solo?</h4>
            <p>Pick a favourite. Sign in to keep your decision and notes.</p>
            <b>My comparisons →</b>
          </Link>
          <span className="cw-or">or</span>
          <Link className="pink" href="/groups#shortlist">
            <h4>Choosing together?</h4>
            <p>Share two finalists with your group and vote on a winner.</p>
            <b>Try voting · {voted} of {votes.length} voted →</b>
          </Link>
        </li>
      </ol>
    </section>
    <div className="cw-wrap cw-highlights">
      <a href="#budget">
        <strong>{sample && "Example · "}{lower.name} · {money(lower.rent + lower.bills)}/wk</strong>
        <span>{lower.weeks} weeks with bills · {saving === 0 ? "Same total as" : "Saves " + money(saving) + " vs"} {higher.name}</span>
      </a>
      <Link href="/groups#shortlist">
        <strong>{voted} of {votes.length} housemates have voted</strong>
        <span>Try the voting demo</span>
      </Link>
    </div>
    <section className="blue" id="budget">
      <CostPreview catalog={preview} sample={sample} />
    </section>
    <section className="yellow">
      <div className="cw-wrap cw-section cw-group">
        <Image src="/landing/vote.png" width={653} height={874} sizes="(max-width: 850px) 90vw, 34vw" alt="Three people looking at a phone together" />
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
      <h2>More ways to plan your move</h2>
      <div className="cw-features">
        {features.map(({ title, href, photo, text }) =>
          <Link href={href} key={href}>
            <div className="plan-photo">
              <Image src={`/landing/plan-${photo}.webp`} alt="" fill
                sizes={photo === "houses"
                  ? "(max-width: 600px) 92vw, (max-width: 850px) 90vw, (max-width: 1250px) 58vw, 720px"
                  : "(max-width: 600px) 92vw, (max-width: 850px) 45vw, (max-width: 1250px) 29vw, 360px"} />
            </div>
            <div className="plan-copy">
              <h3>{title}
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12h16m-7-7 7 7-7 7" />
                </svg>
              </h3>
              <p>{text}</p>
            </div>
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
          <p>Completed guest comparisons clear on refresh. You can turn on refresh recovery while building a comparison. Sign in before starting to save comparisons to your account and export them from <Link href="/my-comparisons">My comparisons</Link>.</p>
        </details>
      </div>
    </section>
    <section className="dark">
      <div className="cw-wrap cw-section cw-end">
        <div><h2>Ready to compare<br />your homes?</h2><Link className="cw-pill yellow" href="/create">{draft ? "Resume comparison" : "Compare homes"}</Link></div>
        <div aria-hidden="true" className="cw-end-photo">
          <Image src="/demo/kitchen.png" alt="" width={640} height={360} sizes="(max-width: 600px) 92vw, 42vw" />
          <strong className="pink">Sorted.</strong>
        </div>
      </div>
    </section>
    <SiteFooter />
  </div>;
}
