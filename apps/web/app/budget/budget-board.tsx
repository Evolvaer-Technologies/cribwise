"use client";

import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ContributionPlanner } from "../contribution-planner";

import Image from "next/image";
import Link from "next/link";
import { minimum, maximum } from "../onboarding/preferences";
import { useState, type CSSProperties } from "react";
import { examples, money, people, useFlatDemo, type House } from "../flat-demo";
import { useHousingProfiles } from "../housing-profiles";

const position = (value: number) => `${100 * (value - minimum) / (maximum - minimum)}%`;
const weekly = (house: House) => (Math.round(house.rent * 100) + Math.round(house.bills * 100)) / 100;

function SpendingChart({ houses }: { houses: House[] }) {
  const [index, setIndex] = useState(1);
  const house = houses[index] ?? houses[1];
  const items = [
    { name: "Rent", amount: house.rent, colour: "var(--blue)" },
    { name: "Bills", amount: house.bills, colour: "var(--yellow)" },
    { name: "Food", amount: 35, colour: "var(--pink)" },
    { name: "Going out", amount: 20, colour: "var(--green)" },
    { name: "Travel", amount: 10, colour: "#9b79e3" },
  ];
  const sum = items.reduce((sum, item) => sum + item.amount, 0);
  let offset = 0;
  const slices = items.map(item => {
    const start = offset;
    const share = item.amount / sum;
    offset += share;
    return {
      ...item, percent: (share * 100).toFixed(1),
      stop: `${item.colour} ${start * 100}% ${offset * 100}%`,
    };
  });

  return <section className="spend-detail">
    <h2>Estimated weekly spending</h2>
    <select aria-label="Home for spending breakdown" value={houses.indexOf(house)} onChange={e => setIndex(Number(e.target.value))}>
      {houses.map((h,i) => <option key={i} value={i}>{h.name}</option>)}
    </select>
    <figure>
      <div className="spend-ring" style={{background: `conic-gradient(${slices.map(slice => slice.stop).join(", ")})`}}>
        <strong className="display" aria-live="polite">{money(sum)}<small>per week</small></strong>
      </div>
      <ul>{slices.map(slice => <li key={slice.name}>
        <span style={{ background: slice.colour }} />{slice.name}
        <b>{money(slice.amount)}</b><small>{slice.percent}%</small>
      </li>)}</ul>
    </figure>
    <p>Includes £65 in sample living costs for food, going out and travel. Your housing limit covers rent and bills only.</p>
  </section>;
}

export function BudgetBoard() {
  const { hideBudget: hidden, budgets, houses } = useFlatDemo();
  const { activeProfile, updateProfile } = useHousingProfiles();
  const [budgetOverride, setBudgetOverride] = useState<number | null>(null);
  const budget = budgetOverride ?? activeProfile?.weeklyBudget ?? budgets[0];
  const [status, setStatus] = useState("");
  const fits = houses.filter(h => weekly(h) <= budget).length;
  const lowest = Math.min(...budgets.slice(hidden ? 1 : 0));
  const lowestMembers = people.filter((_, i) => (!hidden || i !== 0) && budgets[i] === lowest);
  const cheapest = Math.min(...houses.map(weekly));
  const order = [1, 0, ...houses.slice(2).map((_, i) => i + 2)];

  return <div className="cw-wrap budget-workspace">
    <section className="budget-intro">
      <Image src="/landing/plan-budget.webp" alt="" width={960} height={540} sizes="(max-width: 1400px) 92vw, 1248px" preload />
      <p className="cw-kicker">Flat 4B</p>
      <h1>Weekly budget</h1>
      <p>Set a rent and bills limit to see which homes fit.</p>
    </section>
    <ExplanationPanel area="budget" weeklyCosts={houses.map(weekly)} basis={`Example housing limit of ${money(budget)} per week. ${fits} of ${houses.length} homes fit this limit.`} />
    <div className="budget-grid">
    <section className="budget-control cream">
        <label htmlFor="weekly-limit">Your housing limit</label>
        <div><output htmlFor="weekly-limit" className="display">{money(budget)}</output> per week</div>
        <input id="weekly-limit" type="range" min={minimum} max={maximum} value={budget}
          aria-valuetext={`${money(budget)} per week`} style={{ "--fill": position(budget) } as CSSProperties}
          onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            setStatus("");
            setBudgetOverride(value);
          }} />
        <div className="limit-ends"><span>£{minimum}</span><span>£{maximum}</span></div>
        <button className="cw-pill blue" onClick={async () => {
          if (!activeProfile) {
            setStatus("No housing profile is selected. Create one in your profile to save this budget.");
            return;
          }
          try {
            await updateProfile(activeProfile, {
              name: activeProfile.name,
              householdType: activeProfile.householdType,
              weeklyBudget: budget,
              preferredAreas: activeProfile.preferredAreas,
              hardConstraints: activeProfile.hardConstraints,
              weightedPreferences: activeProfile.weightedPreferences,
              destinationPreferences: activeProfile.destinationPreferences,
              financialPreferences: activeProfile.financialPreferences,
              recommendationsEnabled: activeProfile.recommendationsEnabled,
              feedbackProcessingAllowed: activeProfile.feedbackProcessingAllowed,
              onboardingCompleted: activeProfile.onboardingCompleted,
            });
            setStatus("Budget saved to your selected housing profile.");
          } catch {
            setStatus("Couldn’t save your budget. Check your connection and try again.");
          }
        }}>Keep budget</button>
        {status && <p role={status.startsWith("Couldn’t") ? "alert" : "status"}>{status}</p>}
        <Link href="/profile?edit=budget">Edit profile budget</Link>
      </section>
      <section className="budget-fit">
        <h2 aria-live="polite">{fits} of {houses.length} homes within budget</h2>
        <ul>{order.map(i => {
          const house = houses[i];
          const cost = weekly(house);
          const gap = Math.round((budget - cost) * 100) / 100;
          const photo = examples.indexOf(house);
          return <li key={i}>
            {photo >= 0 ? <Image src={`/houses/${photo}.png`} alt="" width={240} height={160} sizes="112px" />
              : <span className="budget-placeholder">Example</span>}
            <div>
              <h3>{house.name}</h3>
              <p>{money(house.rent)} rent · {house.bills ? `${money(house.bills)} bills` : "bills included"}</p>
            </div>
            <div className="budget-price">
              <strong className="display">{money(cost)}<small>/wk</small></strong>
              <b data-over={gap < 0}>{gap === 0 ? "On budget" : `${money(Math.abs(gap))} ${gap < 0 ? "over" : "left"}`}</b>
            </div>
          </li>;
        })}</ul>
        <Link href="/compare">Compare homes →</Link>
      </section>
    </div>
    <ContributionPlanner weeklyLimit={budget} homes={houses.map(h => ({ name: h.name, rent: h.rent, bills: h.bills, perPerson: true }))} />
    <div className="budget-grid budget-details">
      <SpendingChart houses={houses} />
      <section className="budget-limits">
        <h2>Example housemate weekly limits</h2>
        <ul>{people.map((name,i) => <li key={name}>
          <span aria-hidden="true">{name[0]}</span>{name}
          <div><span style={{width:hidden && i === 0 ? 0 : `${100 * budgets[i] / maximum}%`}} /></div>
          <strong className="display">{hidden && i === 0 ? "Private" : money(budgets[i]) + "/wk"}</strong>
        </li>)}</ul>
        <p>These example limits are separate from your selected housing profile. {lowestMembers.join(" and ")} {lowestMembers.length === 1 ? "has" : "share"} the lowest shared limit at {money(lowest)}/wk.
          {" "}{cheapest > lowest ? `The cheapest house is ${money(cheapest - lowest)} over that.` : "At least one house fits all shared budgets."}</p>
        <Link href="/groups">Vote with your group →</Link>
      </section>
    </div>
  </div>;
}
