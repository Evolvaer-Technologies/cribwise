"use client";

import "./results.css";
import { CostPlanner } from "./cost-planner";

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
  analyzeScenarioTradeoffs,
  compareRankingStability,
  COMPARISON_SCENARIO_VERSION,
  simulateComparisonCandidate,
  type ScenarioAdjustment,
} from "../../../lib/comparison-scenarios";
import {
  analyzeTradeoffs,
  comparisonObservation,
  COMPARISON_ENGINE_VERSION,
  evaluateCandidate,
  listingCandidate,
  locationObservations,
  NORMALISATION_VERSION,
  type ComparisonEvidence,
  type ComparisonCandidate,
} from "../../../lib/comparison-decision";
import type { ComparisonSnapshot } from "../../../lib/local-comparisons";
import { TenancyDocumentAssistant } from "../../intelligence/tenancy-document-assistant";

const pounds = (amount: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);

function HomeCards({ options, destination, changeReview }: {
  options: LocalOption[]; destination: string; changeReview: (index: number, reviewed: boolean) => void;
}) {
  const [open, setOpen] = useState<boolean[]>([]);
  const allOpen = options.every((_, index) => open[index]);
  return <>
    <div className="home-card-heading">
      <h2>Home details</h2>
      <button type="button" aria-controls="result-cards" onClick={() => setOpen(options.map(() => !allOpen))}>
        {allOpen ? "Collapse all" : "Expand all"}
      </button>
    </div>
    <div className="comparison" id="result-cards">
      {options.map((option, index) =>
        <OptionDetails key={index} option={option} side={optionSide(index)} destination={destination}
          expanded={!!open[index]} toggle={() => setOpen(current => options.map((_, i) => i === index ? !current[i] : !!current[i]))}
          onReviewChange={reviewed => changeReview(index, reviewed)} />)}
    </div>
  </>;
}

function OptionDetails({ option, side, destination, onReviewChange, expanded, toggle }: {
  expanded: boolean; toggle: () => void;
  option: LocalOption; side: string; destination: string; onReviewChange: (reviewed: boolean) => void;
}) {
  const rent = option.weeklyRent === null ? "Not provided" : pounds(option.weeklyRent) + " per week";
  const totalRent = contractRent(option);
  const bills = option.bills === "unknown" ? "Not provided" : option.bills === "partial" ? "Partially included" : option.bills === "included" ? "Included" : "Excluded";
  const internet = option.internet === "unknown" ? "Not provided" : option.internet === "included" ? "Included" : option.internet === "available" ? "Available at extra cost" : "Unavailable";
  const commuteMode = { walk: "walking", cycle: "cycling", transit: "public transport", drive: "driving", unknown: "mode not provided" }[option.commuteMode];
  return (
    <article className="option result-home" data-side={side} aria-labelledby={`result-home-${side}`}>
      <div className="result-home-status">
        <span className="option-badge">Option {side}</span>
        <span className={`review-status ${option.reviewedByUser ? "is-reviewed" : ""}`}>
          {option.reviewedByUser ? "✓ Reviewed by you" : "Needs review"}
        </span>
      </div>
      {option.images?.length ? <PhotoGallery photos={option.images.map((url, index) => ({
        url, alt: `${option.name} listing photo ${index + 1}`, caption: option.name,
      }))} /> : <div className="result-no-photo">
        <svg aria-hidden="true" viewBox="-60 -12 220 80" width="220" height="80">
          <path d="M-60 42Q-26 15 22 42T160 27V68H-60Z" fill="currentColor" opacity=".12"/>
          <path d="M-48 59V23h26v36m127 0V13h29v46" fill="currentColor" opacity=".2"/>
          <path d="M-41 31h12m-12 9h12m141-18h15m-15 9h15" stroke="white" strokeWidth="4"/>
          <circle cx="73" cy="21" r="18" fill="var(--yellow)" />
          <path d="M4 59V33l21-16 21 16v26Z" fill="var(--pink)" />
          <path d="M31 59V27L60 5l29 22v32Z" fill="var(--blue)" />
          <path d="M13 39h9v20h-9zm31-7h10v11H44zm20 0h10v11H64z" fill="white" />
        </svg>
        <span>No photo added</span>
      </div>}
      <h2 id={`result-home-${side}`}>{option.name}</h2>
      <p className="result-area">{option.area || "Area not provided"}</p>
      <dl className="result-home-facts">
        {[
          ["Rent", rent, "M17 7a5 5 0 0 0-10 0v9l-3 4h15M4 12h10"],
          ["Deposit", option.deposit === null ? "Not provided" : pounds(option.deposit), "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3"],
          ["Bills", bills, "M14 2 4 14h7l-1 8 10-12h-7z"],
          ["Internet", internet, "M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-4 8 0M12 20v-.5"],
        ].map(([label, value, path]) => <div key={label}
          data-state={value === "Not provided" ? "unknown" : value === "Included" ? "included" : "known"}>
          <dt><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={path} />
          </svg>{label}</dt>
          <dd>{value}</dd>
        </div>)}
      </dl>
      <button className="result-more" type="button" aria-expanded={expanded}
        aria-controls={`result-extra-${side}`} onClick={toggle}>
        {expanded ? "Hide details" : "More details"} <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      <div className="result-extra" id={`result-extra-${side}`}>
      <dl>
        <div><dt>Room</dt><dd>{option.roomType || "Not provided"}</dd></div>
        <div><dt>Contract</dt><dd>{option.contractWeeks === null ? "Not provided" : `${option.contractWeeks} weeks`}</dd></div>
        <div><dt>Rent for contract</dt><dd>{totalRent === null ? "Needs rent and contract length" : pounds(totalRent)}</dd></div>
        {destination && <div><dt>To {destination}</dt><dd>{option.commuteMinutes === null ? "Not provided" : `${option.commuteMinutes} minutes · ${commuteMode}`}</dd></div>}
      </dl>
      {(option.pros || option.concerns) && <div className="option-notes">
        {option.pros && <div><h3>What you like</h3><p>{option.pros}</p></div>}
        {option.concerns && <div><h3>Concerns to check</h3><p>{option.concerns}</p></div>}
      </div>}
      </div>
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
  onSaveSnapshot,
}: {
  comparison: LocalComparison;
  commuteResults: (CommuteEstimate | null)[];
  onSaveSnapshot: (snapshot: ComparisonSnapshot) => Promise<void>;
}) {
  const { activeProfile, loading, error } = useHousingProfiles();
  const [adjustments, setAdjustments] = useState<ScenarioAdjustment[]>(() =>
    comparison.options.map(option => ({
      rentChangeWeekly: 0,
      utilitiesWeekly: option.bills === "included" ? 0 : null,
      commuteChangeMinutes: 0,
      occupancy: 1,
    })));
  const [priorityWeights, setPriorityWeights] = useState<Record<string, number>>({});
  const [includePrivateDetails, setIncludePrivateDetails] = useState(false);
  const [reportMessage, setReportMessage] = useState("");
  const [historyMessage, setHistoryMessage] = useState("");
  const [scenarioError, setScenarioError] = useState("");
  const initialAdjustments = () => comparison.options.map(option => ({
    rentChangeWeekly: 0,
    utilitiesWeekly: option.bills === "included" ? 0 : null,
    commuteChangeMinutes: 0,
    occupancy: 1,
  }));
  const comparisonKey = JSON.stringify([comparison.id, comparison.options]);
  useEffect(() => {
    setAdjustments(initialAdjustments());
    setPriorityWeights({});
    setScenarioError("");
  }, [comparisonKey]);

  const matchingEnabled = !loading && !error && activeProfile?.recommendationsEnabled !== false;
  const constraints = matchingEnabled ? activeProfile?.hardConstraints ?? [] : [];
  const preferences = matchingEnabled ? activeProfile?.weightedPreferences ?? [] : [];
  const scenarioPreferences = preferences.map(item => ({
    ...item,
    weight: priorityWeights[item.id] ?? item.weight,
  }));
  const financial = matchingEnabled ? activeProfile?.financialPreferences : null;
  const financialAssessment = financial ? assessFinancialPreferences(financial, {
    monthlyMinor: null,
    monthlyComplete: false,
    upfrontMinor: null,
  }) : null;
  const candidates: ComparisonCandidate[] = comparison.options.map((option, index) => {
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
    return candidate;
  });
  const decisions = candidates.map(candidate => evaluateCandidate(candidate, constraints, preferences));
  const tradeoffs = analyzeTradeoffs(decisions, preferences);
  const simulated = candidates.map((candidate, index) => simulateComparisonCandidate(
    candidate, adjustments[index] ?? {
      rentChangeWeekly: 0, utilitiesWeekly: null, commuteChangeMinutes: 0, occupancy: 1,
    }, constraints, scenarioPreferences,
  ));
  const scenarioTradeoffs = analyzeScenarioTradeoffs(simulated, scenarioPreferences);
  const baselineValues = new Map(candidates.map((candidate, index) =>
    [candidate.id, comparison.options[index].weeklyRent]));
  const stability = compareRankingStability(decisions, baselineValues);
  const labels = new Map(candidates.map(candidate => [candidate.id, candidate.label]));
  const optionName = (candidateId: string) => labels.get(candidateId);
  const history = comparison.history ?? [];

  function reportText() {
    const lines = [
      `${comparison.title} | Kribwise comparison`,
      `Created ${new Date(comparison.createdAt).toLocaleDateString("en-GB")}`,
      "",
      ...comparison.options.flatMap((option, index) => [
        `Option ${optionSide(index)}: ${option.name}${option.area ? ` · ${option.area}` : ""}`,
        `Weekly rent: ${includePrivateDetails
          ? option.weeklyRent === null ? "not provided" : pounds(option.weeklyRent)
          : "withheld by default"}`,
        `Bills: ${includePrivateDetails ? option.bills : "withheld by default"} · Deposit: ${includePrivateDetails
          ? option.deposit === null ? "not provided" : pounds(option.deposit)
          : "withheld by default"}`,
        `Contract: ${option.contractWeeks === null ? "not provided" : `${option.contractWeeks} weeks`}`,
        `Journey time: ${includePrivateDetails
          ? option.commuteMinutes === null ? "not provided" : `${option.commuteMinutes} minutes`
          : "withheld by default"}`,
        "",
      ]),
      "Energy rating: not available in this comparison.",
      "Community evidence: not linked; no canonical property identity is stored.",
      "",
      "This summary reflects user-entered comparison details. Verify them with the provider.",
    ];
    if (includePrivateDetails && matchingEnabled && activeProfile) {
      lines.splice(2, 0,
        `Personal profile: ${activeProfile.name} · version ${activeProfile.version}`,
        `Hard requirements: ${constraints.length ? constraints.map(item =>
          `${item.field} ${item.operator} ${String(item.value)}`).join("; ") : "none"}`,
        `Priorities: ${preferences.length ? preferences.map(item =>
          `${item.field} ${item.direction} ${String(item.desiredValue)} (weight ${item.weight})`).join("; ") : "none"}`,
        `Monthly limit: ${financial?.maximumMonthlyExpenditureMinor === null ||
          financial?.maximumMonthlyExpenditureMinor === undefined ? "not set" : pounds(financial.maximumMonthlyExpenditureMinor / 100)}`,
        `Upfront limit: ${financial?.upfrontAffordabilityMinor === null ||
          financial?.upfrontAffordabilityMinor === undefined ? "not set" : pounds(financial.upfrontAffordabilityMinor / 100)}`,
        `Monthly contribution: ${financial?.monthlyContributionMinor === null ||
          financial?.monthlyContributionMinor === undefined ? "not set" : pounds(financial.monthlyContributionMinor / 100)}`,
        `Monthly buffer: ${financial?.monthlyBufferMinor === null ||
          financial?.monthlyBufferMinor === undefined ? "not set" : pounds(financial.monthlyBufferMinor / 100)}`,
        `Regular destinations: ${activeProfile.destinationPreferences.map(item => item.locationLabel).join(", ") || "none"}`,
        "",
      );
      lines.push("Personalised evaluation:");
      decisions.forEach((decision, index) => {
        lines.push(`Option ${optionSide(index)}: ${decision.suitabilityScore === null
          ? "not scored" : `${decision.suitabilityScore}% suitability`}`);
      });
    }
    return lines.join("\n");
  }

  async function shareReport() {
    const text = reportText();
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: `${comparison.title} | Kribwise`, text });
        setReportMessage("Report shared.");
        return;
      }
      await navigator.clipboard.writeText(text);
      setReportMessage("Report copied. You can paste it into a message.");
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setReportMessage("Could not share the report. Try Copy report instead.");
    }
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(reportText());
      setReportMessage("Report copied. You can paste it into a message.");
    } catch {
      setReportMessage("Could not copy the report. Your browser may block clipboard access.");
    }
  }

  async function saveSnapshot() {
    const snapshot: ComparisonSnapshot = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      profileId: matchingEnabled ? activeProfile?.id ?? null : null,
      profileVersion: matchingEnabled ? activeProfile?.version ?? null : null,
      engineVersion: COMPARISON_ENGINE_VERSION,
      normalisationVersion: NORMALISATION_VERSION,
      evidenceReferences: [...new Set(candidates.flatMap(candidate =>
        candidate.observations.flatMap(item => item.evidence.map(evidence => evidence.reference)
          .filter((reference): reference is string => !!reference))))].slice(0, 300),
      tradeoffDecision: tradeoffs.decision,
      nonDominatedIds: tradeoffs.nonDominatedIds,
      results: decisions.map((decision, index) => ({
        candidateId: decision.candidateId,
        label: comparison.options[index].name,
        suitabilityScore: decision.suitabilityScore,
        constraints: decision.constraints.map(item => ({ field: item.field, status: item.status })),
        evidenceCoverage: {
          covered: decision.evidenceCoverage.covered,
          relevant: decision.evidenceCoverage.relevant,
          missing: decision.evidenceCoverage.missing,
          conflicting: decision.evidenceCoverage.conflicting,
          stale: decision.evidenceCoverage.stale,
        },
      })),
      scenario: {
        version: COMPARISON_SCENARIO_VERSION,
        assumptions: simulated.map((result, index) => ({
          candidateId: result.decision.candidateId,
          ...(adjustments[index] ?? {
            rentChangeWeekly: 0,
            utilitiesWeekly: null,
            commuteChangeMinutes: 0,
            occupancy: 1,
          }),
          weeklyCostPerPerson: result.weeklyCostPerPerson,
          monthlyCostPerPersonMinor: result.monthlyCostPerPersonMinor,
          commuteMinutes: result.commuteMinutes,
          suitabilityScore: result.decision.suitabilityScore,
        })),
        priorityWeights: scenarioPreferences.map(item => ({ preferenceId: item.id, weight: item.weight })),
        tradeoffDecision: scenarioTradeoffs.decision,
      },
    };
    try {
      await onSaveSnapshot(snapshot);
      setHistoryMessage("Historical snapshot saved to this private comparison.");
    } catch {
      setHistoryMessage("Could not save this comparison snapshot.");
    }
  }

  function updateAdjustment(index: number, patch: Partial<ScenarioAdjustment>) {
    setAdjustments(current => current.map((item, currentIndex) =>
      currentIndex === index ? { ...item, ...patch } : item));
  }

  function updateScenarioNumber(
    index: number,
    field: keyof ScenarioAdjustment,
    value: string,
  ) {
    if (field === "utilitiesWeekly" && value.trim() === "") {
      updateAdjustment(index, { utilitiesWeekly: null });
      setScenarioError("");
      return;
    }
    const number = Number(value);
    const limits = {
      rentChangeWeekly: [-100_000, 100_000],
      utilitiesWeekly: [0, 100_000],
      commuteChangeMinutes: [-240, 240],
      occupancy: [1, 20],
    } as const;
    const [minimum, maximum] = limits[field];
    if (!Number.isFinite(number) || number < minimum || number > maximum ||
        (field === "occupancy" && !Number.isInteger(number))) {
      setScenarioError(`Enter a ${field === "occupancy" ? "whole number" : "number"} from ${minimum} to ${maximum}.`);
      return;
    }
    updateAdjustment(index, { [field]: number });
    setScenarioError("");
  }

  const scenarioOrder = [...simulated]
    .filter(result => result.decision.suitabilityScore !== null)
    .sort((a, b) => (b.decision.suitabilityScore ?? 0) - (a.decision.suitabilityScore ?? 0))
    .map(result => result.decision.candidateId);
  const currentOrder = [...decisions]
    .filter(result => result.suitabilityScore !== null)
    .sort((a, b) => (b.suitabilityScore ?? 0) - (a.suitabilityScore ?? 0))
    .map(result => result.candidateId);
  const rankingChanged = currentOrder.join("|") !== scenarioOrder.join("|");
  const changedAssumptions = adjustments.flatMap((item, index) => {
    const changes = [
      item.rentChangeWeekly !== 0 && `rent change for ${comparison.options[index].name}`,
      item.utilitiesWeekly !== (comparison.options[index].bills === "included" ? 0 : null) &&
        `utilities estimate for ${comparison.options[index].name}`,
      item.commuteChangeMinutes !== 0 && `journey-time change for ${comparison.options[index].name}`,
      item.occupancy !== 1 && `household size for ${comparison.options[index].name}`,
    ].filter((value): value is string => typeof value === "string");
    return changes;
  });
  const changedPriorities = scenarioPreferences.filter(item =>
    item.weight !== preferences.find(original => original.id === item.id)?.weight);

  if (loading) return <p role="status">Loading your housing preferences…</p>;
  if (error) return <p role="alert">Could not load housing preferences: {error}</p>;
  const paused = activeProfile && !activeProfile.recommendationsEnabled;

  return <section className="cost-planner housing-decision-summary" aria-labelledby="decision-analysis-title">
    <p className="eyebrow">Deterministic comparison</p>
    <h2 id="decision-analysis-title">Suitability and evidence</h2>
    <p>Scores use known, applicable preferences only. Evidence coverage is separate; missing or stale facts do not count as confirmed matches.</p>
    {paused && <p role="status">Recommendation matching is paused for your selected profile. Personal preferences are excluded from this analysis.</p>}
    {financialAssessment && <p>Private financial limits: monthly {financialAssessment.monthlyLimit.replace("_", " ")} ·
      {" "}upfront {financialAssessment.upfrontLimit.replace("_", " ")}.
      {" "}The saved details lack a complete cost inventory, so configured limits remain unknown.</p>}
    <div className="cost-planner-grid">
      {decisions.map((decision, index) => <article className="cost-planner-option" key={decision.candidateId}>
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
    <p>Rent-baseline agreement: {stability.agreementPercent === null
        ? "not measurable with the available preference scores and rents."
        : `${stability.agreementPercent}% across ${stability.comparablePairs} comparable pair${stability.comparablePairs === 1 ? "" : "s"}.`}
        {" "}Rent is a simple baseline, not an input to personalised suitability.</p>
    <small>Engine {COMPARISON_ENGINE_VERSION} · normalisation {NORMALISATION_VERSION}.</small>
    <section className="comparison-dashboard" aria-labelledby="perspectives-title">
        <h3 id="perspectives-title">Comparison perspectives</h3>
        <div className="comparison-perspective-grid">
          <article><h4>Financial</h4>{comparison.options.map((item, index) =>
            <p key={index}><strong>{optionSide(index)} · {item.name}</strong><br />
              Rent {item.weeklyRent === null ? "unknown" : `${pounds(item.weeklyRent)}/week`} ·
              {" "}deposit {item.deposit === null ? "unknown" : pounds(item.deposit)} · bills {item.bills}.
            </p>)}
            <small>Other utilities and fees are not assumed. See scenarios for estimates.</small></article>
          <article><h4>Energy</h4><p>No energy certificate is linked to these saved options. Ratings and energy costs remain unknown.</p></article>
          <article><h4>Transport</h4>{comparison.options.map((item, index) =>
            <p key={index}><strong>{optionSide(index)} · {item.name}</strong><br />
              {commuteResults[index]?.availability === "available"
                ? `Estimated annual travel ${commuteResults[index].annualTravelMinutes ?? "unknown"} minutes · monthly travel cost ${commuteResults[index].monthly ? pounds(commuteResults[index].monthly.minorUnits / 100) : "unknown"}.`
                : item.commuteMinutes === null ? "No route estimate is available." : `Entered journey: ${item.commuteMinutes} minutes.`}
            </p>)}</article>
          <article><h4>Lifestyle</h4>{comparison.options.map((item, index) =>
            <p key={index}><strong>{optionSide(index)} · {item.name}</strong><br />
              Room: {item.roomType || "not provided"} · internet: {item.internet}.
              {(item.pros || item.concerns) && <><br />Your notes: {[item.pros, item.concerns].filter(Boolean).join(" · ")}</>}
            </p>)}</article>
          <article><h4>Tenancy</h4>{comparison.options.map((item, index) =>
            <p key={index}><strong>{optionSide(index)} · {item.name}</strong><br />
              Contract {item.contractWeeks === null ? "unknown" : `${item.contractWeeks} weeks`} ·
              {" "}bills {item.bills} · internet {item.internet}.
            </p>)}</article>
          <article><h4>Community</h4><p>No canonical property identity is attached to these options; community observations are not available.</p></article>
          <article><h4>Evidence</h4>{decisions.map((decision, index) =>
            <p key={decision.candidateId}><strong>{optionSide(index)} · {comparison.options[index].name}</strong><br />
              {decision.evidenceCoverage.covered}/{decision.evidenceCoverage.relevant} covered ·
              {" "}{decision.evidenceCoverage.missing.length} missing ·
              {" "}{decision.evidenceCoverage.conflicting.length} conflicting ·
              {" "}{decision.evidenceCoverage.stale.length} outdated.
            </p>)}</article>
          <article><h4>Personalised</h4>{decisions.map((decision, index) =>
            <p key={decision.candidateId}><strong>{optionSide(index)} · {comparison.options[index].name}</strong><br />
              {decision.suitabilityScore === null ? "No known applicable preferences to score." : `${decision.suitabilityScore}% suitability.`}
              {" "}{decision.constraints.length ? `${decision.constraints.filter(item => item.status === "satisfied").length} requirements satisfied, ${decision.constraints.filter(item => item.status === "violated").length} violated, ${decision.constraints.filter(item => item.status === "unknown").length} unknown.` : "No mandatory requirements set."}
            </p>)}</article>
        </div>
    </section>
    <details className="comparison-scenario">
        <summary>Simulate hypothetical changes</summary>
        <p>Scenario assumptions never replace saved listing facts. They stay in page state unless you choose to save a private history snapshot. Rent and utilities are treated as household weekly amounts, then divided evenly across the household size you enter.</p>
        <div className="comparison-scenario-grid">
          {comparison.options.map((option, index) => {
            const adjustment = adjustments[index] ?? {
              rentChangeWeekly: 0,
              utilitiesWeekly: option.bills === "included" ? 0 : null,
              commuteChangeMinutes: 0,
              occupancy: 1,
            };
            return <fieldset key={candidates[index].id}>
              <legend>Option {optionSide(index)} · {option.name}</legend>
              <label>Hypothetical weekly rent change (£)
                <input aria-label={`Rent change per week for ${option.name}`} type="number" min="-100000" max="100000" step="0.01"
                  value={adjustment.rentChangeWeekly} onChange={event =>
                    updateScenarioNumber(index, "rentChangeWeekly", event.target.value)} />
              </label>
              <label>Estimated weekly utilities (£, household)
                <input aria-label={`Weekly utilities for ${option.name}`} type="number" min="0" max="100000" step="0.01"
                  value={adjustment.utilitiesWeekly ?? ""} placeholder="Unknown"
                  onChange={event =>
                    updateScenarioNumber(index, "utilitiesWeekly", event.target.value)} />
              </label>
              <label>Hypothetical journey-time change (minutes)
                <input aria-label={`Journey time change for ${option.name}`} type="number" min="-240" max="240" step="1"
                  value={adjustment.commuteChangeMinutes} onChange={event =>
                    updateScenarioNumber(index, "commuteChangeMinutes", event.target.value)} />
              </label>
              <label>Household size
                <input aria-label={`Household size for ${option.name}`} type="number" min="1" max="20" step="1"
                  value={adjustment.occupancy} onChange={event =>
                    updateScenarioNumber(index, "occupancy", event.target.value)} />
              </label>
              <p className="scenario-result">
                Hypothetical cost per person: {simulated[index].weeklyCostPerPerson === null
                  ? "unknown; enter utilities if they are not included"
                  : `${pounds(simulated[index].weeklyCostPerPerson)}/week · ${pounds(simulated[index].monthlyCostPerPersonMinor! / 100)}/month`}.
                {" "}Estimated journey {simulated[index].commuteMinutes === null
                  ? "unknown" : `${simulated[index].commuteMinutes} minutes`}.
              </p>
              <p>{simulated[index].decision.suitabilityScore === null
                ? "Scenario preference score unavailable."
                : `Scenario suitability ${simulated[index].decision.suitabilityScore}%.`}</p>
            </fieldset>;
          })}
        </div>
        {scenarioError && <p role="alert">{scenarioError}</p>}
        <p>Included bills start at £0. Override that assumption if the listing excludes utilities or the estimate is incomplete.</p>
        {scenarioPreferences.length > 0 && <fieldset className="scenario-priorities">
          <legend>Hypothetical preference priorities</legend>
          {scenarioPreferences.map(item => <label key={item.id}>
            {item.field.replaceAll("_", " ")} · {item.source} · weight {item.weight}
            <input type="range" min="1" max="10" step="1" value={item.weight}
              aria-label={`Scenario priority for ${item.field.replaceAll("_", " ")}`}
              onChange={event => setPriorityWeights(current => ({
                ...current, [item.id]: Number(event.target.value),
              }))} />
          </label>)}
        </fieldset>}
        <p className="scenario-explanation">
          {rankingChanged
            ? `The scenario changes the preference-score order to ${scenarioOrder.map(optionName).filter(Boolean).join(" then ") || "no ranked options"}.`
            : scenarioOrder.length
              ? "The scenario does not change the available preference-score order."
              : "No preference-score order is available to compare."}
          {changedAssumptions.length > 0
            ? ` Changed assumptions: ${changedAssumptions.join(", ")}.` : ""}
          {changedPriorities.length > 0
            ? ` Adjusted priorities: ${changedPriorities.map(item =>
              `${item.field.replaceAll("_", " ")} to weight ${item.weight}`).join(", ")}.` : ""}
          {scenarioOrder.length > 0 && simulated.find(item =>
            item.decision.candidateId === scenarioOrder[0])?.decision.criterionContributions.length
            ? ` ${optionName(scenarioOrder[0])} scores strongest on ${simulated.find(item =>
              item.decision.candidateId === scenarioOrder[0])?.decision.criterionContributions
              .slice().sort((a, b) => b.weightedPoints - a.weightedPoints)
              .slice(0, 2).map(item => item.label.toLowerCase()).join(" and ")} among its known preferences.`
            : ""}
          {" "}{scenarioTradeoffs.decision === "tradeoff"
            ? "The options still involve trade-offs."
            : scenarioTradeoffs.decision === "insufficient_evidence"
              ? "There is not enough comparable information to establish a scenario leader."
              : `Scenario trade-off analysis: ${scenarioTradeoffs.decision.replaceAll("_", " ")}.`}
          {" "}Unknown values are not treated as confirmed matches.
        </p>
    </details>
    <section className="comparison-history" aria-labelledby="comparison-history-title">
        <h3 id="comparison-history-title">Comparison history</h3>
        <p>Save a private snapshot to preserve these results, profile version, calculation versions and evidence references. New snapshots do not overwrite older results.</p>
        <button type="button" onClick={() => void saveSnapshot()}>Save current snapshot</button>
        {historyMessage && <p role="status">{historyMessage}</p>}
        {history.length === 0 ? <p>No historical snapshots yet.</p> :
          <ol>{history.map(snapshot => <li key={snapshot.id}>
            <details>
              <summary>Historical · {new Date(snapshot.createdAt).toLocaleString("en-GB")} ·
                {" "}profile {snapshot.profileVersion === null ? "not used" : `v${snapshot.profileVersion}`} ·
                {" "}{snapshot.engineVersion}</summary>
              <p>This is a historical result, not a current recommendation. Normalisation: {snapshot.normalisationVersion}.
                {" "}Evidence references recorded: {snapshot.evidenceReferences.length}.</p>
              <ul>{snapshot.results.map(result => <li key={result.candidateId}>
                {result.label}: {result.suitabilityScore === null ? "not scored" : `${result.suitabilityScore}% suitability`} ·
                {" "}{result.evidenceCoverage.covered}/{result.evidenceCoverage.relevant} evidence covered ·
                {" "}{result.constraints.length} requirements evaluated.
                {(result.evidenceCoverage.missing.length > 0 ||
                  result.evidenceCoverage.conflicting.length > 0 ||
                  result.evidenceCoverage.stale.length > 0) &&
                  ` Missing: ${result.evidenceCoverage.missing.join(", ") || "none"}; conflicting: ${result.evidenceCoverage.conflicting.join(", ") || "none"}; outdated: ${result.evidenceCoverage.stale.join(", ") || "none"}.`}
              </li>)}</ul>
              {snapshot.scenario && <p>Stored hypothetical scenario ({snapshot.scenario.version}) ·
                {" "}{snapshot.scenario.assumptions.length} option assumptions. These are not verified listing facts.</p>}
            </details>
          </li>)}</ol>}
    </section>
    <section className="comparison-report" aria-labelledby="comparison-report-title">
        <h3 id="comparison-report-title">Accessible comparison report</h3>
        <p>Share or copy a concise text summary. It excludes saved price details, preferences, financial limits and destination labels by default.</p>
        <label className="report-private-choice">
          <input type="checkbox" checked={includePrivateDetails}
            onChange={event => setIncludePrivateDetails(event.target.checked)} />
          Include saved price details, private preferences, financial limits and destination labels in the report
        </label>
        <div className="report-actions">
          <button type="button" onClick={() => void copyReport()}>Copy report</button>
          <button type="button" onClick={() => void shareReport()}>Share report</button>
          <button type="button" onClick={() => window.print()}>Print report</button>
        </div>
        {reportMessage && <p role="status">{reportMessage}</p>}
        <pre className="printable-report">{reportText()}</pre>
        <details>
          <summary>Preview report</summary>
          <pre>{reportText()}</pre>
        </details>
    </section>
  </section>;
}

function RentHighlight({ options, contract = false }: { options: LocalOption[]; contract?: boolean }) {
  const amounts = options.map(option => {
    const rent = contract ? contractRent(option) : option.weeklyRent;
    return rent === null ? null : Math.round(rent * 100);
  });
  const known = amounts.filter((rent): rent is number => rent !== null);
  const missing = amounts.length - known.length;
  const lowest = known.length ? Math.min(...known) : null;
  const highest = known.length ? Math.max(...known) : null;
  const leaders = options.filter((_, i) => amounts[i] === lowest);
  const period = contract ? "contract" : "weekly";
  return <div className="rent-highlight">
    <dt>{missing ? "Compare" : "Lowest"} {period} rent</dt>
    {missing || lowest === null ? <dd>
      <strong>Incomplete</strong>
      <span>{missing} {missing === 1 ? "home needs" : "homes need"} {contract ? "rent or weeks" : "weekly rent"}</span>
    </dd> : <dd>
      <strong>{pounds(lowest / 100)}</strong>
      <span>{leaders.length > 1 ? "Tie · " : ""}
        {leaders.map(home => home.name).join(" · ")}
        {contract && leaders.length === 1 && ` · ${leaders[0].contractWeeks} weeks`}
      </span>
      {highest !== null && highest > lowest && <div className="rent-gap">
        <div aria-hidden="true"><i style={{ width: `${lowest / highest * 100}%` }} /></div>
        {pounds((highest - lowest) / 100)} below the highest {period} rent
      </div>}
    </dd>}
  </div>;
}

const metrics = ["Weekly rent", "Contract rent", "Deposit", "Journey"] as const;

function TradeoffChart({ options, destination }: { options: LocalOption[]; destination: string }) {
  const [metric, setMetric] = useState<typeof metrics[number]>("Weekly rent");
  const [reference, setReference] = useState(0);
  const journey = metric === "Journey";
  const amounts = options.map(home => {
    if (journey) return home.commuteMinutes;
    const amount = metric === "Contract rent" ? contractRent(home)
      : metric === "Deposit" ? home.deposit : home.weeklyRent;
    return amount === null ? null : Math.round(amount * 100);
  });
  const known = amounts.filter((value): value is number => value !== null);
  const max = known.length ? Math.max(...known) : null;
  const gap = max !== null && known.length === options.length ? max - Math.min(...known) : null;
  const format = (amount: number) => journey ? amount + " min" : pounds(amount / 100);
  return <section className="tradeoff-chart" aria-label="Compare by measure">
    <div role="group" aria-label="Measure">
      {metrics.map(label => <button type="button" key={label} aria-pressed={metric === label}
        onClick={() => setMetric(label)}>{label}</button>)}
    </div>
    <label className="tradeoff-reference">Reference home
      <select value={reference} onChange={event => setReference(Number(event.target.value))}>
        {options.map((home, index) => <option key={index} value={index}>{optionSide(index)} · {home.name}</option>)}
      </select>
    </label>
    <div aria-live="polite" aria-atomic="true">
      <ul>
        {options.map((home, index) => {
          const value = amounts[index];
          const side = optionSide(index);
          const base = amounts[reference];
          const delta = value == null || base == null ? null : value - base;
          const differentTerms = metric === "Contract rent" && home.contractWeeks !== options[reference].contractWeeks;
          return <li key={side} data-reference={index === reference}>
            <span>{side} · {home.name}
              {metric === "Contract rent" && home.contractWeeks !== null && <small> · {home.contractWeeks} weeks</small>}
              {journey && value !== null && <small> · {home.commuteMode === "unknown" ? "Mode unknown" : home.commuteMode}</small>}
            </span>
            <strong>{value === null ? "Unknown" : format(value)}</strong>
            {value !== null && max !== null && max > 0 && <span aria-hidden="true" className="tradeoff-track">
              <i style={{ width: value / max * 100 + "%" }} />
            </span>}
            <div className="tradeoff-footer">
              {index === reference ? <small>Reference</small>
                : delta === null ? <small>Gap unavailable</small>
                : differentTerms ? <small>Different lengths</small>
                : <small data-lower={delta < 0}>{delta === 0 ? "Same" :
                  format(Math.abs(delta)) + (journey ? delta < 0 ? " shorter" : " longer" : delta < 0 ? " less" : " more")}</small>}
              <a href={`#decision-home-${side}`} aria-label={`Review choice ${side} · ${home.name}`}>Review ↓</a>
            </div>
          </li>;
        })}
      </ul>
      {journey ? <p>Entered times{destination && ` to ${destination}`}. Check travel modes and schedules.</p>
        : metric === "Deposit" ? <p>Upfront deposit, separate from rent.</p>
        : gap !== null && (metric === "Weekly rent" || options.every(home => home.contractWeeks === options[0].contractWeeks))
          ? <p>{gap === 0 ? "Same rent across all homes." : `Highest to lowest · ${format(gap)} difference`}</p>
          : null}
    </div>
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
      <div className="summary-review">
        <h2 id="draft-summary-title">Comparison summary</h2>
        <span>{options.filter(home => home.reviewedByUser).length} of {options.length} reviewed</span>
      </div>
      <dl className="rent-highlights">
        <RentHighlight options={options} />
        <RentHighlight options={options} contract />
      </dl>
      {new Set(options.flatMap(o => o.contractWeeks === null ? [] : [o.contractWeeks])).size > 1 &&
        <p className="term-warning">Contract lengths differ. Check that each covers your whole stay.</p>}
      <p className="cost-note">Rent only. Extra bills, deposits and other charges are separate.</p>
      <TradeoffChart options={options} destination={destination} />
      <details className="result-facts">
      <summary>Compare details and see what’s missing</summary>
      <ul className="fact-list">{facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
      <p className="cost-note">Contract rent is weekly rent multiplied by contract weeks. It excludes any bills, deposits and other charges.</p>
      {missing.length > 0 && <div className="missing-facts"><strong>Still to check</strong><ul>{missing.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      <small>Based on the details you entered. Verify them against the original listings.</small>
      </details>
    </section>
  );
}

function ChoiceComparison({ homes, selected, destination }: {
  homes: LocalOption[]; selected: string; destination: string;
}) {
  const [other, setOther] = useState("");
  const chosen = homes.find((_, index) => optionSide(index) === selected);
  const alternatives = homes.map((home, index) => ({ home, side: optionSide(index) }))
    .filter(item => item.side !== selected);
  const against = alternatives.find(item => item.side === other) ?? alternatives[0];
  if (!chosen || !against) return null;
  const rival = against.home;
  const rows = [
    { label: "Weekly rent", left: chosen.weeklyRent, right: rival.weeklyRent },
    { label: "Contract rent", left: contractRent(chosen), right: contractRent(rival),
      caution: chosen.contractWeeks !== rival.contractWeeks ? "Different lengths" : "" },
    { label: "Deposit", left: chosen.deposit, right: rival.deposit },
    ...(destination ? [{ label: "Journey", left: chosen.commuteMinutes, right: rival.commuteMinutes,
      caution: chosen.commuteMode === "unknown" || rival.commuteMode === "unknown" ? "Mode unknown"
        : chosen.commuteMode !== rival.commuteMode ? "Different modes" : "" }] : []),
  ];
  return <section className="choice-comparison" aria-label="Choice trade-offs">
    {alternatives.length > 1 && <label>Compare against
      <select value={against.side} onChange={event => setOther(event.target.value)}>
        {alternatives.map(item => <option key={item.side} value={item.side}>{item.side} · {item.home.name}</option>)}
      </select>
    </label>}
    <table>
      <thead><tr><th scope="col">Your pick</th>
        <th scope="col">{selected} · {chosen.name}</th>
        <th scope="col">{against.side} · {rival.name}</th>
      </tr></thead>
      <tbody>{rows.map(({ label, left, right, caution }) => {
        const travel = label === "Journey";
        const format = (value: number | null) => value === null ? "Unknown" : travel ? value + " min" : pounds(value);
        const gap = left === null || right === null ? null : travel ? left - right
          : (Math.round(left * 100) - Math.round(right * 100)) / 100;
        const maximum = left === null || right === null || caution ? 0 : Math.max(left, right);
        const bar = (value: number | null) => maximum > 0 && value !== null && (
          <span aria-hidden="true" className="choice-track">
            <i style={{ width: (100 * value / maximum) + "%" }} />
          </span>
        );
        return <tr key={label}>
          <th scope="row">{label}</th>
          <td>{format(left)}{bar(left)}
            {gap !== null && <small>{caution || (gap === 0 ? "Same" :
              format(Math.abs(gap)) + (gap < 0 ? " less" : " more"))}</small>}
          </td>
          <td>{format(right)}{bar(right)}</td>
        </tr>;
      })}</tbody>
    </table>
    <small>Rent excludes extra bills. Deposits are separate.</small>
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
  }, [id, comparison?.decision?.side, comparison?.decision?.note, comparison?.decision?.savedAt]);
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
    if (!comparison || !selected || library.busy) return;
    try {
      const updated: LocalComparison = {
        ...comparison,
        decision: { side: selected, note: note.trim(), savedAt: new Date().toISOString() },
      };
      await library.save(updated);
      setDecisionMessage(signedIn ? "Decision saved to your account." : "Decision saved for this visit.");
    } catch {
      setDecisionMessage("Could not save your decision.");
    }
  }

  async function clearDecision() {
    if (!comparison?.decision || library.busy) return;
    if (!window.confirm("Clear your saved choice and private note? Any unsaved edits will also be lost.")) return;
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

  async function saveComparisonSnapshot(snapshot: ComparisonSnapshot) {
    if (!comparison) throw new Error("Comparison unavailable.");
    await library.save({
      ...comparison,
      history: [snapshot, ...(comparison.history ?? [])].slice(0, 20),
    });
  }

  if (!ready) return <section className="content"><p>Loading comparison…</p></section>;
  if (!comparison) return (
    <section className="content">
      <h1>Comparison unavailable</h1>
      <p>Check your account or start again. Guest comparisons expire when you close or refresh the tab.</p>
      <Link href="/my-comparisons">My comparisons</Link>
    </section>
  );

  const saved = comparison.decision;
  const changed = selected !== (saved?.side ?? "") || note.trim() !== (saved?.note ?? "");
  const selectedHome = comparison.options.find((_, i) => optionSide(i) === selected);
  const savedHome = comparison.options.find((_, i) => optionSide(i) === saved?.side);
  const areaKeys = new Set(comparison.options.map((option) => option.area.split(",")[0].trim().toLowerCase()).filter(Boolean));
  const areaExamples = sampleComparisons.filter((item) =>
    item.options.some((option) => areaKeys.has(option.area?.split(",")[0].trim().toLowerCase() ?? ""))).slice(0, 3);

  return (
    <div className="comparison-layout">
    <section className="content">
      <header className="result-header">
      <div className="result-banner">
      <Link className="back-dashboard" href="/my-comparisons">← My comparisons</Link>
      <h1>{comparison.title}</h1>
      <p>{signedIn ? "Saved privately to your account." : "Guest comparison. Closing or refreshing this tab clears it. Sign in before starting to save or export."}</p>
      </div>
      <nav className="comparison-jumps" aria-label="Comparison actions">
        <Link href={`/my-comparisons/${comparison.id}/edit`}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4M13 21h8"/></svg>
          Edit details
        </Link>
        <a href="#cost-planner-title">
          <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 7h8M8 12h1m6 0h1M8 17h1m6 0h1"/></svg>
          Plan costs
        </a>
        <a href="#decision-title">
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>
          Your choice
        </a>
      </nav>
      </header>
      <FactSummary options={comparison.options} destination={comparison.destination} />
      <div className="quick-comparison">
        <ComparisonTable comparison={comparison} />
        {comparison.options.length > 2 && <p>Scroll sideways to compare more homes.</p>}
      </div>
      <HomeCards key={comparison.id} options={comparison.options} destination={comparison.destination} changeReview={changeReview} />
      {reviewMessage && <p role="status">{reviewMessage}</p>}
      <ExplanationPanel area="compare" comparisonId={signedIn ? comparison.id : undefined} basis="Your saved rent, contract length and bills entries. Extra costs are separate." />
      {signedIn && <TenancyDocumentAssistant />}
      <SavedComparisonDecision comparison={comparison} commuteResults={commuteResults}
        onSaveSnapshot={saveComparisonSnapshot} />
      <CostPlanner key={"CostPlanner-" + comparison.id} options={comparison.options} />
      <CommutePlanner key={"CommutePlanner-" + comparison.id} homes={comparison.options.map(o=>({name:o.name,commuteMode:o.commuteMode,commuteMinutes:o.commuteMinutes}))}
        destinations={activeProfile?.destinationPreferences}
        onEstimate={reportCommuteEstimate} />
      <ContributionPlanner key={"ContributionPlanner-" + comparison.id} homes={comparison.options.map(o => ({
        name: o.name, rent: o.weeklyRent, bills: o.bills === "included" ? 0 : undefined
      }))} />
      <section className="decision-panel" aria-labelledby="decision-title">
        <p className="eyebrow">Your choice</p>
        <h2 id="decision-title">Make your decision</h2>
        {savedHome ? <p className="decision-saved">
          <span aria-hidden="true">✓</span> {signedIn ? "Saved choice" : "Choice for this visit"} · {savedHome.name}
        </p> : <p>Pick a home to compare it before saving.</p>}
        <div className="decision-choices" role="group" aria-label="Choose a home">
          {comparison.options.map((home, index) => {
            const side = optionSide(index);
            const active = selected === side;
            return <button key={side} id={`decision-home-${side}`} type="button" aria-pressed={active} disabled={library.busy}
              onClick={() => { setSelected(side); setDecisionMessage(""); }}>
              <span className="choice-top">
                <span className="choice-letter">{side}</span>
                {active ? <strong>{saved?.side === side ? "✓ Saved" : "✓ Selected"}</strong> : saved?.side === side ? <strong>Saved</strong> :
                  <span className="choice-ring" aria-hidden="true" />}
              </span>
              <strong className="choice-name">{home.name}</strong>
              {home.area && <span>{home.area}</span>}
              <span className="choice-rent">{home.weeklyRent === null ? "Rent unknown" : pounds(home.weeklyRent) + " / week"}</span>
              <span className="choice-terms">
                <span>{home.contractWeeks === null ? "Contract length unknown" : home.contractWeeks === 1 ? "1 week" : home.contractWeeks + " weeks"}</span>
                <span>{{ included: "Bills included", partial: "Some bills extra", excluded: "Bills extra", unknown: "Bills unknown" }[home.bills]}</span>
              </span>
            </button>;
          })}
        </div>
        {selected && <ChoiceComparison homes={comparison.options} selected={selected} destination={comparison.destination} />}
        <label className="decision-reason">Why this home? (optional)
          <textarea rows={2} maxLength={1000} value={note} disabled={library.busy}
            onChange={event => { setNote(event.target.value); setDecisionMessage(""); }}
            placeholder="What mattered most to you?" />
        </label>
        <small>{signedIn ? "Your choice and note are private to your account." : "Your choice and note last only for this visit."}</small>
        <div role="status" className="choice-confirmation">
          {decisionMessage && <span>{decisionMessage}</span>}
          {changed && (selectedHome ? <>
            <strong>Unsaved changes</strong>
            <span>{savedHome && saved?.side !== selected
              ? `Switch from ${savedHome.name} to ${selectedHome.name}`
              : `Your pick · ${selectedHome.name}`}</span>
          </> : <span>Choose a home to save your note.</span>)}
          {!changed && savedHome && <strong>✓ {savedHome.name}</strong>}
        </div>
        <div className="decision-actions">
          <button className="button" type="button" disabled={!selected || !changed || library.busy}
            onClick={saveDecision}>{saved ? "Update decision" : "Save decision"}</button>
          {changed && <button type="button" disabled={library.busy} onClick={() => {
            setSelected(saved?.side ?? "");
            setNote(saved?.note ?? "");
            setDecisionMessage("");
          }}>Discard changes</button>}
          {saved && <button type="button" disabled={library.busy} onClick={clearDecision}>Clear decision</button>}
        </div>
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
          <li><span>Places</span><strong>{comparison.options.length}</strong></li>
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
