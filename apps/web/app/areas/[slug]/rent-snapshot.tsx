"use client";

import { useState } from "react";
import { convertPeriod, formatAmount, ukFormat } from "@evolvaer/contracts";

export function RentSnapshot({ weekly, listings }: { weekly: number; listings: number }) {
  const [monthly, setMonthly] = useState(false);
  const format = ukFormat();
  const rent = { currency: format.currency, minorUnits: weekly };
  const amount = monthly ? convertPeriod(rent, "week", "month") : rent;
  return <section className="guide-snapshot" aria-labelledby="guide-rent">
    <h2 id="guide-rent">Median asking rent</h2>
    <div role="group" aria-label="Rent period">
      <button aria-pressed={!monthly} onClick={() => setMonthly(false)}>Weekly</button>
      <button aria-pressed={monthly} onClick={() => setMonthly(true)}>Monthly</button>
    </div>
    <div aria-live="polite" aria-atomic="true">
      <strong>{formatAmount(amount, format)}</strong>
      <p>{monthly ? "Estimated per month · weekly median × 52 ÷ 12" : "Per week · whole property"}</p>
    </div>
    <p>Based on <b>{listings}</b> whole-property listings</p>
  </section>;
}
