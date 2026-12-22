"use client";

import { useState } from "react";
import { supabase } from "../../lib/supabase-browser";
import { explanation, type Answer } from "../../lib/explanation-response";
import { ContextualHelp, ExplainThis, RecommendedQuestions } from "./explanations";
import { SourceReference } from "./evidence";
import { ExplanationFeedback } from "./feedback";
import { Personalise } from "./personalise";
import { ContextualAssistant } from "./contextual-assistant";
import "./explanation-panel.css";

const guides = {
  homes: [
    "listing prices",
    "Check whether the advertised rent covers a room or the whole home.",
    "A starting price may only apply to one room or tenancy length.",
    "Which room and dates does this price cover?",
  ],
  compare: [
    "cost differences",
    "Weekly prices and contract totals answer different questions.",
    "A shorter contract can lower the total while leaving you with a gap to cover.",
    "Do both contracts cover my whole stay?",
  ],
  budget: [
    "your housing limit",
    "The housing limit covers rent and bills. Food and travel are separate.",
    "A home within this limit may still leave too little for other spending.",
    "Which expenses will I pay outside the rent?",
  ],
  groups: [
    "group choices",
    "A shared choice does not confirm everyone can afford it.",
    "Check each person’s share and move-in costs before agreeing.",
    "How will we split rent, bills and deposits?",
  ],
  community: [
    "community reports",
    "Votes show how people reacted to a post. They cannot verify a claim.",
    "Experiences can vary by building, room and date.",
    "When and where did this happen, and is it still an issue?",
  ],
};
type Props = {
  area: keyof typeof guides;
  landmarkLabel?: string;
  basis: string;
  weeklyCosts?: number[];
  comparisonId?: string;
  propertyId?: string;
};
function Evidence({ answer }: { answer: Answer }) {
  return (
    <div className="kw-stack">
      <strong>
        {answer.title} · {answer.mode === "assisted" ? "AI-assisted" : "Deterministic explanation"}
      </strong>
      <p>{answer.summary}</p>
      {answer.personalImplications.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {answer.uncertainties.length > 0 && (
        <div>
          <strong>What’s uncertain</strong>
          <ul>
            {answer.uncertainties.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      )}
      {answer.supportingFacts.map((fact, i) => (
        <div key={i}>
          <p>{fact.text}</p>
          {fact.calculationVersion && <small>Calculation · {fact.calculationVersion}</small>}
          {fact.evidenceIds.map((id) => (
            <div key={id}>
              <small>Evidence · {id}</small>
            </div>
          ))}
        </div>
      ))}
      {answer.knowledgeReferences.map((entry) => (
        <div key={entry.id}>
          <strong>
            {entry.id} · version {entry.version}
          </strong>
          {entry.sources.map((source) => (
            <p key={source.url}>
              <SourceReference source={{ ...source, type: "Other" }} />
            </p>
          ))}
        </div>
      ))}
      <RecommendedQuestions questions={answer.recommendedQuestions} />
    </div>
  );
}

export function ExplanationPanel(props: Props) {
  return <Panel key={props.propertyId ?? props.comparisonId ?? props.area} {...props} />;
}
function Panel({ landmarkLabel, area, basis, weeklyCosts, propertyId, comparisonId }: Props) {
  const [title, summary, detail, question] = guides[area];
  const topics = propertyId
    ? ["checks", "epc", "energy", "council-tax", "bills", "community"]
    : comparisonId
      ? ["weekly", "contract", "deposit", "bills", "journey"]
      : [];
  const [topic, setTopic] = useState(topics[0]);
  const [answer, setAnswer] = useState<Answer>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [refreshed, setRefreshed] = useState("");
  const [allowAI, setAllowAI] = useState(false);
  async function load() {
    setAnswer(undefined);
    setStatus("");
    setBusy(true);
    try {
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      if (!token) return setStatus("Sign in to check records. General guidance is available above.");
      const response = await fetch("/api/explanations", {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({
          context: { propertyId, comparisonId, topic, question: "What should I check?" },
          allowAI,
        }),
      });
      if (!response.ok) throw Error();
      setAnswer(explanation.parse(await response.json()));
    } catch {
      setStatus("Records unavailable. Check the original details before deciding.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="kw-panel kw-explain" aria-label={landmarkLabel ?? "Understanding " + title}>
      <p>{summary}</p>
      <ContextualHelp label={"More about " + title}>
        <Personalise weekly={weeklyCosts} />
        <ExplainThis
          topic={title}
          summary={detail}
          details={
            <>
              <strong>What this uses</strong>
              <p>{basis}</p>
              <RecommendedQuestions questions={[question]} />
              {topics.length > 0 && (
                <>
                  <label>
                    Check records for{" "}
                    <select
                      value={topic}
                      disabled={busy}
                      onChange={(e) => {
                        setTopic(e.target.value);
                        setAnswer(undefined);
                        setStatus("");
                      }}
                    >
                      {topics.map((t) => (
                        <option key={t} value={t}>
                          {t === "weekly" ? "Rent" : t === "epc" ? "EPC" : t.replace("-", " ")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={allowAI}
                      disabled={busy}
                      onChange={(e) => setAllowAI(e.target.checked)}
                    />{" "}
                    Allow OpenAI to prioritise advice using topic and fact categories
                  </label>
                  <button className="kw-action" type="button" disabled={busy} onClick={load}>
                    {busy ? "Checking…" : answer ? "Regenerate explanation" : "Check evidence"}
                  </button>
                  {status && <p role="status">{status}</p>}
                  {answer && <Evidence answer={answer} />}
                  {(propertyId || comparisonId) && <ContextualAssistant
                    context={{ propertyId, comparisonId }}
                    heading="Ask about this property or comparison"
                  />}
                </>
              )}
              {!busy && (
                <ExplanationFeedback
                  key={answer ? topic + answer.mode : "guide"}
                  area={area}
                  topic={answer ? topic : "guide"}
                  mode={answer?.mode ?? "guide"}
                  targetId={answer ? (propertyId ?? comparisonId) : undefined}
                  regenerate={answer ? load : () => setRefreshed([summary, basis, question].join(" "))}
                />
              )}
              {refreshed && refreshed.includes(basis) && (
                <p role="status">Refreshed guidance · {refreshed}</p>
              )}
            </>
          }
        />
      </ContextualHelp>
    </section>
  );
}
