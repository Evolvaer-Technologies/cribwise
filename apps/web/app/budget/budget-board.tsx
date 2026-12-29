"use client";

import { parsePence } from "../../lib/parse-pence";
import { convertPeriod } from "@evolvaer/contracts";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ContributionPlanner } from "../contribution-planner";

import Image from "next/image";
import Link from "next/link";
import { minimum, maximum } from "../onboarding/preferences";
import { useState, type CSSProperties } from "react";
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

function IncomePlan({ houses, index, select, extras, monthly }: SpendingProps & { extras: number | null }) {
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
  const results = savings === null ? [] : balances.map(value => value - savings);
  const remaining = results[index] ?? null;
  const scale = Math.max(1, ...results.map(Math.abs));
  const format = (value: number) => money(Math.abs(value) / 100);

  return (
    <details className="living-editor income-plan">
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
        <label>Take-home pay (£)
          <input inputMode="decimal" autoComplete="off" value={income}
            onChange={event => setIncome(event.target.value)} aria-invalid={invalidPay} />
        </label>
        <label>Savings goal (£)
          <input inputMode="decimal" autoComplete="off" placeholder="Optional" value={goal}
            onChange={event => setGoal(event.target.value)} aria-invalid={target === null} />
        </label>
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
            {remaining !== null && savings !== null && savings > 0 && (
              <span>{remaining < 0
                ? `${format(remaining)} more needed per ${period} to cover spending and your savings goal.`
                : `${format(remaining)} left per ${period} after saving ${format(savings)}.`}</span>
            )}
          </>
        )}
      </div>
      {results.length > 0 && (
        <div className="home-balances" role="group" aria-label="Compare remaining money">
          <h3>{monthly ? "Monthly" : "Weekly"} balance by home</h3>
          <p>After housing, living costs{savings ? " and savings" : ""}. Select a home to see its breakdown.</p>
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

function SpendingChart({ houses, index, select, monthly }: SpendingProps) {
  const house = houses[index] ?? houses[0];
  const [inputs, setInputs] = useState(() => livingCosts.map(item => item.sample));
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
      stop: `${item.colour} ${start * 100}% ${offset * 100}%`,
    };
  });

  return <section className="spend-detail" id="spending" tabIndex={-1}>
    <h2>Estimated {monthly ? "monthly" : "weekly"} spending</h2>
    <select aria-label="Home for spending breakdown" value={houses.indexOf(house)} onChange={e => select(Number(e.target.value))}>
      {houses.map((h,i) => <option key={i} value={i}>{h.name}</option>)}
    </select>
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
    <figure>
      <div className="spend-ring" style={{background: `conic-gradient(${slices.map(slice => slice.stop).join(", ")})`}}>
        <strong className="display" aria-live="polite">{amount(sum, monthly)}<small>per {monthly ? "month" : "week"}</small></strong>
      </div>
      <ul>{slices.map(slice => <li key={slice.name}>
        <span style={{ background: slice.colour }} />{slice.name}
        <b>{amount(slice.amount, monthly)}</b><small>{slice.percent}%</small>
      </li>)}</ul>
    </figure>
    <p>Includes <b>{amount(extras, monthly)}</b> in {customised ? "planned" : "example"} living costs.
      Your housing limit covers rent and bills only.</p>
    </>}
  </section>;
}

export function BudgetBoard() {
  const { hideBudget: hidden, budgets, houses } = useFlatDemo();
  const { activeProfile, updateProfile } = useHousingProfiles();
  const [budgetOverride, setBudgetOverride] = useState<number | null>(null);
  const budget = budgetOverride ?? activeProfile?.weeklyBudget ?? budgets[0];
  const [status, setStatus] = useState("");
  const [monthly, setMonthly] = useState(false);
  const [index, setIndex] = useState(1);
  const limit = pence(budget);
  const fits = houses.filter(h => weeklyCost(h) <= limit).length;
  const shared = budgets.slice(hidden ? 1 : 0).map(pence);
  const lowest = Math.min(...shared);
  const selected = houses[index] ?? houses[0];
  const selectedCost = weeklyCost(selected);
  const sharedScale = Math.max(1, selectedCost, ...shared);
  const covered = shared.filter(value => value >= selectedCost).length;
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
      <p className="cw-kicker">Budget planner · Example homes</p>
      <h1>What can I afford?</h1>
      <p>Set your share of rent and bills. See which homes fit.</p>
    </section>
    <div className="budget-grid">
      <section className="budget-control">
        <div className="budget-period" role="group" aria-label="Budget period">
          <button aria-pressed={!monthly} onClick={() => setMonthly(false)}>Weekly</button>
          <button aria-pressed={monthly} onClick={() => setMonthly(true)}>Monthly</button>
        </div>
        <label htmlFor="weekly-limit">Your housing limit</label>
        <div className="budget-amount">
          <output htmlFor="weekly-limit" className="display">{amount(limit, monthly)}</output>
          <span>per {monthly ? "month" : "week"}</span>
        </div>
        <input id="weekly-limit" type="range" min={minimum} max={maximum} value={budget}
          aria-valuetext={`${amount(limit, monthly)} per ${monthly ? "month" : "week"}`} style={{ "--fill": position(budget) } as CSSProperties}
          onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            setStatus("");
            setBudgetOverride(value);
          }} />
        <div className="limit-ends"><span>{amount(pence(minimum), monthly)}</span><span>{amount(pence(maximum), monthly)}</span></div>
        {monthly && <p>Monthly average based on 52 weeks. Saves as {money(budget)} per week.</p>}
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
        <Link href="/profile?edit=budget">Edit profile budget</Link>
      </section>
      <section className="budget-fit">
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
          const photo = examples.indexOf(house);
          return <li key={i}>
            {photo >= 0 ? <Image src={`/houses/${photo}.png`} alt="" width={240} height={160} sizes="112px" />
              : <span className="budget-placeholder">Example</span>}
            <div>
              <h3><a href="#spending" onClick={() => setIndex(i)}>{house.name} <span aria-hidden="true">↘</span></a></h3>
              <p>{amount(pence(house.rent), monthly)} rent · {house.bills ? `${amount(pence(house.bills), monthly)} bills` : "bills included"}</p>
            </div>
            <div className="budget-price">
              <strong className="display">{amount(cost, monthly)}<small>/{monthly ? "mo" : "wk"}</small></strong>
              <b data-over={gap < 0}>{gap === 0 ? "On budget" : `${displayGap(cost)} ${gap < 0 ? "over" : "left"}`}</b>
            </div>
            <div className="fit-track" aria-hidden="true">
              <span style={{ width: width(pence(house.rent)) }} />
              <span style={{ width: width(pence(house.bills)) }} />
              <i style={{ left: width(limit) }} />
            </div>
          </li>;
        })}</ul>
        <Link href="/compare">Compare homes →</Link>
      </section>
    </div>
    <ExplanationPanel area="budget" weeklyCosts={houses.map(h => weeklyCost(h) / 100)} basis={`Housing limit of ${money(budget)} per week. ${fits} of ${houses.length} example homes fit this limit.`} />
    <ContributionPlanner weeklyLimit={budget} homes={houses.map(h => ({ name: h.name, rent: h.rent, bills: h.bills, perPerson: true }))} />
    <div className="budget-grid budget-details">
      <SpendingChart key={activeProfile?.id ?? "guest"} houses={houses} index={index} select={setIndex} monthly={monthly} />
      <section className="budget-limits" aria-label="Example housemate limits">
        <h2>Can we all afford it?</h2>
        <p>Example housemates · Separate from your personal budget</p>
        <select aria-label="Home for housemate limits" value={houses.indexOf(selected)}
          onChange={event => setIndex(Number(event.target.value))}>
          {houses.map((home, i) => <option key={i} value={i}>{home.name}</option>)}
        </select>
        <div className="shared-summary" aria-live="polite">
          <span>Lowest shared limit per person</span>
          <strong className="display">{amount(lowest, monthly)}/{monthly ? "mo" : "wk"}</strong>
          <span>{covered} of {shared.length} shared budgets fit</span>
          <b>{selectedCost === lowest ? "On the limit" :
            sharedGap(lowest) + (selectedCost > lowest ? " over" : " left")}</b>
        </div>
        <p className="shared-marker">Rent + bills · {amount(selectedCost, monthly)}/{monthly ? "mo" : "wk"}</p>
        <ul>{people.map((name, i) => {
          const value = hidden && i === 0 ? null : pence(budgets[i]);
          return <li key={name}>
            <span aria-hidden="true">{name[0]}</span>
            <strong>{name}</strong>
            {value === null ? <small>Private</small> : <>
              <b>{amount(value, monthly)}</b>
              <div aria-hidden="true">
                <span style={{ width: 100 * value / sharedScale + "%" }} />
                <i style={{ left: 100 * selectedCost / sharedScale + "%" }} />
              </div>
              <small data-over={value < selectedCost}>{value === selectedCost ? "On budget" :
                sharedGap(value) + (value < selectedCost ? " over" : " left")}</small>
            </>}
          </li>;
        })}</ul>
        <Link href="/groups">Vote with your group →</Link>
      </section>
    </div>
  </div>;
}
