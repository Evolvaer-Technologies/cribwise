"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

type Home = { name: string; rent: number; weeks: number; photo: string };

export function RentPreview({ homes }: { homes: Home[] }) {
  const [bills, setBills] = useState(10);
  const totals = homes.map(({ rent, weeks }, i) => (rent + (i ? bills : 0)) * weeks);
  const difference = totals[0] - totals[1];
  const cheaper = homes[difference > 0 ? 1 : 0];

  return (
    <section className="rent-preview" aria-label="Try a sample comparison">
      <div className="preview-pair">
        {homes.map(({ name, photo, rent, weeks }, i) => (
          <div key={name}>
            <Image src={photo} width={500} height={325} sizes="(max-width: 850px) 45vw, 295px" alt="" />
            <h2>{name}</h2>
            <span>£{rent}/wk × {weeks} weeks</span>
            <span>{i ? `+ £${bills}/wk bills` : "Bills included"}</span>
            <strong>£{totals[i].toLocaleString("en-GB")}</strong>
          </div>
        ))}
      </div>
      <label>
        Estimate weekly bills at {homes[1].name}
        <input type="range" min="0" max="40" value={bills} aria-valuetext={`£${bills} per week`}
          onChange={event => setBills(Number(event.target.value))} />
      </label>
      <p aria-live="polite">{difference ? `${cheaper.name} costs £${Math.abs(difference)} less over the contract.` : "Both contracts cost the same."}</p>
      <Link href="/c/demo">View fictional example →</Link>
    </section>
  );
}
