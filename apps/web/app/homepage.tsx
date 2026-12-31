"use client";

import { IntentLink } from "./intentions/entry";
import { useLibrary } from "./library";

import type { Feed } from "../lib/server/listings";

import { useState } from "react";
import { Kriby } from "./kriby";
import { catalog as samples, sources, type Listing } from "./houses/catalog";
import { examples as discussions } from "./community/questions";
import { ListingEntry } from "./listing-entry";
import { money, people, total, useFlatDemo } from "./flat-demo";
import { SiteFooter } from "./site-frame";
import Image from "next/image";
import Link from "next/link";
import { PulseDiscoveryCarousel } from "./pulse-discovery";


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
    title: "Browse houses", href: "/houses", photo: "houses",
    text: "Search by city or area, filter by rent and bedrooms, and shortlist homes to compare.",
  },
];

const paths = [
  { title: "Compare homes", photo: "examples", href: "#budget", text: "See how bills and contract length change the total." },
  { title: "Community", photo: "community", href: "#community", text: "Explore questions about renting, moving and sharing a home." },
  { title: "Decide together", photo: "group", href: "/groups#shortlist", text: "Try a group vote and see which home your housemates prefer." },
];

function HomeCards({ items }: { items: typeof features }) {
  return <div className="cw-features">
    {items.map(({ title, href, photo, text }) =>
      <Link href={href} key={href}>
        <div className="plan-photo">
          <Image src={`/landing/plan-${photo}.webp`} alt="" fill
            sizes="(max-width: 600px) 92vw, (max-width: 1250px) 30vw, 360px" />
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
  </div>;
}

function CommunityPreview() {
  const examples = discussions.filter(q => q.audience === "Everyone" && q.sample).slice(0, 3);
  return <section className="cw-wrap home-discussions" id="community" aria-labelledby="community-heading">
    <div className="discussion-intro">
      <p className="cw-kicker">
        <svg aria-hidden="true" width="46" height="42" viewBox="0 0 46 42">
          <path fill="#ff79a8" d="M20 16h17a7 7 0 0 1 7 7v16l-8-4H20a7 7 0 0 1-7-7v-5a7 7 0 0 1 7-7Z" />
          <path fill="#ffda51" d="M10 2h15a8 8 0 0 1 8 8v7a8 8 0 0 1-8 8H11l-9 5V10a8 8 0 0 1 8-8Z" />
          <path d="M11 14h.1m6.4 0h.1m6.4 0h.1" stroke="#12121b" strokeWidth="4" strokeLinecap="round" />
        </svg>
        Community
      </p>
      <h2 id="community-heading">What renters are asking</h2>
      <div className="home-discussion-links">
        <Link className="cw-pill" href="/community#ask">Ask a question</Link>
        <Link href="/community#discussions">Browse discussions →</Link>
      </div>
    </div>
    <div className="discussion-threads">
      {examples.map((q, index) =>
        <details name="renter-questions" key={q.id} open={index === 0}>
          <summary>
            <span>{q.topics[0]} · Sample discussion</span>
            <strong>{q.title}</strong>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </summary>
          <div className="discussion-reply">
            <p>{q.sample}</p>
            <Link href={`/community?sample=1#question-${q.id}`}>View sample thread →</Link>
          </div>
        </details>)}
    </div>
  </section>;
}

function CostPreview({ catalog, sample, enabled }: { catalog: Listing[]; sample: boolean; enabled: boolean }) {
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
  const breakdown = `/compare?homes=${homes.map(home => home.id).join(",")}${sample ? "&sample=1" : ""}`;
  return <>
    <Kriby houses={homes} sample={sample} enabled={enabled} breakdown={breakdown} />
    <section className="blue" id="budget">
      <div className="cw-wrap cw-section cw-budget">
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
            <Link className="cw-pill yellow" href={breakdown}>See the breakdown</Link>
            <Link href="/houses">Browse houses →</Link>
        <IntentLink/>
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
      </div>
    </section>
  </>;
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

export function Homepage({ feed, assistantEnabled }: { feed: Feed; assistantEnabled: boolean }) {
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
      <div className="rental-content">
        <h1 id="hero-heading">Compare homes.<br />Decide together.</h1>
        <p>Compare rent, bills and travel time across listing sites. Explore common renting questions in the community.</p>
        <div className="rental-actions">
          <Link className="cw-pill blue" href="/create">{draft ? `Resume · Step ${draft.step + 1} of 4` : "Compare homes"}</Link>
          <Link className="cw-pill" href="/community">Explore community</Link>
        </div>
        <details className="hero-import">
          <summary>{draft ? "Add a listing to your draft" : "Already have a listing link?"}</summary>
          <ListingEntry />
        </details>
      </div>
    </section>
    {!signedIn && <p className="rental-note">Compare free as a guest. <Link href="/login">Sign in</Link> to save or export.</p>}
    <RecentComparison />
    <div className="cw-wrap"><PulseDiscoveryCarousel /></div>
    <section className="cw-wrap home-paths" aria-labelledby="explore-heading">
      <h2 id="explore-heading" className="sr-only">Explore Kribwise</h2>
      <HomeCards items={paths} />
      <div className="home-shortcuts">
        <a href="#find">Find a listing ↓</a>
        <Link href={draft ? "/my-comparisons" : "/how-it-works"}>{draft ? "My comparisons" : "How it works"} →</Link>
      </div>
    </section>
    <CommunityPreview />
    <div className="cw-wrap cw-highlights">
      <a href="#budget">
        <strong>{sample && "Example · "}{lower.name} · {money(lower.rent + lower.bills)}/wk</strong>
        <span>{lower.weeks} weeks with bills · {saving === 0 ? "Same total as" : "Saves " + money(saving) + " vs"} {higher.name}</span>
      </a>
      <Link href="/groups#shortlist">
        <strong>Housemate shortlist · {voted} of {votes.length} have voted</strong>
        <span>Explore voting</span>
      </Link>
    </div>
    <CostPreview catalog={preview} sample={sample} enabled={assistantEnabled} />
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
    <section id="find" className="cw-wrap listing-banner" aria-labelledby="listing-title">
      <Image src="/houses/2.png" alt="" fill sizes="(max-width: 850px) 92vw, 1088px" />
      <h2 id="listing-title">Find a listing</h2>
      <div className="listing-search"><ListingEntry search /></div>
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
            <b>Housemate vote · {voted} of {votes.length} voted →</b>
          </Link>
        </li>
      </ol>
    </section>
    <section className="cw-wrap cw-section">
      <h2>More ways to plan your move</h2>
      <HomeCards items={features} />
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
    <section className="cw-end" aria-labelledby="home-comparison-title">
      <div className="cw-end-photo">
        <Image src="/landing/moving-day.webp" alt="" fill sizes="(max-width: 760px) 100vw, 68vw" />
      </div>
      <div className="cw-wrap">
        <h2 id="home-comparison-title">
          {draft ? "Ready to finish" : "Found a few"}<br />
          <span>{draft ? "comparing?" : "places you like?"}</span>
        </h2>
        <p>{draft ? "Pick up where you left off." : "Compare rent, bills and travel times side by side."}</p>
        <Link className="cw-pill yellow" href="/create">
          {draft ? "Resume comparison" : "Compare homes"}
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        </Link>
      </div>
    </section>
    <SiteFooter />
  </div>;
}
