"use client";

import { IntentLink } from "../intentions/entry";
import { useExperience } from "../account/role";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { CommutePlanner } from "./commute-planner";
import { ContributionPlanner } from "../contribution-planner";

import Image from "next/image";
import Link from "next/link";
import { ListingEntry } from "./listing-entry";
import { CompareHero } from "./compare-hero";
import { useCallback, useEffect, useRef, useState } from "react";

import { ProfileComparisonInsight, weeklyTotal, type Focus } from "./comparison-insight";
import { ContactShortcuts } from "../viewings/preview";
import { CardPulse } from "../houses/property-pulse";
import { catalog, listingPhoto } from "../houses/catalog";
import { examples, money, people, total, useFlatDemo, type House } from "../flat-demo";
import { useHousingProfiles } from "../housing-profiles";
import { calculateTrueCost, type CommuteEstimate } from "@evolvaer/contracts";
import {
  analyzeTradeoffs,
  comparisonAttributeRegistry,
  evaluateCandidate,
  listingCandidate,
  locationObservations,
  trueCostObservations,
} from "../../lib/comparison-decision";
import type { ComparisonAttribute } from "../../lib/comparison-decision";
import { assessFinancialPreferences, destinationScheduleSummary } from "../../lib/housing-intelligence";
import { recordHousingFeedback } from "../../lib/housing-feedback";
import { useAccount } from "../account-session";

const rows: [string, (house: House) => string][] = [
  ["Rent per week", h => money(h.rent)],
  ["Bills per week", h => h.bills ? money(h.bills) : "Included"],
  ["Deposit", h => h.deposit === null ? "Unknown" : money(h.deposit)],
  ["Contract length", h => h.weeks + " weeks"],
  ["Journey time", h => h.commute || "Unknown"],
  ["Weekly total", h => money(weeklyTotal(h))],
  ["Contract total", h => money(total(h))],
];

export function CompareBoard() {
  const { houses, setHouses, choice, setChoice, votes, counts, reset } = useFlatDemo();
  const [commuteResults, setCommuteResults] = useState<(CommuteEstimate | null)[]>([]);
  const reportCommuteEstimate = useCallback((index: number, result: CommuteEstimate | null) => {
    setCommuteResults(previous => {
      if (previous[index] === result) return previous;
      const next = [...previous];
      next[index] = result;
      return next;
    });
  }, []);
  useEffect(() => setCommuteResults([]), [houses]);
  const [adding, setAdding] = useState(false);
  const renter = useExperience() === "renter";
  const vote = useRef<HTMLDialogElement>(null);
  const voted = votes.filter(v => v !== null).length;
  const highest = Math.max(...counts);
  const winners = houses.filter((_, i) => counts[i] === highest);
  const favourite = winners.length === 1 ? winners[0] : null;
  const cheapest = houses.reduce((best, h) => total(h) < total(best) ? h : best);
  const extras = houses.length > examples.length;

  return <>
    <CompareHero>
      <h1>Compare homes</h1>
      <div className="compare-actions">
        <Link className="cw-pill blue" href="/create">Compare my homes<span aria-hidden="true"> →</span></Link>
        <Link href="/my-comparisons">Saved comparisons</Link>
        <IntentLink/>
      </div>
    </CompareHero>
    <HouseBreakdown enabled={false} houses={houses} favourite={renter ? favourite : null}
      onCommuteEstimate={reportCommuteEstimate}>
      <button onClick={() => setAdding(true)}>+ Add a listing</button>
      {(extras || choice !== null) && <button onClick={reset}>Reset selection</button>}
      {renter && <a className="group-progress" href="#votes">Votes ({voted}/{votes.length}) ↓</a>}
    </HouseBreakdown>
    <HousingProfileMatches houses={houses} commuteResults={commuteResults} />
    {renter && <>
    <section className="cream" id="votes">
      <div className="cw-wrap vote-board">
        <div>
          <p className="cw-kicker">Example · Housemate votes</p>
          <h2 aria-live="polite">{favourite ? `${favourite.name} is winning.` : "It’s a tie."}</h2>
          <p>{cheapest.name} has the lowest contract cost at {money(total(cheapest))}.</p>
          <p className="vote-progress">{voted} of {votes.length} voted{choice === null ? " · Sam’s turn" : ""}</p>
          <button className="cw-pill blue" onClick={() => vote.current?.showModal()}>{choice === null ? "Cast my vote" : "Change my vote"}</button>
        </div>
        <ul>{houses.map((house, index) => {
          const photo = homePhoto(house);
          const voters = people.filter((_, i) => votes[i] === index);
          return <li key={index} data-leader={house === favourite}>
            {photo && <Image src={photo} width={56} height={56} alt="" />}
            <div>
              <div className="vote-result">
                <strong>{house.name}</strong>
                <span>{counts[index]} {counts[index] === 1 ? "vote" : "votes"}</span>
              </div>
              <div className="vote-track" aria-hidden="true">
                <div style={{ width: `${counts[index] / votes.length * 100}%` }} />
              </div>
              <span>{voters.join(", ") || "No votes yet"}</span>
            </div>
          </li>;
        })}</ul>
      </div>
    </section>
    <dialog ref={vote} aria-labelledby="vote-heading">
      <h2 id="vote-heading">Vote as Sam</h2>
      <p>This vote stays in this tab until you reload.</p>
      {houses.map((h,i) => <button className="vote-pick" key={i} aria-pressed={choice === i}
        onClick={() => { setChoice(i); vote.current?.close(); }}><strong>{h.name}</strong>
        <span>{money(total(h))} over the contract</span>
      </button>)}
      <button onClick={() => vote.current?.close()}>Cancel</button>
    </dialog></>}
    {adding && <ListingEntry onAdd={house => setHouses([...houses, house])} onClose={() => setAdding(false)} />}
  </>;
}

function HousingProfileMatches({
  houses,
  commuteResults,
}: {
  houses: House[];
  commuteResults: (CommuteEstimate | null)[];
}) {
  const { activeProfile } = useHousingProfiles();
  const { profile: account } = useAccount();
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackPending, setFeedbackPending] = useState(false);
  if (!activeProfile) return null;
  const selectedProfile = activeProfile;
  async function submitUsefulness(useful: boolean) {
    if (feedbackPending) return;
    setFeedbackPending(true);
    setFeedbackMessage("");
    try {
      const saved = await recordHousingFeedback(account?.userId ?? null, selectedProfile, {
        eventType: "recommendation_usefulness",
        listingId: null,
        reason: null,
        observedWeeklyRentMinor: null,
        observedArea: null,
        useful,
        suggestionKey: null,
      });
      setFeedbackMessage(saved ? "Thanks. Your private feedback was recorded." :
        "Feedback storage is off or this guest profile cannot save activity.");
    } catch {
      setFeedbackMessage("Could not save your feedback. Please try again.");
    } finally {
      setFeedbackPending(false);
    }
  }
  const schedules = destinationScheduleSummary(activeProfile.destinationPreferences);
  const financial = activeProfile.financialPreferences;
  const evaluated = houses.map((house, index) => {
    const cost = calculateTrueCost({
      currency: "GBP",
      rent: {
        period: "week",
        amount: { status: "known", value: { currency: "GBP", minorUnits: Math.round((house.rent + house.bills) * 100) } },
        source: "estimated",
        basis: "person",
        bills: { status: "included" },
      },
      counts: { people: 1 },
      expenses: [],
      inventoryComplete: false,
      evidence: [],
    });
    const candidate = listingCandidate({
      id: `${house.name}-${index}`,
      label: house.name,
      area: house.area,
      weeklyRent: house.rent,
      billsPerWeek: house.bills,
      contractWeeks: house.weeks,
      deposit: house.deposit,
      commute: house.commute,
      observations: [
        ...trueCostObservations(cost),
        ...(commuteResults[index] ? locationObservations(commuteResults[index]) : []),
      ],
    });
    return {
      house,
      cost,
      decision: evaluateCandidate(candidate, activeProfile.hardConstraints, activeProfile.weightedPreferences),
    };
  });
  const tradeoffs = analyzeTradeoffs(
    evaluated.map(item => item.decision),
    activeProfile.weightedPreferences,
  );
  const tradeoffLabels = (keys: ComparisonAttribute[]) => keys
    .map(key => comparisonAttributeRegistry[key].label)
    .join(", ");
  return <section className="cw-wrap housing-match-summary" aria-labelledby="housing-match-title">
    <div>
      <p className="cw-kicker">Your housing profile</p>
      <h2 id="housing-match-title">{activeProfile.name}</h2>
      <p>{activeProfile.householdType.replaceAll("_", " ")} · <Link href="/profile">Change profile or preferences</Link></p>
      {activeProfile.weeklyBudget !== null && <p>Weekly budget: £{activeProfile.weeklyBudget} per person</p>}
      {!activeProfile.recommendationsEnabled && <p>Recommendation matching is paused for this profile.</p>}
      {schedules.length > 0 && <div>
        <h3>Saved destination schedules</h3>
        <ul>{schedules.map(schedule => <li key={schedule.id}>
          {schedule.kind} · {schedule.location} · {schedule.frequencyPerWeek} days/week · {schedule.weeksPerYear} weeks/year ·
          {schedule.arrivalBy}–{schedule.departureAfter}{schedule.overnight ? " · overnight" : ""}
        </li>)}</ul>
        <p>Use your schedule with private, per-home route inputs in the commute planner above.</p>
      </div>}
      {activeProfile.recommendationsEnabled && Object.values(financial).some(value => value !== null) && <div>
        <h3>Private financial limits</h3>
        {evaluated.map(({ house, cost }, index) => {
          const monthlyMinor = cost.knownSubtotal?.monthly.minorUnits ?? null;
          const assessment = assessFinancialPreferences(financial, {
            monthlyMinor,
            monthlyComplete: cost.unknownExpenseCategories.length === 0,
            upfrontMinor: null,
          });
          return <p key={`${house.name}-${index}`}>
            {house.name}: known rent-and-bills subtotal {monthlyMinor === null
              ? "unknown"
              : money(monthlyMinor / 100) + "/month"}.
            {assessment.monthlyLimit !== "not_set" && ` Monthly cap: ${assessment.monthlyLimit}.`}
            {assessment.contribution !== "not_set" && ` Contribution fit: ${assessment.contribution}.`}
            {assessment.upfrontLimit !== "not_set" && " Upfront affordability: unknown because deposit and payment schedule are unavailable."}
          </p>;
        })}
        <p>These are True Cost known subtotals, not all-in totals. Missing utilities, travel and upfront costs remain unknown.</p>
      </div>}
      {activeProfile.recommendationsEnabled && <div className="comparison-tradeoffs">
        <h3>Trade-off analysis</h3>
        {tradeoffs.decision === "clear_leader"
          ? <p>{evaluated.find(item => item.decision.candidateId === tradeoffs.leaderId)?.house.name} leads on the factors we could compare.</p>
          : <p>{tradeoffs.decision === "insufficient_evidence"
            ? "We need more information to pick a clear leader."
            : "No single home comes out ahead on every factor."}</p>}
      </div>}
    </div>
    {!activeProfile.recommendationsEnabled ? null : <ul className="profile-homes">{evaluated.map(({ house, decision }) => {
      const checks = decision.constraints;
      const counts = {
        satisfied: checks.filter(item => item.status === "satisfied").length,
        violated: checks.filter(item => item.status === "violated").length,
        unknown: checks.filter(item => item.status === "unknown").length,
        notApplicable: checks.filter(item => item.status === "not_applicable").length,
      };
      const underBudget = activeProfile.weeklyBudget === null || house.rent + house.bills <= activeProfile.weeklyBudget;
      return <li key={decision.candidateId}>
        <h4>{house.name}</h4>
        <span className="profile-budget">{activeProfile.weeklyBudget === null ? "Budget not set" : underBudget ? "Within weekly budget" : "Over weekly budget"}</span>
        {tradeoffs.strengths[decision.candidateId]?.length > 0 && <span>
          <strong>Strengths</strong> · {tradeoffLabels(tradeoffs.strengths[decision.candidateId])}
        </span>}
        {tradeoffs.weaknesses[decision.candidateId]?.length > 0 && <span>
          <strong>Trade-offs</strong> · {tradeoffLabels(tradeoffs.weaknesses[decision.candidateId])}
        </span>}
        {checks.length > 0 && <span>
          Requirements: {counts.satisfied} met · {counts.violated} not met · {counts.unknown} unknown
          {counts.notApplicable ? ` · ${counts.notApplicable} not applicable` : ""}
        </span>}
        {decision.suitabilityScore !== null && <span>
          Preference match: {decision.suitabilityScore}% · {decision.criterionContributions.length} known,
          {decision.unknownPreferenceCount} unknown · {decision.notApplicablePreferenceCount} not applicable
        </span>}
        <span>
          Evidence coverage: {decision.evidenceCoverage.covered}/{decision.evidenceCoverage.relevant} relevant attributes
          {decision.evidenceCoverage.stale.length > 0 && ` · ${decision.evidenceCoverage.stale.length} outdated`}
          {decision.evidenceCoverage.conflicting.length > 0 && ` · ${decision.evidenceCoverage.conflicting.length} conflicting`}
        </span>
        {decision.criterionContributions.length > 0 && <details>
          <summary>How your preferences scored</summary>
          <ul>{decision.criterionContributions.map(item => <li key={item.id}>
            {item.label}: {Math.round(item.score * 100)}% fit · weight {item.weight} · {item.source}
            {item.freshness === "stale" ? " · outdated evidence" : ""}
          </li>)}</ul>
        </details>}
        {decision.verificationQuestions.length > 0 && <details>
          <summary>Information to verify ({decision.verificationQuestions.length})</summary>
          <ul>{decision.verificationQuestions.map(item =>
            <li key={item.attribute}>{item.question}{item.status === "conflicting" ? " Conflicting records need resolution." : ""}</li>)}</ul>
        </details>}
      </li>;
    })}</ul>}
    {activeProfile.feedbackProcessingAllowed && account?.userId && <div>
      <p>Was this comparison useful? Your answer stays private and only informs suggestions you can review.</p>
      <button type="button" disabled={feedbackPending} onClick={() => void submitUsefulness(true)}>Yes</button>
      <button type="button" disabled={feedbackPending} onClick={() => void submitUsefulness(false)}>No</button>
      {feedbackMessage && <p role="status">{feedbackMessage}</p>}
    </div>}
  </section>;
}

const views = ["Bar chart", "Pie chart", "Table"] as const;

function CostCharts({ houses, pie, weekly }: { houses: House[]; pie: boolean; weekly: boolean }) {
  const cost = weekly ? weeklyTotal : total;
  const maximum = Math.max(...houses.map(cost));
  const minimum = Math.min(...houses.map(cost));
  return <div className="cost-charts">
    <div className={pie ? "cost-pies" : "cost-bars"}>
      {houses.map((house, index) => {
        const amount = cost(house);
        const rent = Math.round(house.rent * 100) * (weekly ? 1 : house.weeks) / 100;
        const share = amount ? 100 * rent / amount : 0;
        const rentShare = Math.round(share * 10) / 10;
        return <figure key={index}>
          <figcaption>
            <strong>{house.name}</strong>
            <span>{weekly ? "Per week" : house.weeks + " weeks"}</span>
          </figcaption>
          {pie ? <div className="cost-pie" style={{
            background: amount ? `conic-gradient(var(--rent) ${share}%, var(--bills) 0)` : "var(--rule)"
          }}>
            <b className="display">{money(amount)}</b>
          </div> : <>
            <b className="display">{money(amount)}</b>
            <div className="cost-track" aria-hidden="true">
              <div style={{ width: (maximum ? amount / maximum * 100 : 0) + "%" }}>
                <div style={{ width: share + "%" }} />
              </div>
            </div>
          </>}
          <span className="price-gap" data-low={amount === minimum}>
            {amount === minimum ? "Lowest cost" : money(amount - minimum) + " above lowest"}
          </span>
          <div className="cost-parts">
            <span>Rent {money(rent)}{pie && amount > 0 && ` · ${rentShare}%`}</span>
            <span>{house.bills ? `Bills ${money(amount - rent)}` : "Bills included"}
              {pie && amount > 0 && ` · ${(100 - rentShare).toFixed(1).replace(/\.0$/, "")}%`}</span>
          </div>
        </figure>;
      })}
    </div>
  </div>;
}

type ComparedHome = House & { id?:string; image?: number; imageUrl?: string };

function homePhoto(home: ComparedHome) {
  if (home.imageUrl) return home.imageUrl;
  if (home.image !== undefined) return listingPhoto(home.image);
  // Only bundled example homes include illustrative photos.
  const index = examples.indexOf(home);
  return index < 0 ? null : `/houses/${index}.png`;
}

export function HouseBreakdown({
  houses,
  favourite,
  enabled,
  children,
  onCommuteEstimate,
}: {
  children?: React.ReactNode;
  enabled: boolean;
  houses: ComparedHome[];
  favourite?: House | null;
  onCommuteEstimate?: (index: number, result: CommuteEstimate | null) => void;
}) {
  const { activeProfile } = useHousingProfiles();
  const {profile}=useAccount();
  const [view, setView] = useState<typeof views[number]>("Bar chart");
  const renter = useExperience() === "renter";
  const [weekly, setWeekly] = useState(false);
  const [focus, setFocus] = useState<Focus>("contract");
  const [expanded, setExpanded] = useState(false);
  function select(topic: Focus) {
    setFocus(topic);
    if (topic === "weekly" || topic === "contract") setWeekly(topic === "weekly");
  }
  const cost = weekly ? weeklyTotal : total;
  const lowest = Math.min(...houses.map(cost));
  return (
    <div className="cw-wrap compare-body">
      <div className="board-tools">
        <div>
          <h2>{houses.every(h => h.origin === "demo") ? "Example comparison" : "Your selection"} · {houses.length} homes</h2>
          <p>Rent and bills per person. Deposits are separate.</p>
        </div>
        <div className="cost-switch" role="group" aria-label="Cost period">
          <button aria-pressed={weekly} onClick={() => select("weekly")}>Weekly</button>
          <button aria-pressed={!weekly} onClick={() => select("contract")}>Full contract</button>
        </div>
      </div>
      <section id="compared-homes" className="house-cards" aria-label="Homes under consideration">
        {houses.map((h, i) => {
          const photo = homePhoto(h);
          const sample=h.origin==="demo" && h.id ? catalog.find(item=>item.id===h.id) : undefined;
          return <article key={i}>
            <div className="house-picture">
              {photo ? <Image unoptimized={!!h.imageUrl} referrerPolicy="no-referrer" src={photo} alt=""
                width={720} height={420} sizes="(max-width: 760px) 80px, 42vw" />
                : <span>Added this session</span>}
            </div>
            <div className="house-copy">
              <div className="house-title">
                <h3>{h.name}</h3>
                <p>{h.area}</p>
                {favourite === h && <span>Group favourite</span>}
              </div>
              <div className="house-price">
                <strong>{money(cost(h))}</strong>
                <span>{weekly ? "per week" : h.weeks + " weeks"}</span>
                <span className="price-gap" data-low={cost(h) === lowest}>
                  {cost(h) === lowest ? "Lowest cost" : money(cost(h) - lowest) + " more"}
                </span>
              </div>
            </div>
            {sample&&<CardPulse home={sample} account={profile?.userId??null}/>}
            {renter && sample && <ContactShortcuts key={sample.id} home={sample}/>}
            {expanded && <dl>
              <div><dt>Weekly rent</dt><dd>{money(h.rent)}</dd></div>
              <div><dt>Weekly bills</dt><dd>{h.bills ? money(h.bills) : "Included"}</dd></div>
              <div><dt>Deposit</dt><dd>{h.deposit === null ? "Unknown" : money(h.deposit)}</dd></div>
              {weekly && <div><dt>Contract</dt><dd>{h.weeks} weeks</dd></div>}
              <div><dt>Journey</dt><dd>{h.commute || "Unknown"}</dd></div>
            </dl>}
          </article>;
        })}
      </section>
      <div className="compare-actions demo-actions">
        <button className="toggle-details" aria-expanded={expanded} aria-controls="compared-homes"
          onClick={() => setExpanded(!expanded)}>{expanded ? "Hide details" : "Show details"}
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
        </button>
        {children}
      </div>
      <ProfileComparisonInsight onBoard enabled={enabled} houses={houses} weekly={weekly} focus={focus} onSelect={select} />
      <section className="comparison-tools" aria-labelledby="tools-heading">
        <h2 id="tools-heading">Planning tools</h2>
        <details className="comparison-charts">
          <summary>Cost charts and table</summary>
          <section id="breakdown" className="line-items">
            <div className="breakdown-header">
              <h2>{weekly ? "Weekly rent and bills" : "Full contract rent and bills"}</h2>
              <button type="button" onClick={() => select(weekly ? "contract" : "weekly")}>
                {weekly ? "Show full contract" : "Show weekly costs"} <span aria-hidden="true">⇄</span>
              </button>
            </div>
            <p className="cost-note">Per person, excluding deposits.
              {!weekly && new Set(houses.map(h => h.weeks)).size > 1 && " Contract lengths vary."}
            </p>
            <div className="cost-switch" role="group" aria-label="Cost breakdown view">
              {views.map(label => <button key={label} aria-pressed={view === label}
                onClick={() => setView(label)}>{label}</button>)}
            </div>
            {view !== "Table" ? <CostCharts houses={houses} pie={view === "Pie chart"} weekly={weekly} /> :
            <>
            <p className="table-hint">Scroll sideways to compare homes.</p>
            <div className="cost-scroll" role="region" aria-label="Compare costs across houses" tabIndex={0}>
              <table>
                <thead><tr><th scope="col">Cost details</th>{houses.map((h,i) => <th key={i} scope="col">{h.name}</th>)}</tr></thead>
                <tbody>{rows.map(([label, value]) => <tr key={label} data-selected={label === (weekly ? "Weekly total" : "Contract total")}>
                  <th scope="row">{label}</th>
                  {houses.map((h,i) => <td key={i}>{value(h)}</td>)}
                </tr>)}</tbody>
              </table>
            </div></>}
          </section>
        </details>
        <CommutePlanner homes={houses.map(h=>({name:h.name}))}
          onEstimate={onCommuteEstimate}
          destinations={activeProfile?.destinationPreferences ?? []} />
        {renter && <ContributionPlanner guided homes={houses.map(h => ({ name: h.name, rent: h.rent, bills: h.bills, perPerson: true }))} />}
      </section>
      <ExplanationPanel area="compare" weeklyCosts={houses.map(weeklyTotal)} basis={houses.map(h => h.name + " · " + money(cost(h)) + (weekly ? " per week" : " over the contract")).join(" / ")} />
    </div>
  );
}
