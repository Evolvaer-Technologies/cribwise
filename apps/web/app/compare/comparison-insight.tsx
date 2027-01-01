"use client";

import "./comparison-insight.css";
import { allowIntelligence } from "../../lib/data-origin";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { isQuestion, localTopic, type Topic } from "../../lib/comparison-question";
import { supabase } from "../../lib/supabase-browser";
import { useExperience } from "../account/role";
import { useHousingProfiles } from "../housing-profiles";
import { useLibrary } from "../library";
import { money, type House } from "../flat-demo";

import { comparisonDetails, rankCosts, weeklyTotal } from "../../lib/comparison-explanations";
export { weeklyTotal };

const labels = {
  contract: "Full contract", weekly: "Weekly", deposit: "Deposit",
  bills: "Bills", journey: "Journey", checks: "Viewing checks",
};
export type Focus = Exclude<Topic, "unsupported">;
const names = (items: House[]) => new Intl.ListFormat("en-GB").format(items.map(h => h.name));

function explain(homes: House[], focus: Focus, switchPeriod?: (topic: "weekly" | "contract") => void) {
  const missing = homes.filter(h => h.deposit === null);
  if (focus === "checks") {
    const questions = [
      missing.length ? `What deposit does ${names(missing)} require?` : "When is the deposit due and when can I expect it back?",
      homes.some(h => h.bills) ? "Which bills are estimates, and what did the last tenants pay?" : "Are there usage caps on the included bills?",
      homes.some(h => !h.commute) ? "How long is the journey to my destination at rush hour?" : "Can I check the route at my usual travel time?",
    ];
    return { title: "Take these questions to your viewing", text: <ul>{questions.map(q => <li key={q}>{q}</li>)}</ul> };
  }
  if (focus === "journey") {
    return { title: "Compare the routes", text: <><ul>{homes.map((h,i) =>
      <li key={i}>{h.name} · {h.commute || "Journey time missing"}</li>)}</ul>
      Check the destination, transport and time of day before comparing travel times.</> };
  }
  if (focus === "bills") {
    const included = homes.filter(h => !h.bills);
    const extra = homes.filter(h => h.bills);
    return {
      title: included.length === homes.length ? "All include bills" : included.length ? "Bills included at " + names(included) : "All have extra bills",
      text: extra.length ? <ul>{extra.map((h,i) => <li key={i}>{h.name} · {money(h.bills)} extra per week, {money(weeklyTotal(h))} including rent.</li>)}</ul>
        : "Ask which utilities are covered and whether there’s a usage cap.",
    };
  }
  const ranking = rankCosts(homes, focus);
  if (!ranking) return { title: "No deposits listed", text: "Ask for the amount and payment date for each home." };
  const { first, lowest, winners, next, gap, other, difference, weeks } = ranking;
  const period = focus === "contract" ? "over the contract" : focus === "weekly" ? "per week" : "deposit";
  const title = winners.length > 1 ? `${names(winners)} tie at ${money(lowest)} ${period}`
    : focus === "deposit" ? `${first.name} has the lowest known deposit`
    : homes.length === 1 ? `${first.name} fits your limit` : `${first.name} costs the least`;
  const duration = weeks && focus !== "deposit"
    ? `, but its contract is ${weeks} ${weeks === 1 ? "week" : "weeks"} ${other.weeks > first.weeks ? "longer" : "shorter"}`
    : "";
  const trade = focus === "deposit" && missing.length ? `Deposit unknown for ${names(missing)}. Check before deciding.`
    : difference > 0 && winners.length === 1
      ? `${other.name} costs ${money(difference)} less ${focus === "weekly" ? "over the full contract" : "per week"}${duration}.`
      : focus !== "deposit" && homes.some(h => h.weeks !== first.weeks)
        ? "Contract lengths differ. Check that the dates cover your whole stay." : "";
  if (switchPeriod && winners.length === 1) {
    const contract = focus === "contract";
    const alternate = contract ? "weekly" : "contract";
    return { title, text: <>
      <div className="decision-price">
        <strong>{money(lowest)}</strong>
        <span>{contract ? `for ${first.weeks} weeks` : focus === "weekly" ? "per week" : "deposit"}
          {focus !== "deposit" && " · per person"}</span>
      </div>
      {next && gap !== null && <span className="decision-gap">
        {money(gap)} less than {next.name}
      </span>}
      {trade && <div className="decision-note">
        <strong>{focus === "deposit" ? "Before you decide" : difference > 0
          ? contract ? "Lower weekly cost" : "Lower contract total"
          : "Check the dates"}</strong>
        {trade}
        {focus !== "deposit" && difference > 0 &&
          <button type="button" onClick={() => switchPeriod(alternate)}>
            {contract ? "Compare weekly costs" : "Compare contract totals"} <span aria-hidden="true">→</span>
          </button>}
      </div>}
    </> };
  }
  return { title, text: <>
    {winners.length === 1 && <strong>{money(lowest)} {period}{focus !== "deposit" && " per person"}. </strong>}
    {next && gap !== null && <>That’s {money(gap)} less than {next.name}. </>}
    {trade}
  </> };
}

type InsightProps = {
  onBoard?: boolean;
  breakdown?: string;
  houses: House[]; weekly: boolean; focus: Focus; onSelect: (topic: Focus) => void; enabled: boolean;
};

export function ProfileComparisonInsight(props: InsightProps) {
  const { activeProfile, loading, error } = useHousingProfiles();
  const renter = useExperience() === "renter";
  const profile = renter && !loading && !error && activeProfile?.recommendationsEnabled ? activeProfile : null;
  return <ComparisonInsight key={profile?.id} {...props} profileBudget={profile?.weeklyBudget} />;
}

export function ComparisonInsight({ houses, weekly, focus, onSelect, enabled: configured, breakdown, onBoard = false, profileBudget }:
  InsightProps & { profileBudget?: number | null }) {
  const enabled = configured && allowIntelligence(houses);
  const { signedIn } = useLibrary();
  const [limit, setLimit] = useState("");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const valid = limit === "" || (Number(limit) >= 0 && Number(limit) <= 200000);
  const eligible = houses.filter(h => !limit || weeklyTotal(h) <= Number(limit));
  const result = !valid ? { title: "Check your weekly limit", text: "Enter an amount from £0 to £200,000." }
    : eligible.length ? explain(eligible, focus, onBoard ? select : undefined)
    : { title: "No homes fit this weekly limit", text: `The lowest weekly cost including bills is ${money(Math.min(...houses.map(weeklyTotal)))}.` };

  function select(topic: Focus) {
    onSelect(topic);
    setStatus("");
  }

  async function ask(event: FormEvent) {
    event.preventDefault();
    if (!enabled || !signedIn || !supabase || busy || !question.trim()) return;
    const local = localTopic(question);
    if (local) {
      select(local);
      setStatus("Answered on this device. Check the focus and limit above.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error();
      const response = await fetch("/api/comparison-question", {
        method: "POST", signal: AbortSignal.timeout(16000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ question }),
      });
      if (response.status === 429) return setStatus("Please wait a minute before asking again.");
      const answer = await response.json();
      if (!response.ok || !isQuestion(answer)) throw new Error();
      if (answer.topic === "unsupported") return setStatus("Try asking about weekly cost, the full contract, deposits, journeys, bills or viewing checks.");
      select(answer.topic);
      if (answer.weeklyLimit !== null) setLimit(String(answer.weeklyLimit));
      setStatus("AI selected " + labels[answer.topic] + ". Check the focus and limit above.");
    } catch {
      setStatus("AI questions are unavailable. You can still use the controls above.");
    } finally {
      setBusy(false);
    }
  }

  const reset = (limit || focus !== (weekly ? "weekly" : "contract")) && (
    <button disabled={busy} onClick={() => { setLimit(""); select(weekly ? "weekly" : "contract"); }}>Reset</button>
  );

  const controls = <>
    <div className="insight-tools" role="group" aria-label="Explore the comparison">
      {(["deposit","bills","journey","checks"] as const).map(topic =>
        <button key={topic} disabled={busy} aria-pressed={focus === topic} onClick={() => select(topic)}>{labels[topic]}</button>)}
    </div>
    <div className="insight-limit">
      <label>Weekly limit (£) <input type="number" min="0" max="200000" step="0.01" placeholder="Any" value={limit}
        disabled={busy} onChange={e => { setLimit(e.target.value); setStatus(""); }} /></label>
      {profileBudget != null && <button type="button" disabled={busy}
        onClick={() => { setLimit(String(profileBudget)); setStatus(""); }}>
        Use profile budget
      </button>}
      {!onBoard && reset}
      {breakdown && <Link href={breakdown}>See the breakdown →</Link>}
    </div>
  </>;

  return <section id="insight" className="compare-summary" aria-label="Comparison assistant">
    <div className="insight-heading">
      <div className="insight-brand"><span aria-hidden="true">✦</span> Kriby <small>{enabled && signedIn ? "Local calculations" : "Local preview"}</small></div>
      {onBoard ? <a href="#breakdown">See the breakdown ↓</a> :
      <div className="cost-switch" role="group" aria-label="Cost period">
        <button disabled={busy} aria-pressed={weekly} onClick={() => select("weekly")}>Weekly</button>
        <button disabled={busy} aria-pressed={!weekly} onClick={() => select("contract")}>Full contract</button>
      </div>}
    </div>
    <div aria-live="polite" className="insight-result">
      <h2>{result.title}</h2>
      <div>{result.text}</div>
      {valid && eligible.length > 0 && focus !== "checks" && <details>
        <summary>Detailed explanation</summary>
        {eligible.map((home, i) => <div key={i}>
          <strong>{home.name}</strong>
          {comparisonDetails(home, focus).map(item => <p key={item.template}>
            {item.text} {item.calculation && <>Calculation — {item.calculation}. </>}
            {item.evidence.length > 0 && <>Source — {home.origin === "demo" ? "sample" : "published"} listing
              {" "}({item.evidence.map(e => "field" in e ? e.field : e.recordId).join(", ")}).</>}
          </p>)}
        </div>)}
      </details>}
      {limit && valid && <p>{eligible.length} of {houses.length} homes within £{limit}/week.{onBoard && " All homes are still shown above."}</p>}
      {onBoard && reset}
    </div>
    {onBoard ? <details className="insight-options">
      <summary>Budget, bills and journeys</summary>
      {controls}
    </details> : controls}
    <details className="insight-ask">
      <summary>Ask a follow-up question</summary>
      {enabled && signedIn ? <form onSubmit={ask}>
        <label>What would you like to compare?
          <input value={question} maxLength={300} required disabled={busy} onChange={e => setQuestion(e.target.value)}
            placeholder="Which homes include bills?" />
        </label>
        <p>We answer common questions on this device. For other questions, we send only your question to OpenAI. Leave out personal details. Your current limit stays active unless you specify a new one.</p>
        <button className="cw-pill blue" disabled={busy || !question.trim()}>{busy ? "Reading question…" : "Ask Kriby"}</button>
      </form> : <p>{enabled ? <><Link href="/login">Sign in</Link> to ask in your own words.</> :
        "This preview calculates answers on your device. Free-text AI questions aren’t connected yet."} Try one of these questions.</p>}
      <div className="suggestions">
        <button disabled={busy} onClick={() => select("deposit")}>Which deposit is lowest?</button>
        <button disabled={busy} onClick={() => select("bills")}>Where are bills included?</button>
        <button disabled={busy} onClick={() => select("checks")}>What should I ask at a viewing?</button>
      </div>
      <div role="status">{status}</div>
    </details>
  </section>;
}
