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
  const [allowAI, setAllowAI] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const contextKey = JSON.stringify([
    context.propertyId ?? null,
    context.comparisonId ?? null,
    context.groupId ?? null,
    context.topic ?? null,
  ]);

  useEffect(() => {
    setLoadedContextKey("");
    setMessages([]);
    setConversationId("");
    setQuestion("");
    setStatus("");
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
      }
      if (!session?.user.id) {
        setUserId("");
        setLoadedContextKey("");
        setMessages([]);
        setConversationId("");
      } else if (activeUser !== session.user.id) {
        activeUser = session.user.id;
        setUserId(session.user.id);
        setLoadedContextKey("");
        setMessages([]);
        setConversationId("");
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
      const { data: session, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session.session?.access_token) throw Error("Sign in again to continue.");
      const response = await fetch("/api/assistant", {
        method: "POST",
        cache: "no-store",
        headers: {
          Authorization: "Bearer " + session.session.access_token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ tool, context, question: prompt, allowAI }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw Error("The authorised housing information is unavailable.");
      const result = assistantResponse.parse(await response.json());
      const answer: AssistantMessage = { role: "assistant", content: result.answer };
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
          {item.content.supportingFacts.map((fact, factIndex) => <p key={factIndex}>
            {fact.text}
            {fact.evidenceIds.length > 0 && <small> Evidence: {fact.evidenceIds.join(", ")}</small>}
            {fact.calculationVersion && <small> Calculation version: {fact.calculationVersion}</small>}
          </p>)}
          {item.content.personalImplications.map((text, i) => <p key={`implication-${i}`}>{text}</p>)}
          {item.content.uncertainties.length > 0 && <div>
            <strong>Uncertainty</strong>
            <ul>{item.content.uncertainties.map((text, i) => <li key={i}>{text}</li>)}</ul>
          </div>}
          <strong>Questions to check</strong>
          <ul>{item.content.recommendedQuestions.map((text, i) => <li key={i}>{text}</li>)}</ul>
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
          </select>
        </label>
        <label>What would you like to understand?
          <textarea value={question} onChange={event => setQuestion(event.target.value)}
            maxLength={500} rows={3} required placeholder="Ask about costs, evidence, transport or what to check." />
        </label>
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
