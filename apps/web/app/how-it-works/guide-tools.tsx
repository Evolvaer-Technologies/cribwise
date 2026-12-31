"use client";

import { useExperience } from "../account/role";
import Image from "next/image";
import { weeklyTotal } from "@evolvaer/client/pricing";
import Link from "next/link";
import { useState } from "react";
import { money, total } from "../flat-demo";
import { catalog, listingPhoto } from "../houses/catalog";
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
  const amounts = pair.map(home => weekly ? weeklyTotal(home) : total(home));
  const highest = Math.max(...amounts);
  const gap = amounts[0] - amounts[1];
  return <div className="walk-calculator">
    <div role="group" aria-label="Compare rent and bills">
      <button aria-pressed={weekly} onClick={() => setWeekly(true)}>Weekly</button>
      <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>Full contract</button>
    </div>
    {pair.map((home, index) =>
      <div className="walk-row" key={home.id}>
        <Image src={listingPhoto(home.image)} width={64} height={64} alt="" />
        <div><strong>{home.name}</strong><small>{money(weeklyTotal(home))} × {home.weeks} weeks</small></div>
        <b>{money(amounts[index])}</b>
        <div className="walk-bar" aria-hidden="true">
          <i style={{ width: highest ? amounts[index] / highest * 100 + "%" : "0%" }} />
        </div>
      </div>)}
    <p aria-live="polite">{gap === 0 ? "Both homes cost the same" :
      `${pair[gap < 0 ? 0 : 1].name} costs ${money(Math.abs(gap))} less`} {weekly ? "per week" : "over the contract"}.</p>
    <Link href={`/compare?homes=${pair.map(h => h.id).join(",")}&sample=1`}>See the full breakdown →</Link>
  </div>;
}

const steps = [
  {
    short: "Add", title: "Add your homes",
    photo: "plan-houses",
    text: "Paste public listing links or enter the details yourself.",
    href: "/houses", label: "Browse houses",
  },
  {
    short: "Check", title: "Check the details",
    photo: "plan-budget",
    text: "Check rent, bills and contract length. Leave unknown costs blank.",
    href: "#cost-example", label: "Try the cost example",
  },
  {
    short: "Compare", title: "Compare side by side",
    photo: "plan-examples",
    text: "Compare contract totals and journeys using the same travel mode.",
    href: "/c/demo", label: "View a sample comparison",
  },
  {
    short: "Choose", title: "Choose your favourite",
    photo: "plan-group",
    text: "Your choice stays private. Sign in to share a copy with a group, including your notes.",
    href: "/groups", label: "Explore groups",
  },
];

export function WalkSteps() {
  const [index, setIndex] = useState(0);
  const renter = useExperience() === "renter";
  const step = !renter && steps[index].href === "/groups"
    ? { ...steps[index], text: "Explore current rental listings.", href: "/houses", label: "Browse listings" }
    : steps[index];
  return <>
    <div className="walk-path" role="group" aria-label="Comparison steps">
      {steps.map(({ short }, i) => (
        <button key={short} aria-pressed={index === i} onClick={() => setIndex(i)}>
          <span>{i + 1}</span>{short}
        </button>
      ))}
    </div>
    <div className="walk-stage">
      <Image src={`/landing/${step.photo}.webp`} alt="" width={720} height={420}
        sizes="(max-width:760px) 92vw, 540px" />
      <div aria-live="polite" aria-atomic="true">
        <p className="cw-kicker">Step {index + 1} of {steps.length}</p>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <Link href={step.href}>{step.label} →</Link>
      </div>
    </div>
    <div className="walk-controls">
      <button disabled={index === 0} onClick={() => setIndex(index - 1)}>← Previous</button>
      <span aria-hidden="true">{index + 1} / {steps.length}</span>
      <button onClick={() => setIndex((index + 1) % steps.length)}>
        {index === steps.length - 1 ? "Start over" : "Next step →"}
      </button>
    </div>
  </>;
}
