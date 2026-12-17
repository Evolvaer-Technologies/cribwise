"use client";

import { useLibrary } from "../library";

import type { Feed } from "../../lib/server/listings";


import Link from "next/link";
import { catalog as samples } from "../houses/catalog";
import { sampleComparisons } from "../../lib/demo-comparison";


export function SavedList({ feed }: { feed: Feed }) {
  const catalog = feed.mode === "sample" ? samples : feed.listings;
  const { example: ids, house, ready, signedIn } = useLibrary();
  const houseCount = catalog.filter(item => house.includes(item.id)).length;
  const demoCount = feed.mode === "sample" ? 0 : samples.filter(item => house.includes(item.id)).length;
  const items = sampleComparisons.filter((comparison) => ids.includes(comparison.publicId));

  return (
    <section className="content">
      <p className="eyebrow">Kribwise</p>
      <h1>Saved comparisons</h1>
      {houseCount > 0 && <Link className="button" href="/houses?saved=1">Saved houses ({houseCount}) →</Link>}
      {demoCount > 0 && <Link className="button" href="/houses?sample=1&saved=1">Saved demo homes ({demoCount}) →</Link>}
      <p>{signedIn ? "Saved examples are tied to your account." : "Guest selections clear when you close or refresh this tab."}</p>
      {ready && items.length === 0 && (
        <div className="empty-area"><h2>No saved comparisons yet</h2><p>Open a sample comparison and choose “Save comparison” to keep it here.</p><Link href="/examples#comparisons">Browse comparisons</Link></div>
      )}
      {items.length > 0 && (
        <ul className="saved-list">
          {items.map((comparison) => (
            <li key={comparison.publicId}>
              <Link href={`/c/${comparison.publicId}`}>{comparison.title}</Link>
              <span>{comparison.options[0].displayName} vs {comparison.options[1].displayName}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
