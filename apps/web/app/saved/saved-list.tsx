"use client";

import { ContactShortcuts } from "../viewings/preview";

import { previewEnabled as viewingPreview } from "../viewings/model";
import { IntentLink } from "../intentions/entry";
import { RetryListings } from "../retry-listings";
import { useFlatDemo } from "../flat-demo";
import { useLibrary } from "../library";

import type { Feed } from "../../lib/server/listings";

import Image from "next/image";
import Link from "next/link";
import { catalog as samples } from "../houses/catalog";
import { sampleComparisons } from "../../lib/demo-comparison";
import { useEffect, useState } from "react";
import { useAccount } from "../account-session";
import { CardPulse, propertyPulseAdapter, sampleCardPulseEnabled } from "../houses/property-pulse";
import { mockWatchService, propertyWatchingEnabled } from "../property-watching";
import { usePropertySavedState } from "../property-saved-state";

export function SavedList({ feed }: { feed: Feed }) {
  const catalog = feed.listings;
  const { marks } = useFlatDemo();
  const ids = marks.example;
  const { house, comparisons, ready } = useLibrary();
  const houseCount = catalog.filter(item => house.includes(item.id)).length;
  const demoCount = samples.filter(item => marks.house.includes(item.id)).length;
  const items = sampleComparisons.filter((comparison) => ids.includes(comparison.publicId));
  const { profile } = useAccount();
  const savedState = usePropertySavedState();
  const [watchFilter, setWatchFilter] = useState<"all" | "updates" | "watched">("all");
  const [unseen, setUnseen] = useState<Record<string, number>>({});
  const [watchedKeys, setWatchedKeys] = useState<string[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const pulse = propertyPulseAdapter(sessionStorage);
    const account = profile?.userId ?? null;
    const counts: Record<string, number> = {};
    if(sampleCardPulseEnabled) marks.house.forEach(key=>{
      const ids=pulse.forProperty(key,account).filter(row=>row.state==="active").map(row=>row.id);
      counts[key]=pulse.seen(key,account,ids).filter(value=>!value).length;
    });
    setUnseen(counts);
    if (propertyWatchingEnabled) {
      setWatchedKeys(mockWatchService(account, sessionStorage).list().map((row) => row.propertyKey));
    }
  }, [feed, house, marks.house, profile?.userId]);

  const savedExampleHomes = samples.filter((item) => savedState.isSaved(item));
  const visibleExamples = savedExampleHomes.filter((item) =>
    watchFilter === "all" ||
    (watchFilter === "updates" && (unseen[item.id] ?? 0) > 0) ||
    (watchFilter === "watched" && watchedKeys.includes(item.id)));

  const collections = [
    { title: "Saved homes", href: "/houses?saved=1", photo: "plan-houses",
      count: ready && feed.mode === "published" ? houseCount : null },
    { title: "Saved comparisons", href: "/my-comparisons", photo: "plan-examples",
      count: ready ? comparisons.length : null },
  ];

  return (
    <section className="cw-wrap saved-library">
      <header>
        <p className="cw-kicker">Your library</p>
        <h1>Saved</h1>
        <svg aria-hidden="true" viewBox="0 0 160 100">
          <circle cx="84" cy="53" r="45" fill="#ffda51" />
          <path d="M16 92V46L63 9l47 37v46Z" fill="#304ffe" />
          <path d="M34 92V60h20v32m15-34h21v19H69z" fill="white" />
          <path d="M120 91 92 63c-18-19 9-42 28-22 19-20 46 3 28 22Z" fill="#ff79a8" stroke="#12121b" strokeWidth="3" />
        </svg>
      </header>
        <IntentLink/>
      <div className="saved-collections">
        {collections.map(({ title, href, photo, count }) => (
          <Link href={href} key={href}>
            <Image src={`/landing/${photo}.webp`} alt="" width={960} height={540}
              sizes="(max-width:640px) 94vw, 43vw" />
            <span>{title}{count !== null && <b>{count}</b>}</span>
          </Link>
        ))}
      </div>
      {feed.mode === "unavailable" && <section className="saved-examples">
        <p role="status">Saved home listings are temporarily unavailable.</p>
        <RetryListings />
      </section>}
      {ready && feed.mode === "published" && !house.length && !comparisons.length &&
        <section className="saved-examples">
          <h2>Start your collection</h2>
          <p>Save a home or finish a comparison to find it here.</p>
          <Link href="/houses">Browse homes →</Link>
        </section>}
      {(viewingPreview || propertyWatchingEnabled || sampleCardPulseEnabled) && demoCount > 0 && (
        <section className="saved-property-intelligence" aria-label="Saved property updates">
        <h2>Saved property updates</h2>
        <div className="saved-property-controls" role="group" aria-label="Filter saved property updates">
          {([
            ["all", "All"],
            ["updates", "Unseen updates"],
            ["watched", "Watched"],
          ] as const).filter(([value])=>value==="all"||(value==="updates"?sampleCardPulseEnabled:propertyWatchingEnabled)).map(([value, label]) =>
            <button type="button" key={value} aria-pressed={watchFilter === value}
              onClick={() => setWatchFilter(value)}>{label}</button>)}
        </div>
        {visibleExamples.map((item) => (
          <article key={item.id}>
            <Link href={`/houses/demo-${item.id}`}>
              <strong>{item.name}</strong>
              {watchedKeys.includes(item.id) && <small>Watching</small>}
            </Link>
            <CardPulse home={item} account={profile?.userId??null}
              onViewed={remaining=>setUnseen(old=>({...old,[item.id]:remaining}))}/>
            <ContactShortcuts home={item}/>
          </article>
        ))}
        {!visibleExamples.length && <p role="status">No saved homes match this filter.</p>}
        </section>
      )}
      <section className="saved-examples">
        <h2>Examples</h2>
        {viewingPreview && <Link href="/viewings">Messages &amp; viewings · Preview →</Link>}
        <p>Saved for this visit only.</p>
        {demoCount > 0 && (
          <Link href="/houses?sample=1&saved=1">Saved example homes ({demoCount}) →</Link>
        )}
        {savedExampleHomes.length >= 2 && (
          <Link href={"/compare?homes="+savedExampleHomes.map(home=>home.id).join(",")+"&sample=1"}>
            Compare saved examples →
          </Link>
        )}
        {items.map(comparison => (
          <Link key={comparison.publicId} href={`/c/${comparison.publicId}`}>
            {comparison.title} →
            <small>{comparison.options[0].displayName} vs {comparison.options[1].displayName}</small>
          </Link>
        ))}
        <Link href="/examples#comparisons">Browse comparisons →</Link>
      </section>
    </section>
  );
}
