"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { optionSide, readLocalComparisons, type LocalComparison } from "../lib/local-comparisons";

export function HomeLocalComparisons() {
  const [comparisons, setComparisons] = useState<LocalComparison[]>([]);
  useEffect(() => { setComparisons(readLocalComparisons().slice(0, 8)); }, []);
  if (!comparisons.length) return null;

  return (
    <section className="cw-wrap example-drafts" aria-labelledby="drafts-title">
      <div className="examples-heading">
        <div>
          <p className="cw-kicker">Saved in this browser</p>
          <h2 id="drafts-title">Your comparisons</h2>
        </div>
        <Link className="cw-pill dark" href="/my-comparisons">See all comparisons</Link>
      </div>
      <div className="example-draft-row" tabIndex={0} role="region" aria-label="Recent comparisons">
        {comparisons.map(({ id, title, options, decision }) => (
          <Link className="example-draft" key={id} href={`/my-comparisons/${encodeURIComponent(id)}`}>
            <div className="example-photos">
              {options.map((option, index) => <div key={index}>
                {option.images?.[0] && (
                  // Listing photos come from user-supplied URLs.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={option.images[0]} alt="" loading="lazy" referrerPolicy="no-referrer" />
                )}
                <b>{optionSide(index)}</b>
              </div>)}
            </div>
            <div className="example-copy">
              <small>{decision ? `Chosen · ${options.find((_, i) => optionSide(i) === decision.side)?.name}` : "Decision open"}</small>
              <h3>{title}</h3>
              <p>{options.map(option => option.name).join(" vs ")}</p>
              <strong>{options.filter(option => option.reviewedByUser).length} of {options.length} reviewed →</strong>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
