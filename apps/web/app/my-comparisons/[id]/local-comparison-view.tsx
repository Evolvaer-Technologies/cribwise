"use client";

import { ExplanationPanel } from "../../intelligence/explanation-panel";

import { CommutePlanner } from "../../compare/commute-planner";
import { ContributionPlanner } from "../../contribution-planner";

import { useLibrary } from "../../library";

import { useCallback, useEffect, useState } from "react";
import { useHousingProfiles } from "../../housing-profiles";
import type { CommuteEstimate } from "@evolvaer/contracts";
import { ComparisonTable, contractRent } from "../comparison-table";
import Link from "next/link";
import { optionSide, type LocalComparison, type LocalOption } from "../../../lib/local-comparisons";
import { PhotoGallery } from "../../c/[publicId]/photo-gallery";
import { sampleComparisons } from "../../../lib/demo-comparison";
import { assessFinancialPreferences } from "../../../lib/housing-intelligence";
import {
  analyzeTradeoffs,
  comparisonObservation,
  evaluateCandidate,
  listingCandidate,
  locationObservations,
  type ComparisonEvidence,
} from "../../../lib/comparison-decision";

const pounds = (amount: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);

function OptionDetails({ option, side, destination, onReviewChange }: {
  option: LocalOption; side: string; destination: string; onReviewChange: (reviewed: boolean) => void;
}) {
  const rent = option.weeklyRent === null ? "Not provided" : `${new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(option.weeklyRent)} per week`;
  const totalRent = contractRent(option);
  const bills = option.bills === "unknown" ? "Not provided" : option.bills === "partial" ? "Partially included" : option.bills === "included" ? "Included" : "Excluded";
  const internet = option.internet === "unknown" ? "Not provided" : option.internet === "included" ? "Included" : option.internet === "available" ? "Available at extra cost" : "Unavailable";
  const commuteMode = { walk: "walking", cycle: "cycling", transit: "public transport", drive: "driving", unknown: "mode not provided" }[option.commuteMode];
  return (
    <article className="option" data-side={side}>
      <p className="option-badge">Option {side}</p>
      <p className={`review-status ${option.reviewedByUser ? "is-reviewed" : ""}`}>
        {option.reviewedByUser ? "Details reviewed by you" : "Details still need your review"}
      </p>
      {!!option.images?.length && <PhotoGallery photos={option.images.map((url, index) => ({
        url, alt: `${option.name} listing photo ${index + 1}`, caption: option.name,
      }))} />}
      <h2>{option.name}</h2>
      <p>{option.area || "Area not provided"}</p>
      <dl>
        <div><dt>Rent</dt><dd>{rent}</dd></div>
        <div><dt>Bills</dt><dd>{bills}</dd></div>
        <div><dt>Deposit</dt><dd>{option.deposit === null ? "Not provided" : pounds(option.deposit)}</dd></div>
        <div><dt>Internet</dt><dd>{internet}</dd></div>
        <div><dt>Room</dt><dd>{option.roomType || "Not provided"}</dd></div>
        <div><dt>Contract</dt><dd>{option.contractWeeks === null ? "Not provided" : `${option.contractWeeks} weeks`}</dd></div>
        <div><dt>Rent for contract</dt><dd>{totalRent === null ? "Needs rent and contract length" : pounds(totalRent)}</dd></div>
        {destination && <div><dt>To {destination}</dt><dd>{option.commuteMinutes === null ? "Not provided" : `${option.commuteMinutes} minutes · ${commuteMode}`}</dd></div>}
      </dl>
      {(option.pros || option.concerns) && <div className="option-notes">
        {option.pros && <div><h3>What you like</h3><p>{option.pros}</p></div>}
        {option.concerns && <div><h3>Concerns to check</h3><p>{option.concerns}</p></div>}
      </div>}
      {option.sourceUrl && /^https?:\/\//i.test(option.sourceUrl) && (
        <a className="source-link" href={option.sourceUrl} target="_blank" rel="noopener noreferrer">View original listing</a>
      )}
      <button type="button" className="review-action" onClick={() => onReviewChange(!option.reviewedByUser)}>
        {option.reviewedByUser ? "Mark as needing review" : "Mark details reviewed"}
      </button>
    </article>
  );
}

function pairFacts(options: LocalOption[], destination: string) {
  const [a, b] = options;
  const facts: string[] = [];

  if (a.weeklyRent !== null && b.weeklyRent !== null) {
    const gap = Math.abs(a.weeklyRent - b.weeklyRent);
    facts.push(gap === 0
      ? "Both places have the same weekly rent in the details provided."
      : `Option ${a.weeklyRent < b.weeklyRent ? "A" : "B"} has a weekly rent ${pounds(gap)} lower than the other option.`);
  } else {
    facts.push("A weekly rent comparison needs prices for both places.");
  }

  if (a.bills !== "unknown" && b.bills !== "unknown") {
    facts.push(a.bills === b.bills
      ? `Both places list bills as ${a.bills === "partial" ? "partially included" : a.bills}.`
      : "The two places have different bills arrangements. Check the total cost of each.");
  }

  if (a.deposit !== null && b.deposit !== null) {
    const gap = Math.abs(a.deposit - b.deposit);
    facts.push(gap === 0
      ? `Both places list a ${pounds(a.deposit)} deposit.`
      : `Option ${a.deposit < b.deposit ? "A" : "B"} lists a deposit ${pounds(gap)} lower.`);
  }

  if (a.internet !== "unknown" && b.internet !== "unknown" && a.internet !== b.internet) {
    facts.push("The internet arrangements differ. Check availability and any extra cost.");
  }

  if (destination && a.commuteMinutes !== null && b.commuteMinutes !== null) {
    const gap = Math.abs(a.commuteMinutes - b.commuteMinutes);
    if (a.commuteMode === b.commuteMode && a.commuteMode !== "unknown") {
      facts.push(gap === 0
        ? `Both listed journeys to ${destination} take ${a.commuteMinutes} minutes by the same mode.`
        : `Option ${a.commuteMinutes < b.commuteMinutes ? "A" : "B"} has a journey to ${destination} ${gap} minutes shorter by the same mode.`);
    } else {
      facts.push(`The journey times to ${destination} use different or unknown travel modes. Check the route before comparing them.`);
    }
  }

  if (a.contractWeeks !== null && b.contractWeeks !== null) {
    facts.push(a.contractWeeks === b.contractWeeks
      ? `Both contracts are ${a.contractWeeks} weeks long.`
      : `Option A has a ${a.contractWeeks}-week contract. Option B has a ${b.contractWeeks}-week contract.`);
  }

  const totalA = contractRent(a);
  const totalB = contractRent(b);
  if (totalA !== null && totalB !== null) {
    if (a.contractWeeks === b.contractWeeks) {
      const difference = Math.abs(totalA - totalB);
      facts.push(difference === 0
        ? `Both places have ${pounds(totalA)} in rent over the contract.`
        : `Over the same ${a.contractWeeks}-week term, Option ${totalA < totalB ? "A" : "B"} has ${pounds(difference)} less rent.`);
    } else {
      facts.push("The contracts cover different numbers of weeks, so compare each total alongside its length.");
    }
  }

  return facts;
}

function shortlistFacts(options: LocalOption[]) {
  const facts = [`${options.length} homes · ${options.filter(o => o.bills === "included").length} with bills included.`];
  for (const [label, amounts] of [
    ["weekly rent", options.map(o => o.weeklyRent)],
    ["contract rent", options.map(contractRent)],
    ["deposit", options.map(o => o.deposit)],
  ] as const) {
    if (!amounts.every((amount): amount is number => amount !== null)) continue;
    const low = Math.min(...amounts);
    const winners = options.filter((_, i) => amounts[i] === low);
    facts.push(winners.length === options.length
      ? `All homes have the same ${label} of ${pounds(low)}.`
      : `Lowest ${label} · ${winners.map(o => o.name).join(", ")} at ${pounds(low)}.`);
  }
  if (new Set(options.map(o => o.contractWeeks).filter(Boolean)).size > 1) {
    facts.push("Contract lengths vary. Check how many weeks each total covers.");
  }
  return facts;
}

function SavedComparisonDecision({
  comparison,
  commuteResults,
}: {
  comparison: LocalComparison;
  commuteResults: (CommuteEstimate | null)[];
}) {
  const { activeProfile, loading, error } = useHousingProfiles();
  if (loading) return <p role="status">Loading your housing preferences…</p>;
  if (error) return <p role="alert">Could not load housing preferences: {error}</p>;
  if (activeProfile && !activeProfile.recommendationsEnabled)
    return <p role="status">Recommendation matching is paused for your selected profile.</p>;
  const constraints = activeProfile?.hardConstraints ?? [];
  const preferences = activeProfile?.weightedPreferences ?? [];
  const financial = activeProfile?.financialPreferences;
  const financialAssessment = financial ? assessFinancialPreferences(financial, {
    monthlyMinor: null,
    monthlyComplete: false,
    upfrontMinor: null,
  }) : null;
  const candidates = comparison.options.map((option, index) => {
    const evidence: ComparisonEvidence[] = [{
      source: "listing",
      verification: "unverified",
      freshness: "unknown",
      observedAt: null,
      reference: `${comparison.id}:${optionSide(index)}`,
    }];
    const billsKnown = option.bills === "included" || option.bills === "excluded";
    const candidate = listingCandidate({
      id: `${comparison.id}:${optionSide(index)}`,
      label: option.name,
      area: option.area,
      weeklyRent: option.weeklyRent,
      deposit: option.deposit,
      contractWeeks: option.contractWeeks,
      commute: option.commuteMinutes === null ? null : `${option.commuteMinutes} min`,
      observations: [
        comparisonObservation(
          "bills_included",
          billsKnown ? option.bills === "included" : null,
          billsKnown ? "known" : "unknown",
          "",
          evidence,
        ),
        comparisonObservation("monthly_cost", null, "unknown", "GBP_minor/month", [{
          source: "true_cost", verification: "unverified", freshness: "unknown",
          observedAt: null, reference: "incomplete-cost-inventory",
        }]),
        comparisonObservation("upfront_cost", null, "unknown", "GBP_minor/oneoff", [{
          source: "true_cost", verification: "unverified", freshness: "unknown",
          observedAt: null, reference: "missing-payment-schedule",
        }]),
        ...(commuteResults[index] ? locationObservations(commuteResults[index]) : []),
      ],
    });
    return evaluateCandidate(candidate, constraints, preferences);
  });
  const tradeoffs = analyzeTradeoffs(candidates, preferences);
  const optionName = (candidateId: string) =>
    comparison.options.find((_, index) => `${comparison.id}:${optionSide(index)}` === candidateId)?.name;
  return <section className="cost-planner housing-decision-summary" aria-labelledby="decision-analysis-title">
    <p className="eyebrow">Deterministic comparison</p>
    <h2 id="decision-analysis-title">Suitability and evidence</h2>
    <p>Scores use known, applicable preferences only. Evidence coverage is separate; missing or stale facts do not count as confirmed matches.</p>
    {financialAssessment && <p>Private financial limits: monthly {financialAssessment.monthlyLimit.replace("_", " ")} ·
      {" "}upfront {financialAssessment.upfrontLimit.replace("_", " ")}.
      {" "}The saved details lack a complete cost inventory, so configured limits remain unknown.</p>}
    <div className="cost-planner-grid">
      {candidates.map((decision, index) => <article className="cost-planner-option" key={decision.candidateId}>
        <strong>{optionSide(index)} · {comparison.options[index].name}</strong>
        {decision.suitabilityScore === null
          ? <p>No scored preferences yet.</p>
          : <p>Suitability {decision.suitabilityScore}% · {decision.criterionContributions.length} known,
            {" "}{decision.unknownPreferenceCount} unknown, {decision.notApplicablePreferenceCount} not applicable.</p>}
        {decision.constraints.length > 0 && <p>Requirements: {decision.constraints.filter(item => item.status === "satisfied").length} satisfied ·
          {" "}{decision.constraints.filter(item => item.status === "violated").length} violated ·
          {" "}{decision.constraints.filter(item => item.status === "unknown").length} unknown ·
          {" "}{decision.constraints.filter(item => item.status === "not_applicable").length} not applicable.</p>}
        <p>Evidence coverage: {decision.evidenceCoverage.covered}/{decision.evidenceCoverage.relevant} relevant attributes ·
          {" "}{decision.evidenceCoverage.stale.length} outdated · {decision.evidenceCoverage.conflicting.length} conflicting.</p>
        {decision.criterionContributions.length > 0 && <ul>
          {decision.criterionContributions.map(item => <li key={item.id}>
            {item.label}: {Math.round(item.score * 100)}% fit · weight {item.weight} · {item.source}
          </li>)}
        </ul>}
        {decision.verificationQuestions.length > 0 && <details>
          <summary>Information to verify ({decision.verificationQuestions.length})</summary>
          <ul>{decision.verificationQuestions.map(item =>
            <li key={item.attribute}>{item.question}{item.status === "conflicting" ? " Conflicting records need resolution." : ""}</li>)}</ul>
        </details>}
      </article>)}
    </div>
    <h3>Trade-offs</h3>
    <p>{tradeoffs.decision === "clear_leader"
      ? `${optionName(tradeoffs.leaderId ?? "") ?? "An option"} is the only option that dominates the alternatives on the available objectives.`
      : tradeoffs.decision === "tradeoff"
        ? "No option is best across every compared objective."
        : "There is not enough comparable evidence to identify a single leading option."}
      {" "}Non-dominated options: {tradeoffs.nonDominatedIds.map(optionName).filter(Boolean).join(", ") || "none"}.</p>
    <small>Engine {candidates[0]?.engineVersion ?? "comparison-decision-v1"} ·
      {" "}normalisation {candidates[0]?.normalisationVersion ?? "housing-normalisation-v1"}.</small>
  </section>;
}

function FactSummary({ options, destination }: { options: LocalOption[]; destination: string }) {
  const facts = options.length === 2 ? pairFacts(options, destination) : shortlistFacts(options);
  const missing = options.flatMap((option, index) => {
    const fields = [
      option.weeklyRent === null && "rent",
      option.bills === "unknown" && "bills",
      option.deposit === null && "deposit",
      option.internet === "unknown" && "internet",
      !option.roomType && "room type",
      option.contractWeeks === null && "contract length",
      destination && option.commuteMinutes === null && "journey time",
      destination && option.commuteMinutes !== null && option.commuteMode === "unknown" && "journey mode",
      !option.reviewedByUser && "your review of the details",
    ].filter((field): field is string => Boolean(field));
    return fields.length ? [`Option ${optionSide(index)} needs ${fields.join(", ")}`] : [];
  });

  return (
    <section className="summary-panel" aria-labelledby="draft-summary-title">
      <p className="eyebrow">At a glance</p>
      <h2 id="draft-summary-title">Comparison summary</h2>
      <ul className="fact-list">{facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
      <p className="cost-note">Contract rent is weekly rent multiplied by contract weeks. It excludes any bills, deposits and other charges.</p>
      {missing.length > 0 && <div className="missing-facts"><strong>Still to check</strong><ul>{missing.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      <small>Based on the details you entered. Verify them against the original listings.</small>
    </section>
  );
}

function CostPlanner({ options }: { options: LocalOption[] }) {
  const [weeklyBills, setWeeklyBills] = useState(() => options.map(() => ""));
  const estimates = options.map((option, index) => {
    if (option.weeklyRent === null || option.contractWeeks === null) return null;
    const entered = weeklyBills[index].trim();
    if (option.bills !== "included" && entered === "") return null;
    const bills = entered === "" ? 0 : Number(entered);
    if (!Number.isFinite(bills) || bills < 0) return null;
    return (option.weeklyRent + bills) * option.contractWeeks;
  });
  const allKnown = estimates.every((value): value is number => value !== null);
  const sameTerm = options[0].contractWeeks !== null && options.every(o => o.contractWeeks === options[0].contractWeeks);

  return <section className="cost-planner" aria-labelledby="cost-planner-title">
    <p className="eyebrow">Plan your budget</p>
    <h2 id="cost-planner-title">Rent and bills estimate</h2>
    <p>Enter a weekly bills estimate for each place where bills are not included. These figures stay on this page and are not saved.</p>
    <div className="cost-planner-grid">
      {options.map((option, index) => <div className="cost-planner-option" key={index}>
        <strong>Option {optionSide(index)} · {option.name}</strong>
        {option.bills === "included" ? <p>Bills listed as included. Add an amount only if you expect extra weekly costs.</p> :
          <p>{option.bills === "unknown" ? "Bills arrangement is unknown." : "Allow for bills that are not fully included."}</p>}
        <label>Extra bills per week (£)
          <input type="number" min="0" step="0.01" value={weeklyBills[index]} placeholder={option.bills === "included" ? "0" : "Enter an estimate"} onChange={(event) => setWeeklyBills((current) => {
            const next = [...current];
            next[index] = event.target.value;
            return next;
          })} />
        </label>
        <p className="cost-planner-total">{estimates[index] === null ? "Add rent, contract length and bills estimate" : `${pounds(estimates[index])} over ${option.contractWeeks} weeks`}</p>
        <small>Deposit: {option.deposit === null ? "not provided" : pounds(option.deposit)} · shown separately</small>
      </div>)}
    </div>
    {allKnown && sameTerm && <p className="cost-planner-gap">Estimated gap over the same contract term: {pounds(Math.max(...estimates) - Math.min(...estimates))}.</p>}
    {allKnown && !sameTerm && <p>These contracts cover different lengths. Compare their totals alongside the number of weeks.</p>}
    <small>Estimates exclude deposits, one-off fees and costs you have not entered. Confirm actual bills with each provider.</small>
  </section>;
}

export function LocalComparisonView({ id }: { id: string }) {
  const library = useLibrary();
  const { activeProfile } = useHousingProfiles();
  const { ready, comparisons, signedIn } = library;
  const comparison = comparisons.find(item => item.id === id);
  const others = comparisons.filter(item => item.id !== id).slice(0, 3);
  const [selected, setSelected] = useState("");
  const [note, setNote] = useState("");
  const [decisionMessage, setDecisionMessage] = useState("");

  const [reviewMessage, setReviewMessage] = useState("");
  const [commuteResults, setCommuteResults] = useState<(CommuteEstimate | null)[]>([]);
  const reportCommuteEstimate = useCallback((index: number, result: CommuteEstimate | null) => {
    setCommuteResults(previous => {
      if (previous[index] === result) return previous;
      const next = [...previous];
      next[index] = result;
      return next;
    });
  }, []);

  useEffect(() => {
    setSelected(comparison?.decision?.side ?? "");
    setNote(comparison?.decision?.note ?? "");
  }, [id, comparison?.decision]);
  useEffect(() => setCommuteResults([]), [comparison?.id, comparison?.options]);

  async function printComparison() {
    try {
      const records = await library.forExport();
      if (records.some(record => record.id === id)) window.print();
    } catch {
      setDecisionMessage("Sign in again to print this comparison.");
    }
  }

  async function saveDecision() {
    if (!comparison || !selected) return;
    try {
      const updated: LocalComparison = {
        ...comparison,
        decision: { side: selected, note: note.trim(), savedAt: new Date().toISOString() },
      };
      await library.save(updated);
      setDecisionMessage("Your choice was updated.");
    } catch {
      setDecisionMessage("Could not save your decision.");
    }
  }

  async function clearDecision() {
    if (!comparison) return;
    try {
      const updated = { ...comparison, decision: undefined };
      await library.save(updated);
      setSelected("");
      setNote("");
      setDecisionMessage("Your saved decision was cleared.");
    } catch {
      setDecisionMessage("Could not clear your decision.");
    }
  }

  async function changeReview(index: number, reviewedByUser: boolean) {
    if (!comparison) return;
    const options = comparison.options.map(option => ({ ...option }));
    options[index].reviewedByUser = reviewedByUser;
    const updated = { ...comparison, options };
    try {
      await library.save(updated);
      setReviewMessage(`Option ${optionSide(index)} ${reviewedByUser ? "marked reviewed by you" : "marked as needing review"}.`);
    } catch {
      setReviewMessage("Could not save the review status.");
    }
  }

  if (!ready) return <section className="content"><p>Loading comparison…</p></section>;
  if (!comparison) return (
    <section className="content">
      <h1>Comparison unavailable</h1>
      <p>Check your account or start again. Guest comparisons expire when you close or refresh the tab.</p>
      <Link href="/my-comparisons">My comparisons</Link>
    </section>
  );

  const areaKeys = new Set(comparison.options.map((option) => option.area.split(",")[0].trim().toLowerCase()).filter(Boolean));
  const areaExamples = sampleComparisons.filter((item) =>
    item.options.some((option) => areaKeys.has(option.area?.split(",")[0].trim().toLowerCase() ?? ""))).slice(0, 3);

  return (
    <div className="comparison-layout">
    <section className="content">
      <Link className="back-dashboard" href="/my-comparisons">← My comparisons</Link>
      <h1>{comparison.title}</h1>
      <p>{signedIn ? "Saved privately to your account." : "Guest comparison. Closing or refreshing this tab clears it. Sign in before starting to save or export."}</p>
      <div className="comparison-jumps">
        <Link href={`/my-comparisons/${comparison.id}/edit`}>Edit details</Link>
        <a href="#cost-planner-title">Plan costs</a>
        <a href="#decision-title">Your choice</a>
      </div>
      <ExplanationPanel area="compare" comparisonId={signedIn ? comparison.id : undefined} basis="Your saved rent, contract length and bills entries. Extra costs are separate." />
      <div className="quick-comparison">
        <ComparisonTable comparison={comparison} />
        <p>Total rent covers the full contract. Extra bills and deposits are separate.</p>
      </div>
      <div className="comparison">
        {comparison.options.map((option, index) =>
          <OptionDetails key={index} option={option} side={optionSide(index)} destination={comparison.destination}
            onReviewChange={reviewed => changeReview(index, reviewed)} />)}
      </div>
      {reviewMessage && <p role="status">{reviewMessage}</p>}
      <FactSummary options={comparison.options} destination={comparison.destination} />
      <SavedComparisonDecision comparison={comparison} commuteResults={commuteResults} />
      <CostPlanner options={comparison.options} />
      <CommutePlanner key={comparison.id} homes={comparison.options.map(o=>({name:o.name,commuteMode:o.commuteMode,commuteMinutes:o.commuteMinutes}))}
        destinations={activeProfile?.destinationPreferences}
        onEstimate={reportCommuteEstimate} />
      <ContributionPlanner key={comparison.id} homes={comparison.options.map(o => ({
        name: o.name, rent: o.weeklyRent, bills: o.bills === "included" ? 0 : undefined
      }))} />
      <section className="decision-panel" aria-labelledby="decision-title">
        <p className="eyebrow">Your choice</p>
        <h2 id="decision-title">Make your decision</h2>
        {comparison.decision && <p className="decision-saved">Currently chosen: Option {comparison.decision.side} · {comparison.options.find((_, i) => optionSide(i) === comparison.decision?.side)?.name}</p>}
        <div className="decision-choices">
          {comparison.options.map((_, i) => optionSide(i)).map((side, index) => <button key={side} type="button" aria-pressed={selected === side} onClick={() => { setSelected(side); setDecisionMessage(""); }}>
            Option {side}<span>{comparison.options[index].name}</span>
          </button>)}
        </div>
        <label className="decision-reason">Why are you choosing this place? <span>(optional)</span>
          <textarea rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What mattered most to you?" />
        </label>
        <div className="decision-actions">
          <button className="button" type="button" disabled={!selected} onClick={saveDecision}>{comparison.decision ? "Update decision" : "Save decision"}</button>
          {comparison.decision && <button type="button" onClick={clearDecision}>Clear decision</button>}
        </div>
        {decisionMessage && <p role="status">{decisionMessage}</p>}
        <small>{signedIn ? "Your choice and note are private to your account." : "Your choice and note last only for this visit."}</small>
      </section>
      {comparison.decision && <div className="print-decision">
        <h2>My decision</h2>
        <p>Option {comparison.decision.side}: {comparison.options.find((_, i) => optionSide(i) === comparison.decision?.side)?.name}</p>
        {comparison.decision.note && <p>Reason: {comparison.decision.note}</p>}
      </div>}
      <div className="actions"><Link className="button" href={`/my-comparisons/${comparison.id}/edit`}>Edit comparison</Link>{signedIn && <button type="button" className="print-button" onClick={printComparison}>Print comparison</button>}<Link href="/my-comparisons">My comparisons</Link><Link href="/create">Create another</Link></div>
    </section>
    <aside className="comparison-sidebar" aria-label="More about this comparison">
      <section className="sidebar-panel">
        <h2>At a glance</h2>
        <ul className="sidebar-facts">
          <li><span>Places</span><strong>2</strong></li>
          {comparison.options.map((option, i) => <li key={i}><span>Area {optionSide(i)}</span><strong>{option.area || "Not provided"}</strong></li>)}
          <li><span>Decision</span><strong>{comparison.decision ? `Option ${comparison.decision.side}` : "Open"}</strong></li>
          <li><span>Reviewed</span><strong>{comparison.options.filter((option) => option.reviewedByUser).length} of {comparison.options.length}</strong></li>
          {comparison.destination && <li><span>Journey to</span><strong>{comparison.destination}</strong></li>}
        </ul>
      </section>
      {others.length > 0 && <section className="sidebar-panel">
        <h2>Your other comparisons</h2>
        <ul className="sidebar-links">
          {others.map((item) => <li key={item.id}>
            <Link href={`/my-comparisons/${item.id}`}>{item.title}</Link>
            <span>{item.options.map(option => option.name).join(" vs ")}</span>
          </li>)}
        </ul>
        <Link href="/my-comparisons">View all</Link>
      </section>}
      {areaExamples.length > 0 && <section className="sidebar-panel">
        <h2>Explore these areas</h2>
        <p>Fictional sample comparisons near the areas you entered.</p>
        <ul className="sidebar-links">
          {areaExamples.map((item) => <li key={item.publicId}>
            <Link href={`/c/${item.publicId}`}>{item.title}</Link>
            <span>Sample comparison</span>
          </li>)}
        </ul>
      </section>}
      <section className="sidebar-panel">
        <h2>Before you choose</h2>
        <ul className="sidebar-checklist">
          <li>Check bills, deposits and any extra charges.</li>
          <li>Confirm contract dates and cancellation terms.</li>
          <li>Review the original listing for each place.</li>
        </ul>
        <Link href="/how-it-works">How Kribwise works</Link>
      </section>
    </aside>
    </div>
  );
}
