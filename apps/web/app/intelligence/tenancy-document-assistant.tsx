"use client";

import {
  explainTenancyClause,
  tenancyClause,
  tenancyDocument,
  type TenancyDocument,
} from "@evolvaer/contracts";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { supabase } from "../../lib/supabase-browser";

type StoredDocument = TenancyDocument & { clauses: ReturnType<typeof tenancyClause.parse>[] };

export function TenancyDocumentAssistant({ residenceId, readOnly }: { residenceId?: string; readOnly?: boolean } = {}) {
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const activeUser = useRef("");
  const mounted = useRef(false);
  const isMounted = () => mounted.current;

  async function loadDocuments(expectedUserId?: string) {
    const client = supabase;
    if (!client) {
      setLoading(false);
      setStatus("Sign in to store a private tenancy document.");
      return;
    }
    const { data: session, error: sessionError } = await client.auth.getSession();
    if (!isMounted()) return;
    if (sessionError || !session.session?.user?.id) {
      activeUser.current = "";
      setDocuments([]);
      setToken("");
      setLoading(false);
      setStatus("Sign in to store a private tenancy document.");
      return;
    }
    const userId = session.session.user.id;
    if (expectedUserId && expectedUserId !== userId) return;
    if (activeUser.current && activeUser.current !== userId) setDocuments([]);
    activeUser.current = userId;
    setToken(session.session.access_token);
    let ids: string[] | undefined;
    if (residenceId) {
      const linked = await client.rpc("cribwise_home_documents", { p_home: residenceId, p_document: null });
      if (!isMounted() || activeUser.current !== userId) return;
      if (linked.error || !Array.isArray(linked.data)) {
        setStatus("Private home documents unavailable.");
        setDocuments([]);
        setLoading(false);
        return;
      }
      if (!linked.data.length) {
        setDocuments([]);
        setLoading(false);
        return;
      }
      ids = linked.data;
    }
    const query = client.from("cribwise_tenancy_documents")
      .select("id,filename,clauses,expires_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    const { data, error } = await (ids ? query.in("id", ids) : query);
    if (!isMounted() || activeUser.current !== userId) return;
    if (error) {
      setStatus(`Private documents are unavailable: ${error.message}`);
      setLoading(false);
      return;
    }
    const parsed = (data ?? []).flatMap(row => {
      const result = tenancyDocument.safeParse(row);
      return result.success ? [result.data as StoredDocument] : [];
    });
    setDocuments(parsed);
    setLoading(false);
  }

  useEffect(() => {
    mounted.current = true;
    if (!supabase) {
      setLoading(false);
      setStatus("Sign in to store a private tenancy document.");
      return;
    }
    void loadDocuments();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? "";
      if (nextUserId === activeUser.current) return;
      activeUser.current = nextUserId;
      setDocuments([]);
      setToken(session?.access_token ?? "");
      setStatus("");
      setLoading(Boolean(nextUserId));
      if (nextUserId) void loadDocuments(nextUserId);
      else setStatus("Sign in to store a private tenancy document.");
    });
    return () => {
      mounted.current = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name))
      return setStatus("For privacy, this tool currently accepts plain-text .txt and Markdown .md files only.");
    if (file.size > 100_000) return setStatus("Choose a text file no larger than 100 KB.");
    if (!token) return setStatus("Sign in again before uploading a document.");
    setBusy(true);
    setStatus("");
    try {
      const content = await file.text();
      const response = await fetch("/api/tenancy-documents", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ filename: file.name, content }),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw Error(response.status === 413
        ? "The document is too large." : "The document could not be uploaded.");
      const uploaded = await response.json();
      if (residenceId) {
        const linked = await supabase?.rpc("cribwise_home_documents", { p_home: residenceId, p_document: uploaded.id });
        if (!linked || linked.error) {
          await supabase?.from("cribwise_tenancy_documents").delete().eq("id", uploaded.id);
          throw Error("Could not link the document to this home.");
        }
      }
      await loadDocuments();
      setStatus("Document saved privately. It will be automatically deleted after seven days.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The document could not be uploaded.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadDocument(id: string) {
    if (!supabase || busy || !activeUser.current) return;
    const account = activeUser.current;
    setBusy(true);
    const { data, error } = await supabase.from("cribwise_tenancy_documents")
      .select("content").eq("user_id", account).eq("id", id).single();
    if (!isMounted() || activeUser.current !== account) return;
    setBusy(false);
    if (error || !data) return setStatus("This document is unavailable or expired.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([data.content], { type: "text/plain;charset=utf-8" }));
    link.download = "private-tenancy.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function removeDocument(documentId: string) {
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_tenancy_documents").delete().eq("id", documentId);
    setBusy(false);
    if (error) setStatus(`Could not delete the document: ${error.message}`);
    else {
      setDocuments(current => current.filter(document => document.id !== documentId));
      setStatus("Document deleted.");
    }
  }

  return (
    <section className="kw-contextual-assistant" aria-labelledby="tenancy-document-title">
      <h3 id="tenancy-document-title">Private tenancy document check</h3>
      {residenceId ? <>
        <ul className="vault-facts">
          <li>Private to you</li><li>.txt or .md · 100 KB max</li><li>Deleted after 7 days</li>
        </ul>
        <p>Files stay out of AI models. Check extracted text against the original.</p>
      </> : <p>Upload .txt or .md text only (up to 100 KB). Files stay private to your account, are not sent to an AI model, and are deleted after seven days. The text is untrusted and may contain errors.</p>}
      <details open={!residenceId}>
        <summary>How passage references work</summary>
        <p>Extracted passages are linked to paragraph numbers and Markdown sections. Page numbers appear only when the text contains page breaks or explicit page markers; plain text cannot establish original pagination. This identifies what the document says, not its legal effect.</p>
      </details>
      <label>Choose a tenancy document<input type="file" accept=".txt,.md,text/plain,text/markdown"
        disabled={readOnly || busy || !token} onChange={event => void upload(event)} /></label>
      {loading && <p role="status">Loading private documents…</p>}
      {!loading && !status && documents.length === 0 && <p>No private documents uploaded.</p>}
      {documents.map(document => <article className="kw-assistant-answer" key={document.id}>
        <h4>{document.filename}</h4>
        <p>Automatic deletion · {new Date(document.expires_at).toLocaleDateString()}.</p>
        {document.clauses.length === 0 && <p>No passages matched the supported clause categories. The original document is still available until it expires.</p>}
        {document.clauses.map((raw, index) => {
          const clause = tenancyClause.parse(raw);
          const explanation = explainTenancyClause(clause);
          return <details key={`${clause.paragraph}-${index}`}>
            <summary>{explanation.heading} · {explanation.sourceReference}</summary>
            <blockquote>{clause.excerpt}</blockquote>
            <p><strong>Source:</strong> {document.filename}, {explanation.sourceReference} (extracted from uploaded text).</p>
            <p>{explanation.documentStatement}</p>
            <ul><li>{explanation.questions[0]}</li></ul>
            <p>{explanation.legalNotice}</p>
          </details>;
        })}
        <button type="button" disabled={busy} onClick={() => void downloadDocument(document.id)}>Download private text</button>
        <button type="button" disabled={busy} onClick={() => void removeDocument(document.id)}>Delete document now</button>
      </article>)}
      {status && <p role="status">{status}</p>}
    </section>
  );
}
