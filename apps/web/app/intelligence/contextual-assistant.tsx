"use client";

import { assistantConversation, assistantResponse, type AssistantContext, type AssistantMessage, type AssistantToolName } from "@evolvaer/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase-browser";

function messageText(messages: AssistantMessage[], question: string, answer: AssistantMessage) {
  return [...messages, { role: "user" as const, content: question }, answer].slice(-20);
}

export function ContextualAssistant({
  context,
  heading = "Ask about this housing decision",
}: {
  context: AssistantContext;
  heading?: string;
}) {
  const [userId, setUserId] = useState("");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [loadedContextKey, setLoadedContextKey] = useState("");
  const [question, setQuestion] = useState("");
  const [tool, setTool] = useState<AssistantToolName>("explain_housing");
  const [includeProfileContext, setIncludeProfileContext] = useState(false);
  const [rentAmount, setRentAmount] = useState("");
  const [rentPeriod, setRentPeriod] = useState<"week" | "month" | "year">("week");
  const [billsStatus, setBillsStatus] = useState<"included" | "excluded" | "unknown">("unknown");
  const [allowAI, setAllowAI] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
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

  useEffect(() => {
    setIncludeProfileContext(false);
  }, [context.housingProfileId]);

  useEffect(() => {
    setLoadedContextKey("");
    setMessages([]);
    setConversationId("");
    setQuestion("");
    setStatus("");
    setTool("explain_housing");
    setRentAmount("");
    setRentPeriod("week");
    setBillsStatus("unknown");
    const client = supabase;
    if (!client) {
      setStatus("Sign in to ask questions about private records.");
      return;
    }
    let cancelled = false;
    let activeUser = "";
    const load = async () => {
      const { data, error } = await client.auth.getSession();
      if (cancelled) return;
      if (error || !data.session?.user?.id) {
        setUserId("");
        setStatus("Sign in to ask questions about private records.");
        return;
      }
      const id = data.session.user.id;
      activeUser = id;
      setUserId(id);
      let query = client.from("cribwise_ai_conversations")
        .select("id,group_id,messages,expires_at")
        .eq("user_id", id).eq("context_key", contextKey);
      query = context.groupId
        ? query.eq("group_id", context.groupId)
        : query.is("group_id", null);
      const result = await query.order("updated_at", { ascending: false }).limit(1);
      if (cancelled || activeUser !== id) return;
      if (result.error) {
        setStatus(`Conversation history is unavailable: ${result.error.message}`);
        return;
      }
      setLoadedContextKey(contextKey);
      const row = Array.isArray(result.data) ? result.data[0] : null;
      if (!row) return;
      const parsed = assistantConversation.safeParse({
        id: row.id,
        groupId: row.group_id,
        messages: row.messages,
        expiresAt: row.expires_at,
      });
      if (!parsed.success) {
        setStatus("Saved conversation is invalid and was not displayed.");
        return;
      }
      setConversationId(parsed.data.id);
      setMessages(parsed.data.messages);
    };
    void load();
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (activeUser && activeUser !== (session?.user.id ?? "")) {
        activeUser = "";
        setUserId("");
        setLoadedContextKey("");
        setMessages([]);
        setConversationId("");
        setQuestion("");
        setIncludeProfileContext(false);
        setRentAmount("");
        setAllowAI(false);
      }
      if (!session?.user.id) {
        setUserId("");
        setLoadedContextKey("");
        setMessages([]);
        setConversationId("");
        setIncludeProfileContext(false);
        setRentAmount("");
        setAllowAI(false);
      } else if (activeUser !== session.user.id) {
        activeUser = session.user.id;
        setUserId(session.user.id);
        setLoadedContextKey("");
        setMessages([]);
        setConversationId("");
        setIncludeProfileContext(false);
        setRentAmount("");
        setAllowAI(false);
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
    if (!prompt || prompt.length > 500 || !supabase || !userId || loading ||
      loadedContextKey !== contextKey) return;
    setLoading(true);
    setStatus("");
    try {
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
      const result = assistantResponse.parse(await response.json());
      const answer: AssistantMessage = {
        role: "assistant",
        content: result.answer,
        financialCalculation: result.financialCalculation ?? undefined,
        claims: result.claims,
        evidence: result.evidence,
        calculations: result.calculations,
        context: result.context,
        suggestedActions: result.suggestedActions,
      };
      const nextMessages = messageText(messages, prompt, answer);
      if (conversationId) {
        const { error } = await supabase.from("cribwise_ai_conversations")
          .update({ messages: nextMessages })
          .eq("id", conversationId)
          .eq("user_id", userId);
        if (error) throw Error(`The answer was generated but could not be saved: ${error.message}`);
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
      }
      setMessages(nextMessages);
      setQuestion("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The assistant is unavailable.");
    } finally {
      setLoading(false);
    }
  }

  async function clearConversation() {
    if (!supabase || !conversationId || !userId || loading || loadedContextKey !== contextKey) return;
    setLoading(true);
    const { error } = await supabase.from("cribwise_ai_conversations").delete()
      .eq("id", conversationId).eq("user_id", userId);
    setLoading(false);
    if (error) setStatus(`Could not delete the conversation: ${error.message}`);
    else {
      setMessages([]);
      setConversationId("");
      setStatus("Conversation deleted.");
    }
  }

  return (
    <section className="kw-contextual-assistant" aria-labelledby="contextual-assistant-title">
      <h3 id="contextual-assistant-title">{heading}</h3>
      <p>Answers use authorised Kribwise evidence and calculations. Missing facts stay unknown. Basic explanations are available without paid AI.</p>
      {loadedContextKey === contextKey && messages.map((item, index) => item.role === "user" ? (
        <p key={`${index}-user`}><strong>You asked:</strong> {item.content}</p>
      ) : (
        <article className="kw-assistant-answer" key={`${index}-answer`}>
          <strong>{item.content.title}</strong>
          <p>{item.content.summary}</p>
          {(item.claims?.length ? item.claims : item.content.supportingFacts).map((fact, factIndex) => <p key={factIndex}>
            {fact.text}
            {fact.evidenceIds.length > 0 && <small> Evidence: {fact.evidenceIds.join(", ")}</small>}
            {fact.calculationVersion && <small> Calculation version: {fact.calculationVersion}</small>}
          </p>)}
          {item.evidence?.length ? <div>
            <strong>Evidence references</strong>
            <ul>{item.evidence.map(reference => <li key={reference.id}>
              {reference.label}: {reference.id}
            </li>)}</ul>
          </div> : null}
          {item.calculations?.length ? <div>
            <strong>Calculation records</strong>
            <ul>{item.calculations.map(calculation => <li key={calculation.id}>
              {calculation.statement} ({calculation.version})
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
          {item.content.personalImplications.map((text, i) => <p key={`implication-${i}`}>{text}</p>)}
          {item.content.uncertainties.length > 0 && <div>
            <strong>Uncertainty</strong>
            <ul>{item.content.uncertainties.map((text, i) => <li key={i}>{text}</li>)}</ul>
          </div>}
          <strong>Questions to check</strong>
          <ul>{item.content.recommendedQuestions.map((text, i) => <li key={i}>{text}</li>)}</ul>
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
            <ul>{item.financialCalculation.assumptions.map((text, i) => <li key={i}>{text}</li>)}</ul>
          </div>}
          {item.suggestedActions?.length ? <div>
            <strong>Suggested next questions</strong>
            <ul>{item.suggestedActions.map(action => <li key={action.id}>{action.label}</li>)}</ul>
          </div> : null}
          <small>{item.content.mode === "assisted" ? "AI prioritised grounded advice" : "Deterministic explanation"}</small>
        </article>
      ))}
      <form className="kw-assistant-form" onSubmit={ask}>
        <label>What kind of help?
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
        </label>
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
        {context.housingProfileId && <label>
          <input type="checkbox" checked={includeProfileContext}
            onChange={event => setIncludeProfileContext(event.target.checked)} />
          Include this profile’s household type in the authorised assistant context. Private finances, preferences and precise destinations remain excluded.
        </label>}
        {tool === "explain_housing" && <label>
          <input type="checkbox" checked={allowAI} onChange={event => setAllowAI(event.target.checked)} />
          Allow limited AI processing to prioritise advice; your free-text question and property details are not sent to the model.
        </label>}
        <div className="flat-actions">
          <button type="submit" disabled={!userId || loadedContextKey !== contextKey || loading || !question.trim()}>
            {loading ? "Checking…" : "Ask"}
          </button>
          <button type="button" disabled={loading || loadedContextKey !== contextKey || !conversationId} onClick={() => void clearConversation()}>
            Delete conversation
          </button>
        </div>
      </form>
      {status && <p role="status">{status}</p>}
      {loadedContextKey === contextKey && conversationId && <p className="kw-caption">Private conversation · automatically deleted after 30 days of inactivity.</p>}
    </section>
  );
}
