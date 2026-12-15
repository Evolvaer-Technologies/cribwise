"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { money } from "./flat-demo";

type Home = { name: string; rent: number; weeks: number; photo: string };

export function RentPreview({ homes }: { homes: Home[] }) {
  const [bills, setBills] = useState(10);
  const totals = homes.map(({ rent, weeks }, i) => (rent + (i ? bills : 0)) * weeks);
  const difference = totals[0] - totals[1];
  const cheaper = homes[difference > 0 ? 1 : 0];

  return (
    <section className="example-calculator white" aria-label="Try a sample comparison">
      <div className="example-pair">
        {homes.map(({ name, photo, rent, weeks }, i) => (
          <div key={name}>
            <Image src={photo} width={500} height={325} sizes="(max-width: 850px) 42vw, 270px" alt="" />
            <h2>{name}</h2>
            <span>{money(rent)}/wk × {weeks} weeks</span>
            <span>{i ? `+ ${money(bills)}/wk bills` : "Bills included"}</span>
            <strong className="display">{money(totals[i])}</strong>
          </div>
        ))}
      </div>
      <label>
        <span>Weekly bills at {homes[1].name}</span>
        <b>{money(bills)}</b>
        <input type="range" min="0" max="40" value={bills} aria-valuetext={`£${bills} per week`}
          onChange={event => setBills(Number(event.target.value))} />
      </label>
      <p className="yellow" aria-live="polite">{difference ? `${cheaper.name} costs ${money(Math.abs(difference))} less over the contract.` : "Both contracts cost the same."}</p>
      <Link href="/c/demo">View full example →</Link>
    </section>
  );
}
