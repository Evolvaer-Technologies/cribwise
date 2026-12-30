"use client";

import { useState } from "react";

type Home = { name: string; weeks?: number; weekly: number | null };
const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });

export function RentBars({ homes }: { homes: Home[] }) {
  const [contract, setContract] = useState(false);
  const amounts = homes.map(({ weekly, weeks }) =>
    !contract ? weekly : weekly !== null && weeks ? weekly * weeks : null);
  const known = amounts.filter((amount): amount is number => amount !== null);
  const max = Math.max(0, ...known);
  return <div className="sample-costs">
    <div role="group" aria-label="Rent period">
      <button type="button" aria-pressed={!contract} onClick={() => setContract(false)}>Weekly rent</button>
      <button type="button" aria-pressed={contract} onClick={() => setContract(true)}>Contract rent</button>
    </div>
    <div aria-live="polite">
      {homes.map(({ name, weeks }, index) => {
        const amount = amounts[index];
        return <div className="sample-amount" key={index}>
          <span>{name}{contract && weeks ? ` · ${weeks} weeks` : ""}</span>
          <strong>{amount === null ? "Unknown" : pounds.format(amount / 100)}</strong>
          {amount !== null && max > 0 && <div aria-hidden="true"><i style={{ width: amount / max * 100 + "%" }} /></div>}
        </div>;
      })}
      {contract && known.length === homes.length && homes[0].weeks !== homes[1].weeks &&
        <p>Different contract lengths. Rent excludes extra bills.</p>}
    </div>
  </div>;
}
