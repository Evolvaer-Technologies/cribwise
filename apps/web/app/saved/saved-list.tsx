"use client";

import { IntentLink } from "../intentions/entry";
import { RetryListings } from "../retry-listings";
import { useFlatDemo } from "../flat-demo";
import { useLibrary } from "../library";

import type { Feed } from "../../lib/server/listings";

import Image from "next/image";
import Link from "next/link";
import { catalog as samples } from "../houses/catalog";
import { sampleComparisons } from "../../lib/demo-comparison";

export function SavedList({ feed }: { feed: Feed }) {
  const catalog = feed.listings;
  const { marks } = useFlatDemo();
  const ids = marks.example;
  const { house, comparisons, ready } = useLibrary();
  const houseCount = catalog.filter(item => house.includes(item.id)).length;
  const demoCount = samples.filter(item => marks.house.includes(item.id)).length;
  const items = sampleComparisons.filter((comparison) => ids.includes(comparison.publicId));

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
      <section className="saved-examples">
        <h2>Examples</h2>
        <p>Saved for this visit only.</p>
        {demoCount > 0 && (
          <Link href="/houses?sample=1&saved=1">Saved example homes ({demoCount}) →</Link>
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
