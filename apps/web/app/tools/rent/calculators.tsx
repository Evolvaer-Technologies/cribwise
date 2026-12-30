"use client";

import { useState } from "react";
import { livingPence, formatAmount, convertPeriod, ukFormat, translator } from "@evolvaer/contracts";

const format = ukFormat();
const message = translator(format.locale, new Map());
const pounds = (minorUnits: number) => formatAmount({ currency: format.currency, minorUnits }, format);
const validWeeks = (n: number) => Number.isInteger(n) && n >= 1 && n <= 104;

function parseRent(value: string) {
  try { return livingPence(value); } catch { return null; }
}

export function Calculators() {
  const [weekly, setWeekly] = useState("150");
  const [weeks, setWeeks] = useState("44");
  const [other, setOther] = useState("52");
  const rent = parseRent(weekly);
  const duration = Number(weeks);
  const alternative = Number(other);
  const total = rent !== null && validWeeks(duration) ? rent * duration : null;
  const monthly = rent === null ? null :
    convertPeriod({ currency: format.currency, minorUnits: rent }, "week", "month").minorUnits;

  return <div className="rent-grid">
    <section className="rent-inputs" aria-label="Contract details">
      <div className="rent-row">
        <h2>Your figures</h2>
        <button onClick={() => { setWeekly("150"); setWeeks("44"); setOther("52"); }}>Reset example</button>
      </div>
      <label>{message("rentWeekly").value} (£)
        <input inputMode="decimal" value={weekly} aria-invalid={rent === null}
          onChange={e => setWeekly(e.target.value)} />
      </label>
      {rent === null && <p role="alert">Enter a positive rent with up to two decimal places.</p>}
      <div className="rent-lengths">
        <label>{message("contractWeeks").value}
          <input type="number" min="1" max="104" value={weeks} aria-invalid={!validWeeks(duration)}
            onChange={e => setWeeks(e.target.value)} />
        </label>
        <label>Alternative weeks
          <input type="number" min="1" max="104" value={other} aria-invalid={!validWeeks(alternative)}
            onChange={e => setOther(e.target.value)} />
        </label>
      </div>
      {(!validWeeks(duration) || !validWeeks(alternative)) && <p role="alert">Use 1–104 whole weeks.</p>}
      <button className="rent-swap" onClick={() => { setWeeks(other); setOther(weeks); }}>
        <span aria-hidden="true">⇄</span> Swap lengths
      </button>
    </section>
    <section className="rent-results" aria-label="Rent results" aria-live="polite">
      <div className="rent-totals">
        <div>{message("contractRent").value}<strong>{total === null ? "—" : pounds(total)}</strong></div>
        <div>{message("averageMonthly").value}<strong>{monthly === null ? "—" : pounds(monthly)}</strong></div>
      </div>
      {total !== null && rent !== null && validWeeks(alternative) ?
        <Comparison rent={rent} duration={duration} alternative={alternative} /> :
        <p>Enter valid rent and contract lengths to compare.</p>}
    </section>
  </div>;
}

function Comparison({ rent, duration, alternative }: { rent: number; duration: number; alternative: number }) {
  const total = rent * duration;
  const difference = rent * (alternative - duration);
  const limit = Math.floor(total / alternative);
  return <>
    <figure className="rent-chart">
      <figcaption>At {pounds(rent)} per week</figcaption>
      {[duration, alternative].map((length, index) => <div key={index}>
        <div className="rent-row">
          <span>{length} {length === 1 ? "week" : "weeks"}</span>
          <strong>{pounds(length * rent)} total</strong>
        </div>
        <div className="rent-track" aria-hidden="true">
          <span style={{ width: (length / Math.max(duration, alternative) * 100) + "%" }} />
        </div>
      </div>)}
      <p>{difference === 0 ? "Both contracts cost the same." :
        "The alternative costs " + pounds(Math.abs(difference)) + (difference > 0 ? " more." : " less.")}</p>
    </figure>
    <output>{limit === 0 ? "Even £0.01 per week would exceed the first contract total." :
      "Pay up to " + pounds(limit) + " weekly over " + alternative + (alternative === 1 ? " week" : " weeks") +
      " to stay within the same rent total."}</output>
  </>;
}
