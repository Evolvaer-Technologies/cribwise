import { pulseDiscoveryEnabled } from "../pulse-flags";
import { IntentLink } from "../intentions/entry";
import Image from "next/image";
import Link from "next/link";

const budget = { name: "Budget", photo: "plan-budget", text: "Plan my spending", href: "/budget" };

const journeys = {
  community: {
    title: "What would you like to explore?",
    skip: "/community",
    choices: [
      { name: "Areas & topics", photo: "plan-houses", text: "Find a local community", href: "/community/discover" },
      { name: "Discussions", photo: "plan-community", text: "Read what people are saying", href: "/community#discussions" },
      { name: "Ask a question", photo: "plan-group", text: "Start a draft", href: "/community#ask" },
    ],
  },
  living: {
    title: "What needs organising?",
    skip: "/my-home",
    choices: [
      { name: "My Home", photo: "moving-day", text: "Set up or open my private home", href: "/my-home" },
      budget,
      { name: "Reminders", photo: "plan-examples", text: "Review notifications", href: "/notifications" },
    ],
  },
  compare: {
    title: "How do you want to compare?",
    skip: "/create",
    choices: [
      { name: "Start fresh", photo: "plan-houses", text: "Add a listing or enter details", href: "/create" },
      { name: "My comparisons", photo: "plan-budget", text: "Review saved decisions", href: "/my-comparisons" },
      { name: "Try an example", photo: "plan-examples", text: "Explore sample homes", href: "/compare" },
    ],
  },
  groups: {
    title: "Looking together?",
    skip: "/groups?private=1",
    choices: [
      { name: "Private groups", photo: "plan-group", text: "Create, join or open a group", href: "/groups?private=1" },
      { name: "Try an example", photo: "plan-community", text: "See how a group vote works", href: "/groups" },
    ],
  },
};

export function Welcome({ living, goal }: { living: boolean; goal?: string }) {
  const journey = goal === "community" || goal === "compare" || goal === "groups" || (living && goal === "living")
    ? journeys[goal] : null;
  const goals = [
    { name: "Discover", photo: "plan-houses", text: "Find homes in my budget", href: "/onboarding?step=1" },
    { name: "Community", photo: "plan-community", text: "Ask locals about an area", href: "/onboarding?goal=community" },
    living ? { name: "Living", photo: "moving-day", text: "Manage my home and bills", href: "/onboarding?goal=living" } : budget,
  ];
  return <div className="setup setup-welcome">
    <div className="welcome-inner">
      <div className="welcome-top">
        {journey ? <Link href="/onboarding">← Back</Link> : <Link href="/" className="display"><Image src="/kribwise-logo.png" alt="" width={32} height={32} />Kribwise</Link>}
        <Link href={journey?.skip ?? "/houses"} prefetch={false}>{journey ? "Skip" : "Skip to Homes"} <span aria-hidden="true">→</span></Link>
      </div>
      <h1 className="display">{journey ? journey.title : <>What brings you to <span>Kribwise?</span></>}</h1>
      {!journey && <p>Pick a starting point. You can switch anytime.</p>}
      <nav aria-label="Choose where to start" className="welcome-goals">
        {(journey?.choices ?? goals).map(({ name, photo, text, href }) => (
          <Link key={name} href={href} prefetch={false}>
            <span className="welcome-photo">
              <Image src={`/landing/${photo}.webp`} alt="" fill sizes="(max-width: 720px) 25vw, (max-width: 1100px) 32vw, 340px" />
            </span>
            <span className="welcome-copy"><strong className="display">{name}</strong>{text}</span>
            <span className="welcome-arrow" aria-hidden="true">↗</span>
          </Link>
        ))}
      </nav>
      {!journey && <nav className="welcome-tools" aria-label="Shortcuts">
        <Link href="/onboarding?goal=compare"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/></svg>Compare homes</Link>
        <Link href="/onboarding?goal=groups"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0m0-17a4 4 0 0 1 0 8m2 3q4 1 4 6"/></svg>Groups</Link>
        {pulseDiscoveryEnabled && <Link href="/pulse" prefetch={false}>
          <svg viewBox="0 0 24 24" aria-hidden="true" strokeLinejoin="round">
            <path d="M3 10Q3 9 4 8L11 3Q12 2 13 3L20 8Q21 9 21 10V19Q21 21 19 21H5Q3 21 3 19Z"/>
            <path d="M10 10V16L15 13Z"/>
          </svg>Pulse
        </Link>}
      </nav>}
        <IntentLink label="Plan a search"/>
    </div>
  </div>;
}
