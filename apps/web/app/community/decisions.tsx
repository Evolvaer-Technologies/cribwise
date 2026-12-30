"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase-browser";
import { communityRepository } from "@/lib/community";
import { useAccount } from "../account-session";

type Notice = {
  id: string; category: string; resolution: string; resolved_at: string;
  appeal: string | null; decision: string | null; can_appeal: boolean;
};

export function Decisions() {
  const user = useAccount().profile?.userId;
  return user && supabase ? <Notices key={user} user={user} /> : null;
}

function Notices({ user }: { user: string }) {
  const [version, refresh] = useState(0);
  const [items, setItems] = useState<Notice[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (supabase) void Promise.resolve(supabase.rpc("cribwise_contributor_notices")).then(result => {
      if (result.error || !Array.isArray(result.data)) throw Error();
      if (active) setItems(result.data);
    }).catch(() => {
      if (active) {
        setItems([]);
        setFailed(true);
      }
    });
    return () => { active = false; };
  }, [version]);
  if (failed) return <p role="alert">Moderation notices unavailable. <button onClick={() => {
    setFailed(false);
    refresh(v => v + 1);
  }}>Retry</button></p>;
  if (!items.length) return null;
  return <details className="moderation-notices">
    <summary>Moderation notices ({items.length})</summary>
    {items.map(item => <article key={item.id}>
      <h3>{item.category.replaceAll("_", " ")} · {item.resolved_at.slice(0, 10)}</h3>
      <p>Restriction reason · {item.resolution}</p>
      {item.appeal && <p className="appeal-state" role="status">Appeal {item.appeal}{item.decision && " · " + item.decision}</p>}
      {item.can_appeal && !item.appeal && <Appeal user={user} id={item.id} refresh={() => refresh(v => v + 1)} />}
    </article>)}
  </details>;
}

function Appeal({ user, id, refresh }: { user: string; id: string; refresh: () => void }) {
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const submitted = useRef(false);
  return <form onSubmit={async event => {
    event.preventDefault();
    if (!supabase || submitted.current || !reason.trim()) return;
    submitted.current = true;
    setMessage("Submitting appeal…");
    try {
      await communityRepository(supabase, user).write({ op: "appeal", reportId: id, reason: reason.trim() });
      setReason("");
      setMessage("Appeal submitted.");
      refresh();
    } catch {
      setMessage("Appeal unconfirmed. Refresh before retrying.");
    }
  }}>
    <label>Why should this decision be reconsidered?
      <textarea required rows={3} maxLength={600} value={reason} disabled={!!message}
        onChange={event => setReason(event.target.value)} />
    </label>
    <button className="button" disabled={!!message || !reason.trim()}>Request independent review</button>
    <p role="status">{message}</p>
  </form>;
}
