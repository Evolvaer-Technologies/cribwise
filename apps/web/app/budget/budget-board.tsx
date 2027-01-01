"use client";

import { useExperience } from "../account/role";
import { parsePence } from "../../lib/parse-pence";
import { convertPeriod } from "@evolvaer/contracts";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ContributionPlanner } from "../contribution-planner";

import Image from "next/image";
import Link from "next/link";
import { minimum, maximum } from "../onboarding/preferences";
import { useEffect, useState, type CSSProperties } from "react";
import { listingPhoto, type Listing } from "../houses/catalog";
import { examples, money, people, useFlatDemo, type House } from "../flat-demo";
import { useHousingProfiles } from "../housing-profiles";

const position = (value: number) => `${100 * (value - minimum) / (maximum - minimum)}%`;
const pence = (pounds: number) => Math.round(pounds * 100);
const weeklyCost = (house: House) => pence(house.rent) + pence(house.bills);
function periodCost(weeklyPence: number, monthly: boolean) {
  return monthly
    ? convertPeriod({ currency: "GBP", minorUnits: weeklyPence }, "week", "month").minorUnits
    : weeklyPence;
}

function amount(weeklyPence: number, monthly: boolean) {
  return money(periodCost(weeklyPence, monthly) / 100);
}

const livingCosts = [
  { name: "Food", sample: "35", colour: "var(--pink)" },
  { name: "Travel", sample: "10", colour: "#9b79e3" },
  { name: "Going out", sample: "20", colour: "var(--green)" },
  { name: "Other", sample: "0", colour: "#ff905e" },
];

type SpendingProps = {
  houses: House[];
  index: number;
  select: (index: number) => void;
  monthly: boolean;
};

function BudgetAmount({ label, value, setValue, frequency, optional = false }: {
  label: string;
  value: string;
  setValue: (value: string) => void;
  frequency: "week" | "month";
  optional?: boolean;
}) {
  const minor = parsePence(value);
  const base = (optional ? 500 : 1500) * (frequency === "week" ? 1 : 4);
  const [typedMax, setTypedMax] = useState(0);
  return <div>
    <label>{label} (£)
      <input inputMode="decimal" autoComplete="off" placeholder={optional ? "Optional" : undefined}
        value={value} aria-invalid={!!value.trim() && minor === null}
        onChange={event => {
          const next = event.target.value;
          setTypedMax(Math.ceil((parsePence(next) ?? 0) / 100));
          setValue(next);
        }} />
    </label>
    {minor !== null && <input type="range" min="0" max={Math.max(base, typedMax, Math.ceil(minor / 100))}
      step="0.01" value={minor / 100} aria-label={`Adjust ${label.toLowerCase()} per ${frequency}`}
      aria-valuetext={`${money(minor / 100)} per ${frequency}`}
      onChange={event => setValue(event.target.value)} />}
  </div>;
}

function IncomePlan({ houses, index, select, extras, monthly }: SpendingProps & { extras: number | null }) {
  useEffect(() => {
    if (window.location.hash === "#savings") revealPlanner("savings");
  }, []);
  const [income, setIncome] = useState("");
  const [goal, setGoal] = useState("");
  const [frequency, setFrequency] = useState<"week" | "month">(monthly ? "month" : "week");
  const period = monthly ? "month" : "week";
  const pay = parsePence(income);
  const target = goal.trim() ? parsePence(goal) : 0;
  const invalidPay = !!income.trim() && pay === null;
  const convert = (minorUnits: number) =>
    convertPeriod({ currency: "GBP", minorUnits }, frequency, period).minorUnits;
  const savings = target === null ? null : convert(target);
  const balances = pay === null || extras === null ? [] : houses.map(house =>
    convert(pay) - periodCost(weeklyCost(house) + extras, monthly)
  );
  const balance = balances[index] ?? null;
  const covered = balance !== null && savings !== null && savings > 0
    ? Math.min(savings, Math.max(0, balance)) : null;
  const results = savings === null ? [] : balances.map(value => value - savings);
  const remaining = results[index] ?? null;
  const scale = Math.max(1, ...results.map(Math.abs));
  const format = (value: number) => money(Math.abs(value) / 100);

  return (
    <details id="savings" className="living-editor income-plan">
      <summary>Income and savings</summary>
      <p>Use your take-home pay. These figures stay on this page and clear on reload.</p>
      <label className="income-period">
        Enter amounts
        <select value={frequency} onChange={event => setFrequency(event.target.value === "week" ? "week" : "month")}>
          <option value="week">Per week</option>
          <option value="month">Per month</option>
        </select>
      </label>
      <div className="living-fields">
        <BudgetAmount label="Take-home pay" value={income} setValue={setIncome} frequency={frequency} />
        <BudgetAmount label="Savings goal" value={goal} setValue={setGoal} frequency={frequency} optional />
      </div>
      {(invalidPay || target === null) && (
        <p role="alert">Enter zero or a positive amount with up to two decimal places.</p>
      )}
      <div className="income-result" aria-live="polite" aria-atomic="true">
        {extras === null ? "Check your living costs to see the estimate." : balance !== null && (
          <>
            <span>After rent, bills and living costs</span>
            <strong data-short={balance < 0}>
              {format(balance)} {balance < 0 ? "short" : "left"} per {period}
            </strong>
            {covered !== null && savings !== null && remaining !== null && (
              <div className="goal-fit">
                <div className="goal-gauge" aria-hidden="true" style={{
                  background: `conic-gradient(#219c70 ${100 * covered / savings}%, var(--track) 0)`,
                }}>
                  <b>{Math.floor(100 * covered / savings)}%</b>
                </div>
                <div><b>{covered === savings ? "Goal fits" : "Room for savings"}</b>
                  <span>{format(covered)} of {format(savings)} per {period}</span>
                </div>
                <span>{remaining < 0
                  ? `${format(remaining)} more needed per ${period} to cover spending and your savings goal.`
                  : `${format(remaining)} left per ${period} after saving ${format(savings)}.`}</span>
              </div>
            )}
          </>
        )}
      </div>
      {results.length > 0 && (
        <div className="home-balances" role="group" aria-label="Compare remaining money">
          <h3>{monthly ? "Monthly" : "Weekly"} balance by home</h3>
          <p>After housing, living costs{savings ? " and savings" : ""}. Select a home to see its breakdown.</p>
          <div className="balance-scale" aria-hidden="true"><span>Short</span><span>£0</span><span>Left</span></div>
          {results.map((value, i) => (
            <button key={i} type="button" aria-pressed={index === i} onClick={() => select(i)}>
              <span>{houses[i].name}</span>
              <strong data-short={value < 0}>
                {value === 0 ? "Break even" : format(value) + (value < 0 ? " short" : " left")}
              </strong>
              <span className="balance-track" aria-hidden="true">
                <span data-short={value < 0} style={{ width: Math.abs(value) / scale * 50 + "%" }} />
              </span>
            </button>
          ))}
        </div>
      )}
      <button disabled={!income && !goal} onClick={() => { setIncome(""); setGoal(""); }}>
        Clear income and savings
      </button>
    </details>
  );
}

function SpendingChart({ houses, index, select, monthly, limit }: SpendingProps & { limit: number }) {
  const [category, setCategory] = useState<string | null>(null);
  const house = houses[index] ?? houses[0];
  const [inputs, setInputs] = useState(() => livingCosts.map(item => item.sample));
  const housing = weeklyCost(house);
  const gap = periodCost(limit, monthly) - periodCost(housing, monthly);
  const costs = inputs.map(parsePence);
  const valid = costs.every(value => value !== null);
  const customised = inputs.some((value, i) => value !== livingCosts[i].sample);
  const extras = valid ? costs.reduce((total, value) => total + value, 0) : null;
  const items = valid ? [
    { name: "Rent", amount: pence(house.rent), colour: "var(--blue)" },
    { name: "Bills", amount: pence(house.bills), colour: "var(--yellow)" },
    ...livingCosts.map((item, i) => ({ ...item, amount: costs[i] })),
  ] : [];
  const sum = items.reduce((total, item) => total + item.amount, 0);
  let offset = 0;
  const slices = items.map(item => {
    const start = offset;
    const share = sum ? item.amount / sum : 0;
    offset += share;
    return {
      ...item, percent: (share * 100).toFixed(1),
      stop: `${category && category !== item.name ? "var(--track)" : item.colour} ${start * 100}% ${offset * 100}%`,
    };
  });

  const chosen = slices.find(item => item.name === category);
  return <section className="spend-detail" id="spending" tabIndex={-1}>
    <h2>Estimated {monthly ? "monthly" : "weekly"} spending</h2>
    <select aria-label="Home for spending breakdown" value={houses.indexOf(house)} onChange={e => select(Number(e.target.value))}>
      {houses.map((h,i) => <option key={i} value={i}>{h.name}</option>)}
    </select>
    <div className="spend-limit" data-over={gap < 0}>
      <span>Rent + bills <b>{amount(housing, monthly)}</b></span>
      <span>Your limit <b>{amount(limit, monthly)}</b></span>
      <strong>{gap === 0 ? "On your housing limit" : money(Math.abs(gap) / 100) + (gap < 0 ? " over" : " under") + " your housing limit"}</strong>
    </div>
    <details className="living-editor">
      <summary>Adjust living costs</summary>
      <p>Enter weekly amounts in pounds. These apply to every home here and clear on reload.</p>
      <div className="living-fields">
        {livingCosts.map((item, i) => (
          <label key={item.name}>
            {item.name} (£/week)
            <input
              type="text" inputMode="decimal" autoComplete="off"
              value={inputs[i]} aria-invalid={costs[i] === null}
              aria-describedby={costs[i] === null ? "expense-error" : undefined}
              onChange={event => {
                const next = event.currentTarget.value;
                setInputs(current => current.map((value, j) => i === j ? next : value));
              }}
            />
          </label>
        ))}
      </div>
      <button disabled={!customised} onClick={() => setInputs(livingCosts.map(item => item.sample))}>
        Reset to example costs
      </button>
    </details>
    <IncomePlan houses={houses} index={houses.indexOf(house)} select={select} extras={extras} monthly={monthly} />
    {extras === null ? (
      <p id="expense-error" role="alert">Enter each weekly cost with up to two decimal places. Use 0 for no cost.</p>
    ) : <>
    <figure aria-label="Spending by category">
      <div className="spend-ring" style={{background: sum ? `conic-gradient(${slices.map(slice => slice.stop).join(", ")})` : "var(--track)"}}>
        <strong className="display" aria-live="polite">
          <small>{chosen?.name ?? "Total"}</small>
          {amount(chosen?.amount ?? sum, monthly)}
          <small>per {monthly ? "month" : "week"}</small>
        </strong>
      </div>
      <ul>{slices.map(slice => <li key={slice.name}>
        <button type="button" aria-pressed={category === slice.name}
          onClick={() => setCategory(category === slice.name ? null : slice.name)}>
          <span style={{ background: slice.colour }} />{slice.name}
          <b>{amount(slice.amount, monthly)}</b><small>{slice.percent}%</small>
        </button>
      </li>)}</ul>
      <figcaption>
        <button type="button" onClick={() => setCategory(null)} disabled={!chosen}>
          {chosen ? "Show total" : "Total"} · {amount(sum, monthly)}
        </button>
        <span>{amount(extras, monthly)} in {customised ? "planned" : "example"} living costs</span>
      </figcaption>
    </figure>
    </>}
  </section>;
}

const shortcuts = [
  { id: "affordability", label: "Limit", icon: "M3 7h8m4 0h6M3 17h3m4 0h11M15 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0" },
  { id: "spending", label: "Spending", icon: "M10 3a9 9 0 1 0 11 11H10ZM14 2v8h8a9 9 0 0 0-8-8Z" },
  { id: "savings", label: "Savings", icon: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 8c-1-2-6-2-5 2l1 3-2 4h6M8 12h6" },
  { id: "split", label: "Split", icon: "M12 21V11M12 13 4 5m0 6V5h6m2 8 8-8m-6 0h6v6" },
];

function revealPlanner(id: string) {
  if (id !== "savings" && id !== "split") return;
  const panel = document.getElementById(id);
  if (panel instanceof HTMLDetailsElement) {
    panel.open = true;
    panel.querySelector("summary")?.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "start" });
  }
}

function BudgetShortcuts() {
  const renter = useExperience() === "renter";
  useEffect(() => {
    const followHash = () => revealPlanner(window.location.hash.slice(1));
    followHash();
    window.addEventListener("hashchange", followHash);
    return () => window.removeEventListener("hashchange", followHash);
  }, []);

  return <nav className="budget-shortcuts" aria-label="Budget tools">
    {shortcuts.filter(item => renter || item.id !== "split").map(({ id, label, icon }) => (
      <a key={id} href={`#${id}`} onClick={event => {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) revealPlanner(id);
      }}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d={icon} />
        </svg>
        {label}
      </a>
    ))}
  </nav>;
}

export function BudgetBoard({ shortlist }: { shortlist?: Listing[] }) {
  const renter = useExperience() === "renter";
  const { hideBudget: hidden, budgets, houses: defaults } = useFlatDemo();
  const houses = shortlist ?? defaults;
  const { activeProfile, updateProfile } = useHousingProfiles();
  const [budgetOverride, setBudgetOverride] = useState<number | null>(null);
  const budget = budgetOverride ?? activeProfile?.weeklyBudget ?? budgets[0];
  const [status, setStatus] = useState("");
  const [monthly, setMonthly] = useState(false);
  const [index, setIndex] = useState(1);
  function changeLimit(value: number) {
    setStatus("");
    setBudgetOverride(Math.min(maximum, Math.max(minimum, value)));
  }
  const limit = pence(budget);
  const fits = houses.filter(h => weeklyCost(h) <= limit).length;
  const shared = budgets.slice(hidden ? 1 : 0).map(pence);
  const lowest = Math.min(...shared);
  const selected = houses[index] ?? houses[0];
  const selectedCost = weeklyCost(selected);
  const sharedScale = Math.max(1, selectedCost, ...shared);
  const fitCount = (cost: number) => shared.filter(value => value >= cost).length;
  const covered = fitCount(selectedCost);
  const sharedGap = (value: number) =>
    money(Math.abs(periodCost(value, monthly) - periodCost(selectedCost, monthly)) / 100);
  const cheapest = Math.min(...houses.map(weeklyCost));
  const lowestHome = houses.find(h => weeklyCost(h) === cheapest);
  const displayGap = (cost: number) =>
    money(Math.abs(periodCost(limit, monthly) - periodCost(cost, monthly)) / 100);
  const [lowestFirst, setLowestFirst] = useState(false);
  const order = [1, 0, ...houses.slice(2).map((_, i) => i + 2)];
  if (lowestFirst) order.sort((a, b) => weeklyCost(houses[a]) - weeklyCost(houses[b]));
  const scale = Math.max(1, limit, ...houses.map(weeklyCost));
  const width = (value: number) => (100 * value / scale) + "%";

  return <div className="cw-wrap budget-workspace">
    <section className="budget-intro">
      <Image src="/landing/plan-budget.webp" alt="" width={960} height={540} sizes="(max-width: 1400px) 92vw, 1248px" preload />
      <p className="cw-kicker">Budget · {shortlist ? "Shortlisted examples" : "Example homes"}</p>
      <h1>What can I afford?</h1>
      <p>Set your share of rent and bills.</p>
      <a className="budget-jump" href="#budget-results">
        <span aria-hidden="true">
          {houses.map((house, i) => <svg key={i} viewBox="0 0 24 24" width="21" height="21"
            fill={weeklyCost(house) <= limit ? "#ffda51" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M2 10 12 2l10 8v11H2Z" />
            {weeklyCost(house) <= limit && <path d="m7.5 13 3 3 6-6" stroke="#12121b" fill="none" />}
          </svg>)}
        </span>
        {fits} of {houses.length} fit
        <span aria-hidden="true">↓</span>
      </a>
    </section>
    <BudgetShortcuts />
    <div className="budget-grid">
      <section className="budget-control" id="affordability" tabIndex={-1}>
        <div className="budget-period" role="group" aria-label="Budget period">
          <button aria-pressed={!monthly} onClick={() => setMonthly(false)}>Weekly</button>
          <button aria-pressed={monthly} onClick={() => setMonthly(true)}>Monthly</button>
        </div>
        <label htmlFor="weekly-limit">Your housing limit</label>
        <div className="budget-amount">
          <button type="button" aria-label="Decrease weekly limit by £1" disabled={budget <= minimum}
            onClick={() => changeLimit(budget - 1)}>−</button>
          <output htmlFor="weekly-limit" className="display">{amount(limit, monthly)}</output>
          <button type="button" aria-label="Increase weekly limit by £1" disabled={budget >= maximum}
            onClick={() => changeLimit(budget + 1)}>+</button>
        </div>
        <input id="weekly-limit" type="range" min={minimum} max={maximum} value={budget}
          aria-valuetext={`${amount(limit, monthly)} per ${monthly ? "month" : "week"}`} style={{ "--fill": position(budget) } as CSSProperties}
          onChange={event => changeLimit(event.currentTarget.valueAsNumber)} />
        <div className="limit-ends"><span>{amount(pence(minimum), monthly)}</span><span>{amount(pence(maximum), monthly)}</span></div>
        {monthly && <p>52-week average · Adjusts by £1/week. Saves as {money(budget)}/week.</p>}
        <p className="budget-summary" aria-live="polite">
          {limit < cheapest
            ? `${lowestHome?.name} is closest at ${displayGap(cheapest)} over.`
            : limit === cheapest
              ? `${lowestHome?.name} matches your limit exactly.`
              : `${displayGap(cheapest)} left in your housing budget with ${lowestHome?.name}.`}
        </p>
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
        {renter && <Link href="/profile?edit=budget">Edit profile budget</Link>}
      </section>
      <section className="budget-fit" id="budget-results" tabIndex={-1}>
        <h2 aria-live="polite">{fits} of {houses.length} homes within budget</h2>
        <div className="fit-tools">
          <div className="fit-key">
            <span>Rent</span><span>Bills</span><span>Your limit</span>
          </div>
          <button type="button" aria-pressed={lowestFirst} onClick={() => setLowestFirst(!lowestFirst)}>
            <span aria-hidden="true">{lowestFirst ? "✓" : "↓"}</span> Lowest cost first
          </button>
        </div>
        <ul>{order.map(i => {
          const house = houses[i];
          const cost = weeklyCost(house);
          const gap = limit - cost;
          const photo = shortlist ? shortlist[i].image : examples.indexOf(house);
          const breakdown = [
            { label: "Rent", value: pence(house.rent) },
            { label: "Bills", value: pence(house.bills) },
            { label: "Total", value: cost },
            { label: "Your limit", value: limit },
          ];
          return <li key={i}>
            {photo >= 0 ? <Image src={listingPhoto(photo)} alt="" width={240} height={160} sizes="(max-width: 540px) 36vw, 160px" />
              : <span className="budget-placeholder">Example</span>}
            <div className="fit-overview">
              <h3><a href="#spending" onClick={() => setIndex(i)}>{house.name} <span aria-hidden="true">↘</span></a></h3>
              <div className="budget-price">
                <strong className="display">{amount(cost, monthly)}<small>/{monthly ? "mo" : "wk"}</small></strong>
                <b data-over={gap < 0}>{gap === 0 ? "On budget" : `${displayGap(cost)} ${gap < 0 ? "over" : "left"}`}</b>
              </div>
            </div>
            <div className="fit-track" aria-hidden="true">
              <span style={{ width: width(pence(house.rent)) }} />
              <span style={{ width: width(pence(house.bills)) }} />
              <i style={{ left: width(limit) }} />
            </div>
            <details className="fit-breakdown">
              <summary>
                <span>{amount(pence(house.rent), monthly)} rent · {house.bills ? `${amount(pence(house.bills), monthly)} bills` : "bills included"}</span>
                <span aria-hidden="true">⌄</span>
              </summary>
              <table aria-label={`${house.name} cost breakdown`}>
                <thead><tr><th scope="col">Cost</th><th scope="col">Weekly</th><th scope="col">Monthly</th></tr></thead>
                <tbody>{breakdown.map(({ label, value }) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{amount(value, false)}</td>
                    <td>{amount(value, true)}</td>
                  </tr>
                ))}</tbody>
              </table>
              <p>Monthly averages use 52 weeks. Totals are rounded separately.</p>
            </details>
          </li>;
        })}</ul>
        <Link href={shortlist ? "/compare?homes="+shortlist.map(home=>home.id).join(",")+"&sample=1" : "/compare"}>
          {shortlist ? "Back to shortlist" : "Compare homes"} →
        </Link>
      </section>
    </div>
    <ExplanationPanel area="budget" weeklyCosts={houses.map(h => weeklyCost(h) / 100)} basis={`Housing limit of ${money(budget)} per week. ${fits} of ${houses.length} example homes fit this limit.`} />
    {renter && <ContributionPlanner plannerId="split" weeklyLimit={budget} homes={houses.map(h => ({ name: h.name, rent: h.rent, bills: h.bills, perPerson: true }))} />}
    <div className="budget-grid budget-details">
      <SpendingChart limit={limit} key={activeProfile?.id ?? "guest"} houses={houses} index={index} select={setIndex} monthly={monthly} />
      {renter && <section className="budget-limits" id="housemate-limits" aria-label="Example housemate limits">
        <h2>Can we all afford it?</h2>
        <p>Example housemates · Separate from your personal budget</p>
        <select aria-label="Home for housemate limits" value={houses.indexOf(selected)}
          onChange={event => setIndex(Number(event.target.value))}>
          {houses.map((home, i) => <option key={i} value={i}>{home.name}</option>)}
        </select>
        <div className="shared-summary" aria-live="polite">
          <strong>{covered} of {shared.length} shared budgets fit</strong>
          <div className="shared-segments" aria-hidden="true">
            {shared.map((_, i) => <span key={i} data-filled={i < covered} />)}
          </div>
          <span>Lowest shared limit per person</span>
          <div className="shared-gap">
            <strong className="display">{amount(lowest, monthly)}/{monthly ? "mo" : "wk"}</strong>
            <b>{selectedCost === lowest ? "On the limit" :
              sharedGap(lowest) + (selectedCost > lowest ? " over" : " left")}</b>
          </div>
        </div>
        <p className="shared-marker">Rent + bills · {amount(selectedCost, monthly)}/{monthly ? "mo" : "wk"}</p>
        <ul>{people.map((name, i) => {
          const value = hidden && i === 0 ? null : pence(budgets[i]);
          return <li key={name}>
            <span aria-hidden="true">{name[0]}</span>
            <strong>{name}</strong>
            {value === null ? <small>Private</small> : <>
              <b>Limit {amount(value, monthly)}</b>
              <div aria-hidden="true">
                <span style={{ width: 100 * value / sharedScale + "%" }} />
                <i style={{ left: 100 * selectedCost / sharedScale + "%" }} />
              </div>
              <small data-over={value < selectedCost}>{value === selectedCost ? "On budget" :
                sharedGap(value) + (value < selectedCost ? " over" : " left")}</small>
            </>}
          </li>;
        })}</ul>
        <div className="shared-options" role="group" aria-label="Compare shared budgets">
          <h3>How many budgets fit?</h3>
          {houses.map((home, i) => {
            const count = fitCount(weeklyCost(home));
            return <button key={i} type="button" aria-pressed={selected === home} onClick={() => setIndex(i)}>
              <strong>{home.name}</strong>
              <span>{count} of {shared.length}</span>
              <span className="shared-segments" aria-hidden="true">
                {shared.map((_, j) => <span key={j} data-filled={j < count} />)}
              </span>
            </button>;
          })}
        </div>
        <Link href="/groups">Vote with your group →</Link>
      </section>}
    </div>
  </div>;
}
