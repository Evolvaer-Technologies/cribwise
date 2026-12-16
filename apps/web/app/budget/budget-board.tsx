"use client";

import Link from "next/link";
import { defaults } from "../onboarding/preferences";
import { useState, type CSSProperties } from "react";
import { money, people, useFlatDemo, type House } from "../flat-demo";

const minimum = 80;
const maximum = 200;
const position = (value: number) => `${100 * (value - minimum) / (maximum - minimum)}%`;
const weekly = (house: House) => (Math.round(house.rent * 100) + Math.round(house.bills * 100)) / 100;

function SpendingChart({ house }: { house: House }) {
  const items = [
    { name: "Rent", amount: house.rent, colour: "var(--blue)" },
    { name: "Bills", amount: house.bills, colour: "var(--yellow)" },
    { name: "Food", amount: 35, colour: "var(--pink)" },
    { name: "Going out", amount: 20, colour: "var(--green)" },
    { name: "Travel", amount: 10, colour: "white" },
  ];
  const sum = items.reduce((sum, item) => sum + item.amount, 0);
  let offset = 0;
  const slices = items.map(item => {
    const start = offset;
    const share = item.amount / sum;
    offset += share;
    const angle = (start + share / 2) * 2 * Math.PI;
    return {
      ...item, percent: (share * 100).toFixed(1),
      stop: `${item.colour} ${start * 100}% ${offset * 100}%`,
      left: `${50 + 59 * Math.sin(angle)}%`, top: `${50 - 59 * Math.cos(angle)}%`,
    };
  });

  return <section className="dark">
    <div className="cw-wrap spend-detail">
      <div>
        <p className="cw-kicker">Where it goes</p>
        <h2>Your {money(weekly(house))} a week,<br />broken down.</h2>
        <p>Rent and bills at {house.name} cost {money(weekly(house))} per person. Add £35 for food, £20 for going out and £10 for travel.</p>
      </div>
      <figure>
        <figcaption>Weekly spend (sample)</figcaption>
        <ul>{slices.map(slice => <li key={slice.name}>
          <span style={{ background: slice.colour }} />{slice.name}
          <span className="sr-only">{money(slice.amount)}, {slice.percent}%</span>
          <span className="mobile-share" aria-hidden="true">{slice.percent}%</span>
        </li>)}</ul>
        <div className="spend-ring" style={{background: `conic-gradient(${slices.map(slice => slice.stop).join(", ")})`}}>
          <strong className="display">{money(sum)}<small>per week</small></strong>
          {slices.map(slice => <span key={slice.name} aria-hidden="true" style={{left:slice.left, top:slice.top}}>
            {slice.name}<br />{slice.percent}%
          </span>)}
        </div>
      </figure>
    </div>
  </section>;
}

export function BudgetBoard() {
  const { preferences, budgets, setBudget, houses, profile, savePreferences } = useFlatDemo();
  const budget = budgets[0];
  const [status, setStatus] = useState("");
  const saving = status === "Saving…";
  async function saveBudget() {
    if (!profile || saving) return;
    setStatus("Saving…");
    try {
      await savePreferences({ ...(preferences ?? defaults), budget }, profile.preferredAreas);
      setBudget(null);
      setStatus(profile.userId ? "Saved to your account." : "Set for this visit only.");
    } catch {
      setStatus("Couldn’t save your budget. Please try again.");
    }
  }
  const fits = houses.filter(h => weekly(h) <= budget).length;
  const count = houses.length === 3 ? "three" : houses.length;
  const summary = fits === 0 ? `All ${count} are a stretch` : fits === houses.length
    ? `All ${count} fit` : `${fits} of ${houses.length} houses fit`;
  const hidden = preferences && !preferences.shareBudget;
  const lowest = Math.min(...budgets.slice(hidden ? 1 : 0));
  const lowestMembers = people.filter((_, i) => (!hidden || i !== 0) && budgets[i] === lowest);
  const cheapest = Math.min(...houses.map(weekly));
  const order = [1, 0, ...houses.slice(2).map((_, i) => i + 2)];

  return <>
    <section className="cream">
      <div className="cw-wrap budget-intro">
        <div>
          <p className="cw-kicker">Budget · Flat 4B · Demo</p>
          <h1>What can you<br />actually afford?</h1>
          <p>Set your weekly limit. We’ll show which houses fit, and what’s left for the fun stuff.</p>
        </div>
        <div className="budget-control white">
          <label htmlFor="weekly-limit" className="cw-kicker">Your weekly budget</label>
          <div><output htmlFor="weekly-limit" className="display">{money(budget)}</output> per week</div>
          <input id="weekly-limit" type="range" min={minimum} max={maximum} value={budget}
            aria-valuetext={`${money(budget)} per week`} style={{ "--fill": position(budget) } as CSSProperties}
            disabled={saving} onChange={event => { setStatus(""); setBudget(event.currentTarget.valueAsNumber); }} />
          <div className="limit-ends"><span>£{minimum}</span><span>£{maximum}</span></div>
          <button className="cw-pill blue" disabled={!profile || saving} onClick={saveBudget}>Save budget</button>
          {status && <p role="status">{status}</p>}
        </div>
      </div>
    </section>
    <section className="cw-wrap budget-fit">
      <p className="cw-kicker">What fits</p>
      <h2 aria-live="polite">{summary} at {money(budget)}.</h2>
      <ul>{order.map(i => {
        const house = houses[i];
        const cost = weekly(house);
        const gap = Math.round((budget - cost) * 100) / 100;
        return <li key={i} className={["blue","yellow","pink"][i % 3]}>
          <h3>{house.name}</h3>
          <p>{money(house.rent)} rent · {house.bills ? `${money(house.bills)} bills` : "bills included"}</p>
          <strong className="display">{money(cost)}</strong>
          per week
          <b data-over={gap < 0}>{gap === 0 ? "On budget" : `${money(Math.abs(gap))} ${gap < 0 ? "over" : "left"}`}</b>
        </li>;
      })}</ul>
    </section>
    <SpendingChart house={houses[1]} />
    <section className="cw-wrap budget-limits">
      <p className="cw-kicker">The group</p>
      <h2>Everyone’s limit, side by side.</h2>
      <ul>{people.map((name,i) => <li key={name}>
        <span />{name}
        <div><span style={{width:hidden && i === 0 ? 0 : position(budgets[i])}} /></div>
        <strong className="display">{hidden && i === 0 ? "Private" : money(budgets[i]) + "/wk"}</strong>
      </li>)}</ul>
      <p>You’re adjusting Maya’s limit in this demo. {lowestMembers.join(" and ")} {lowestMembers.length === 1 ? "has" : "share"} the lowest shared limit at {money(lowest)}/wk.
        {" "}{cheapest > lowest ? `The cheapest house is ${money(cheapest - lowest)} over that.` : "At least one house fits all shared budgets."}</p>
    </section>
    <section className="blue budget-next">
      <div className="cw-wrap"><h2>Budget set? Time to vote.</h2>
        <Link className="cw-pill yellow" href="/groups">Back to my group</Link>
      </div>
    </section>
  </>;
}
