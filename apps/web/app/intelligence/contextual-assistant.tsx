"use client";

import Link from "next/link";
import {
  assistantConversation,
  defaultExplanationSettings,
  explanationSettings,
  presentExplanationText,
  assistantResponse,
  type AssistantContext,
  type ExplanationSettings,
  type AssistantMessage,
  type AssistantResponse,
  type AssistantToolName,
} from "@evolvaer/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase-browser";

function messageText(messages: AssistantMessage[], question: string, answer: AssistantMessage) {
  return [...messages, { role: "user" as const, content: question }, answer].slice(-20);
}

async function readStream(
  response: Response,
  onStatus: (status: string) => void,
) {
  if (!response.body) throw Error("The assistant returned no response stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: unknown;
  const consume = (message: string) => {
    const match = /^event:\s*(\S+)\s*\ndata:\s*(.+)$/.exec(message.trim());
    if (!match) return;
    const value = JSON.parse(match[2]) as unknown;
    if (match[1] === "status" && value && typeof value === "object" && "status" in value) {
      onStatus(String(value.status));
    } else if (match[1] === "result") {
      result = value;
    } else if (match[1] === "error") {
      throw Error("The authorised housing information is unavailable.");
    }
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        consume(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  if (result === undefined) throw Error("The assistant stream ended before a complete answer arrived.");
  return assistantResponse.parse(result);
}

export function ContextualAssistant({
  context,
  headingTag: Heading = "h3",
  heading = "Ask about this housing decision",
}: {
  context: AssistantContext;
  heading?: string;
  headingTag?: "h2" | "h3";
}) {
  const [userId, setUserId] = useState("");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [conversationHistory, setConversationHistory] = useState<
    { id: string; updatedAt: string; messages: AssistantMessage[] }[]
  >([]);
  const [loadedContextKey, setLoadedContextKey] = useState("");
  const [guestMode, setGuestMode] = useState(false);
  const [question, setQuestion] = useState("");
  const [tool, setTool] = useState<AssistantToolName>("explain_housing");
  const [includeProfileContext, setIncludeProfileContext] = useState(false);
  const [rentAmount, setRentAmount] = useState("");
  const [rentPeriod, setRentPeriod] = useState<"week" | "month" | "year">("week");
  const [billsStatus, setBillsStatus] = useState<"included" | "excluded" | "unknown">("unknown");
  const [allowAI, setAllowAI] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [settings, setSettings] = useState<ExplanationSettings>(defaultExplanationSettings);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsStatus, setSettingsStatus] = useState("");
  const [expandedAnswers, setExpandedAnswers] = useState<number[]>([]);
  const selectedContext: AssistantContext = {
    propertyId: context.propertyId,
    comparisonId: context.comparisonId,
    groupId: context.groupId,
    locationComparisonId: context.locationComparisonId,
    topic: context.topic,
    ...(context.housingProfileId && includeProfileContext
      ? {
          housingProfileId: context.housingProfileId,
          housingProfileVersion: context.housingProfileVersion,
          includeHousingPreferences: true as const,
        }
      : {}),
  };
  const contextKey = JSON.stringify([
    context.propertyId ?? null,
    context.comparisonId ?? null,
    context.groupId ?? null,
    context.locationComparisonId ?? null,
    selectedContext.housingProfileId ?? null,
    selectedContext.housingProfileVersion ?? null,
    selectedContext.includeHousingPreferences ?? null,
    context.topic ?? null,
  ]);
  const guestAllowed = !context.propertyId && !context.comparisonId && !context.groupId &&
    !context.locationComparisonId && !context.housingProfileId;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("cribwise-explanation-settings");
      if (saved) setSettings(explanationSettings.parse(JSON.parse(saved)));
    } catch {
      setSettingsStatus("Saved explanation settings could not be read; using the defaults.");
    } finally {
      setSettingsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!settingsLoaded) return;
    try {
      window.localStorage.setItem("cribwise-explanation-settings", JSON.stringify(settings));
    } catch {
      setSettingsStatus("Settings apply for this visit but could not be saved in this browser.");
    }
  }, [settings, settingsLoaded]);

  useEffect(() => {
    setIncludeProfileContext(false);
  }, [context.housingProfileId]);

  useEffect(() => {
    setLoadedContextKey("");
    setMessages([]);
    setConversationId("");
    setConversationHistory([]);
    setGuestMode(false);
    setQuestion("");
    setStatus("");
    setTool("explain_housing");
    setRentAmount("");
    setRentPeriod("week");
    setBillsStatus("unknown");
    const client = supabase;
    if (!client?.auth || typeof client.auth.getSession !== "function" ||
      typeof client.auth.onAuthStateChange !== "function") {
      setGuestMode(guestAllowed);
      setLoadedContextKey(contextKey);
      setTool("explain_housing");
      setStatus(guestAllowed
        ? "Guest mode · general guidance only; this conversation is temporary and not saved."
        : "Sign in to ask questions about private records.");
      return;
    }
    let cancelled = false;
    let activeUser = "";
    const load = async () => {
      const { data, error } = await client.auth.getSession();
      if (cancelled) return;
      if (error || !data.session?.user?.id) {
        setUserId("");
        setGuestMode(guestAllowed);
        setLoadedContextKey(contextKey);
        setStatus(guestAllowed
          ? "Guest mode · general guidance only; this conversation is temporary and not saved."
          : "Sign in to ask questions about private records.");
        return;
      }
      const id = data.session.user.id;
      activeUser = id;
      setUserId(id);
      let query = client.from("cribwise_ai_conversations")
        .select("id,group_id,messages,expires_at,updated_at")
        .eq("user_id", id).eq("context_key", contextKey);
      query = context.groupId
        ? query.eq("group_id", context.groupId)
        : query.is("group_id", null);
      const result = await query.order("updated_at", { ascending: false }).limit(10);
      if (cancelled || activeUser !== id) return;
      if (result.error) {
        setStatus(`Conversation history is unavailable: ${result.error.message}`);
        return;
      }
      setLoadedContextKey(contextKey);
      setGuestMode(false);
      const rows = Array.isArray(result.data) ? result.data : [];
      const parsedRows = rows.map((row) => ({
        row,
        parsed: assistantConversation.safeParse({
          id: row.id,
          groupId: row.group_id,
          messages: row.messages,
          expiresAt: row.expires_at,
        }),
      }));
      const valid = parsedRows.filter((item) => item.parsed.success);
      setConversationHistory(valid.map(({ row, parsed }) => ({
        id: row.id,
        updatedAt: row.updated_at,
        messages: parsed.success ? parsed.data.messages : [],
      })));
      const invalid = parsedRows.some((item) => !item.parsed.success);
      if (invalid) {
        setStatus("Saved conversation is invalid and was not displayed.");
      }
      const latest = valid[0];
      if (latest?.parsed.success) {
        setConversationId(latest.parsed.data.id);
        setMessages(latest.parsed.data.messages);
      }
    };
    void load();
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (activeUser && activeUser !== (session?.user.id ?? "")) {
        activeUser = "";
        setUserId("");
        setLoadedContextKey("");
        setMessages([]);
        setConversationId("");
        setConversationHistory([]);
        setQuestion("");
        setIncludeProfileContext(false);
        setRentAmount("");
        setAllowAI(false);
        setGuestMode(!session?.user.id && guestAllowed);
      }
      if (!session?.user.id) {
        setUserId("");
        setLoadedContextKey(guestAllowed ? contextKey : "");
        setMessages([]);
        setConversationId("");
        setConversationHistory([]);
        setIncludeProfileContext(false);
        setRentAmount("");
        setAllowAI(false);
        setGuestMode(guestAllowed);
        setStatus(guestAllowed
          ? "Guest mode · general guidance only; this conversation is temporary and not saved."
          : "Sign in to ask questions about private records.");
      } else if (activeUser !== session.user.id) {
        activeUser = session.user.id;
        setUserId(session.user.id);
        setLoadedContextKey("");
        setMessages([]);
        setConversationId("");
        setConversationHistory([]);
        setIncludeProfileContext(false);
        setRentAmount("");
        setAllowAI(false);
        setGuestMode(false);
        void load();
      }
    });
    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [context.groupId, contextKey]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || prompt.length > 500 || (!guestMode && (!supabase || !userId)) || loading ||
      loadedContextKey !== contextKey) return;
    setLoading(true);
    setStatus("");
    try {
      let result: AssistantResponse;
      if (guestMode) {
        const response = await fetch("/api/assistant/guest", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: prompt }),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error("General housing guidance is temporarily unavailable.");
        result = assistantResponse.parse(await response.json());
      } else {
        if (!supabase) throw Error("Sign in to continue.");
        let financialInput;
        if (tool === "financial_calculation") {
          const amount = Number(rentAmount);
          if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
            setStatus("Enter a rent amount greater than zero and no more than £10,000,000.");
            setLoading(false);
            return;
          }
          financialInput = {
            currency: "GBP",
            rent: {
              amount: {
                status: "known",
                value: { currency: "GBP", minorUnits: Math.round(amount * 100) },
              },
              basis: "property",
              source: "user_reported",
              period: rentPeriod,
              bills: { status: billsStatus },
            },
            expenses: [],
            inventoryComplete: billsStatus === "included",
          };
        }
        const { data: session, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session.session?.access_token) throw Error("Sign in again to continue.");
        const response = await fetch("/api/assistant", {
          method: "POST",
          cache: "no-store",
          headers: {
            Authorization: "Bearer " + session.session.access_token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            tool,
            context: selectedContext,
            question: prompt,
            allowAI,
            ...(financialInput ? { financialInput } : {}),
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw Error("The authorised housing information is unavailable.");
        result = await readStream(response, (event) => {
          setStatus(event === "retrieving_authorized_evidence"
            ? "Finding authorised evidence and calculations…"
            : "Preparing a grounded answer…");
        });
      }
      const answer: AssistantMessage = {
        role: "assistant",
        content: result.answer,
        financialCalculation: result.financialCalculation ?? undefined,
        claims: result.claims,
        evidence: result.evidence,
        propertyCards: result.propertyCards,
        communityObservations: result.communityObservations,
        calculations: result.calculations,
        context: result.context,
        suggestedActions: result.suggestedActions,
      };
      const nextMessages = messageText(messages, prompt, answer);
      if (guestMode) {
        setMessages(nextMessages);
        setQuestion("");
        setStatus("Temporary guest conversation · not saved.");
        return;
      }
      if (!supabase || !userId) throw Error("Sign in again to save this conversation.");
      if (conversationId) {
        const { error } = await supabase.from("cribwise_ai_conversations")
          .update({ messages: nextMessages })
          .eq("id", conversationId)
          .eq("user_id", userId);
        if (error) throw Error(`The answer was generated but could not be saved: ${error.message}`);
        setConversationHistory((previous) => [{
          id: conversationId,
          updatedAt: new Date().toISOString(),
          messages: nextMessages,
        }, ...previous.filter((item) => item.id !== conversationId)].slice(0, 10));
      } else {
        const { data, error } = await supabase.from("cribwise_ai_conversations").insert({
          user_id: userId,
          group_id: context.groupId ?? null,
          context_key: contextKey,
          messages: nextMessages,
        }).select("id,group_id,messages,expires_at").single();
        if (error || !data) throw Error(`The answer was generated but could not be saved${error ? `: ${error.message}` : "."}`);
        const saved = assistantConversation.parse({
          id: data.id,
          groupId: data.group_id,
          messages: data.messages,
          expiresAt: data.expires_at,
        });
        setConversationId(saved.id);
        setConversationHistory((previous) => [{
          id: saved.id,
          updatedAt: new Date().toISOString(),
          messages: saved.messages,
        }, ...previous.filter((item) => item.id !== saved.id)].slice(0, 10));
      }
      setMessages(nextMessages);
      setQuestion("");
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The assistant is unavailable.");
    } finally {
      setLoading(false);
    }
  }

  async function clearConversation() {
    if (guestMode) {
      if (loading) return;
      setMessages([]);
      setStatus("Temporary guest conversation cleared.");
      return;
    }
    if (!supabase || !conversationId || !userId || loading || loadedContextKey !== contextKey) return;
    setLoading(true);
    const { error } = await supabase.from("cribwise_ai_conversations").delete()
      .eq("id", conversationId).eq("user_id", userId);
    setLoading(false);
    if (error) setStatus(`Could not delete the conversation: ${error.message}`);
    else {
      setMessages([]);
      setConversationId("");
      setConversationHistory((previous) => previous.filter((item) => item.id !== conversationId));
      setStatus("Conversation deleted.");
    }
  }

  return (
    <section className="kw-contextual-assistant" aria-labelledby="contextual-assistant-title">
      <Heading id="contextual-assistant-title">{presentExplanationText(heading, settings)}</Heading>
      <p>Answers use authorised Kribwise evidence and calculations. Missing facts stay unknown. Basic explanations are available without paid AI.</p>
      {context.housingProfileId && <p>
        <Link href="/profile">{presentExplanationText("Review and edit your housing profile", settings)}</Link>
        {" · Changes are made only when you save them in your profile."}
      </p>}
      <details>
        <summary>{presentExplanationText("Explanation settings", settings)}</summary>
        <label>{presentExplanationText("Detail", settings)}
          <select value={settings.detail} onChange={event => setSettings(current => ({
            ...current,
            detail: event.target.value as ExplanationSettings["detail"],
          }))}>
            <option value="simple">{presentExplanationText("Simple", settings)}</option>
            <option value="detailed">{presentExplanationText("Detailed", settings)}</option>
          </select>
        </label>
        <label>{presentExplanationText("Terminology", settings)}
          <select value={settings.terminology} onChange={event => setSettings(current => ({
            ...current,
            terminology: event.target.value as ExplanationSettings["terminology"],
          }))}>
            <option value="plain">{presentExplanationText("Plain language", settings)}</option>
            <option value="technical">{presentExplanationText("Technical terms", settings)}</option>
          </select>
        </label>
        <label>{presentExplanationText("Language", settings)}
          <select value={settings.language} onChange={event => setSettings(current => ({
            ...current,
            language: event.target.value as ExplanationSettings["language"],
          }))}>
            <option value="en">{presentExplanationText("English", settings)}</option>
            <option value="es">{presentExplanationText("Spanish", settings)}</option>
          </select>
        </label>
        <p>{presentExplanationText(
          "Settings are saved in this browser. Generated answers, evidence and quotations remain in their original language.",
          settings,
        )}</p>
        {settingsStatus && <p role="status">{settingsStatus}</p>}
      </details>
      {guestMode && <p>Guest mode uses general guidance only. It cannot access property, account or community records, and this conversation stays in this tab.</p>}
      {!guestMode && conversationHistory.length > 0 && <label>
        Conversation history
        <select value={conversationId} disabled={loading || loadedContextKey !== contextKey}
          onChange={event => {
            const selected = conversationHistory.find(item => item.id === event.target.value);
            setConversationId(selected?.id ?? "");
            setMessages(selected?.messages ?? []);
            setStatus(selected ? "" : "New private conversation. It is saved after your next question.");
          }}>
          <option value="">New conversation</option>
          {conversationHistory.map(item => <option key={item.id} value={item.id}>
            {new Date(item.updatedAt).toLocaleString()}
          </option>)}
        </select>
      </label>}
      {loadedContextKey === contextKey && messages.map((item, index) => item.role === "user" ? (
        <p key={`${index}-user`}><strong>You asked:</strong> {item.content}</p>
      ) : (
        <article className="kw-assistant-answer" key={`${index}-answer`}>
          {(() => {
            const fullDetails = settings.detail === "detailed" || expandedAnswers.includes(index);
            return <>
          <strong>{presentExplanationText(item.content.title, settings)}</strong>
          <p>{presentExplanationText(item.content.summary, settings)}</p>
          {item.propertyCards?.slice(0, fullDetails ? undefined : 1).map(card => <div key={card.id} className="kw-assistant-property-card">
            <strong>{card.label}</strong>
            <p>Canonical property · {card.level}</p>
            <p>{presentExplanationText(card.limitation, settings)}</p>
          </div>)}
          {(item.claims?.length ? item.claims : item.content.supportingFacts)
            .slice(0, fullDetails ? undefined : 1).map((fact, factIndex) => <p key={factIndex}>
            {presentExplanationText(fact.text, settings)}
            {fact.evidenceIds.length > 0 && <small> Evidence: {fact.evidenceIds.join(", ")}</small>}
            {fact.calculationVersion && <small> Calculation version: {fact.calculationVersion}</small>}
          </p>)}
          {item.evidence?.length ? <div>
            <strong>{presentExplanationText("Evidence references", settings)}</strong>
            <ul>{item.evidence.slice(0, fullDetails ? undefined : 2).map(reference => <li key={reference.id}>
              {reference.label}{reference.sourceType ? ` · ${reference.sourceType.replaceAll("_", " ")}` : ""}
              {reference.observedAt && <> · {reference.dateLabel ?? "observed"} <time dateTime={reference.observedAt}>
                {new Date(reference.observedAt).toLocaleDateString()}
              </time></>}
              {reference.limitation && <> · {reference.limitation}</>}
              <small> · {reference.id}</small>
            </li>)}</ul>
          </div> : null}
          {item.content.knowledgeReferences.length > 0 && <div>
            <strong>{presentExplanationText("Reviewed guidance sources", settings)}</strong>
            <ul>{item.content.knowledgeReferences.flatMap(entry => entry.sources.map(source => (
              <li key={`${entry.id}-${source.url}`}>
                <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a>
                {" · checked "}<time dateTime={source.checkedOn}>{source.checkedOn}</time>
                {` · ${entry.id} v${entry.version}`}
              </li>
            )))}</ul>
          </div>}
          {item.communityObservations?.length ? <div>
            <strong>{presentExplanationText("Eligible community observations", settings)}</strong>
            <ul>{item.communityObservations.slice(0, fullDetails ? undefined : 1).map(observation => <li key={observation.id}>
              {observation.category}
              {observation.subject && ` · ${observation.subject}`}
              {observation.value && ` · ${observation.value}${observation.unit ? ` ${observation.unit}` : ""}`}
              {" · "}{observation.level}-level report
              {observation.observationPeriod && ` · period ${observation.observationPeriod}`}
              {" · reported "}{new Date(observation.reportedAt).toLocaleDateString()}
              <p>{observation.limitation}</p>
            </li>)}</ul>
          </div> : null}
          {item.calculations?.length ? <div>
            <strong>{presentExplanationText("Calculation records", settings)}</strong>
            <ul>{item.calculations.slice(0, fullDetails ? undefined : 1).map(calculation => <li key={calculation.id}>
              {presentExplanationText(`${calculation.statement} (${calculation.version})`, settings)}
            </li>)}</ul>
          </div> : null}
          {item.context && <small>
            Context: {[
              item.context.propertyId && "property",
              item.context.comparisonId && "comparison",
              item.context.groupId && "household",
              item.context.locationComparisonId && "location comparison",
              item.context.housingProfileId &&
                `housing profile · version ${item.context.housingProfileVersion}`,
            ].filter(Boolean).join(", ") || "general question"}
          </small>}
          {item.content.personalImplications.slice(0, fullDetails ? undefined : 1)
            .map((text, i) => <p key={`implication-${i}`}>{presentExplanationText(text, settings)}</p>)}
          {item.content.uncertainties.length > 0 && <div>
            <strong>{presentExplanationText("Uncertainty", settings)}</strong>
            <ul>{item.content.uncertainties.slice(0, fullDetails ? undefined : 1)
              .map((text, i) => <li key={i}>{presentExplanationText(text, settings)}</li>)}</ul>
          </div>}
          <strong>{presentExplanationText("Questions to check", settings)}</strong>
          <ul>{item.content.recommendedQuestions.slice(0, fullDetails ? undefined : 1)
            .map((text, i) => <li key={i}>{presentExplanationText(text, settings)}</li>)}</ul>
          {item.financialCalculation && <div>
            <strong>Deterministic cost calculation</strong>
            <p>Calculation version: {item.financialCalculation.version}</p>
            {([
              ["Monthly cost", item.financialCalculation.monthlyCost],
              ["Annualised cost", item.financialCalculation.annualisedCost],
              ["Contract cost", item.financialCalculation.contractCost],
              ["Upfront cash requirement", item.financialCalculation.upfrontCashRequirement],
              ["Refundable deposit", item.financialCalculation.refundableDeposit],
            ] as const).map(([label, amount]) => amount && <p key={label}>
              {label}: {amount.currency} {(amount.minorUnits / 100).toFixed(2)}
            </p>)}
            {item.financialCalculation.unknownExpenseCategories.length > 0 && <p>
              Unknown expenses: {item.financialCalculation.unknownExpenseCategories.join(", ")}
            </p>}
            <ul>{item.financialCalculation.assumptions.slice(0, fullDetails ? undefined : 2)
              .map((text, i) => <li key={i}>{presentExplanationText(text, settings)}</li>)}</ul>
          </div>}
          {item.suggestedActions?.length ? <div>
            <strong>Suggested next questions</strong>
            <ul>{item.suggestedActions.map(action => <li key={action.id}>{action.label}</li>)}</ul>
          </div> : null}
          <small>{item.content.mode === "assisted" ? "AI prioritised grounded advice" : "Deterministic explanation"}</small>
          {settings.detail === "simple" && <button type="button" onClick={() =>
            setExpandedAnswers(current => current.includes(index)
              ? current.filter(itemIndex => itemIndex !== index)
              : [...current, index])}>
            {presentExplanationText(
              fullDetails ? "Hide full details" : "Show full details",
              settings,
            )}
          </button>}
            </>;
          })()}
        </article>
      ))}
      <form className="kw-assistant-form" onSubmit={ask}>
        {!guestMode && <label>What kind of help?
          <select value={tool} onChange={event => {
            const next = event.target.value as AssistantToolName;
            setTool(next);
            if (next === "viewing_checklist") setAllowAI(false);
          }}>
            <option value="explain_housing">Explain this housing information</option>
            <option value="viewing_checklist">Create a viewing checklist</option>
            {context.propertyId && <option value="property_intelligence">Property information</option>}
            <option value="financial_calculation">Housing costs</option>
            {(context.comparisonId || context.locationComparisonId) &&
              <option value="transport">Transport and journeys</option>}
            {context.propertyId &&
              <option value="community_observations">Community observations</option>}
            {context.comparisonId && <option value="comparison">Compare options</option>}
            {context.propertyId && <option value="evidence_retrieval">Evidence and sources</option>}
          </select>
        </label>}
        <label>What would you like to understand?
          <textarea value={question} onChange={event => setQuestion(event.target.value)}
            maxLength={500} rows={3} required placeholder="Ask about costs, evidence, transport or what to check." />
        </label>
        {tool === "financial_calculation" && <fieldset>
          <legend>Scenario inputs (used only for this calculation)</legend>
          <label>Rent amount in pounds
            <input type="number" min="0.01" max="10000000" step="0.01" required
              value={rentAmount} onChange={event => setRentAmount(event.target.value)} />
          </label>
          <label>Rent period
            <select value={rentPeriod} onChange={event =>
              setRentPeriod(event.target.value as "week" | "month" | "year")}>
              <option value="week">Per week</option>
              <option value="month">Per month</option>
              <option value="year">Per year</option>
            </select>
          </label>
          <label>Bills
            <select value={billsStatus} onChange={event =>
              setBillsStatus(event.target.value as "included" | "excluded" | "unknown")}>
              <option value="included">All bills included</option>
              <option value="excluded">Bills excluded</option>
              <option value="unknown">Not sure</option>
            </select>
          </label>
          <p>Only the amount and bill status you enter are calculated. Missing expenses remain unknown.</p>
        </fieldset>}
        {!guestMode && context.housingProfileId && <label>
          <input type="checkbox" checked={includeProfileContext}
            onChange={event => setIncludeProfileContext(event.target.checked)} />
          Include this profile’s household type in the authorised assistant context. Private finances, preferences and precise destinations remain excluded.
        </label>}
        {!guestMode && tool === "explain_housing" && <label>
          <input type="checkbox" checked={allowAI} onChange={event => setAllowAI(event.target.checked)} />
          Allow limited AI processing to prioritise advice; your free-text question and property details are not sent to the model.
        </label>}
        <div className="flat-actions">
          <button type="submit" disabled={(!guestMode && !userId) || loadedContextKey !== contextKey || loading || !question.trim()}>
            {loading ? "Checking…" : "Ask"}
          </button>
          <button type="button" disabled={loading || loadedContextKey !== contextKey || (!guestMode && !conversationId)} onClick={() => void clearConversation()}>
            {guestMode ? "Clear temporary conversation" : "Delete conversation"}
          </button>
        </div>
      </form>
      {status && <p role="status">{status}</p>}
      {loadedContextKey === contextKey && conversationId && <p className="kw-caption">Private conversation · automatically deleted after 30 days of inactivity.</p>}
    </section>
  );
}
