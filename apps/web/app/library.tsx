"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useDraft } from "./create/draft";
import { supabase } from "../lib/supabase-browser";
import { normalizeLocalComparisons, type LocalComparison } from "../lib/local-comparisons";

import { publishedId } from "../lib/data-origin";

type Mark = "house" | "tray";
type Row = { kind: Mark | "comparison"; item_id: string; payload: unknown };
type Library = { comparisons: LocalComparison[]; house: string[]; tray: string[] };
const empty: Library = { comparisons: [], house: [], tray: [] };

async function load(owner: string): Promise<Library> {
  if (!supabase) throw new Error("Sign in required");
  const records: Row[] = [];
  for (;;) {
    const { data, error } = await supabase.from("cribwise_library")
      .select("kind,item_id,payload").eq("user_id", owner)
      .order("updated_at", { ascending: false }).order("kind").order("item_id")
      .range(records.length, records.length + 499);
    if (error) throw error;
    records.push(...data);
    if (data.length < 500) break;
  }
  const keys = (kind: Mark) => records.filter(r => r.kind === kind && publishedId(r.item_id)).map(r => r.item_id);
  const drafts = records.filter(r => r.kind === "comparison");
  const comparisons = normalizeLocalComparisons(drafts.map(r => r.payload));
  if (comparisons.length !== drafts.length) throw new Error("Some comparisons could not be read");
  return { comparisons, house: keys("house"), tray: keys("tray") };
}

function useLibraryState(owner: string | null | undefined) {
  const work = useDraft(owner);
  const [items, setItems] = useState(empty);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    if (owner === undefined) return;
    let active = true;
    setFailed(false);
    if (owner === null) setReady(true);
    else load(owner).then(result => {
      if (active) { setItems(result); setReady(true); }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [owner, attempt]);

  useEffect(() => {
    // A page restored from the back-forward cache may contain a previous session.
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function write(kind: Row["kind"], ids: string[], remove: boolean, payloads: LocalComparison[] = []) {
    if (kind === "comparison" && !remove) {
      const normalized = normalizeLocalComparisons(payloads);
      if (payloads.some(item => item.origin !== "user_private") || normalized.length !== ids.length) {
        throw new Error("Only personal comparisons can be saved.");
      }
      payloads = normalized;
    }
    if (!ready || writing.current) throw new Error("Please wait and try again.");
    writing.current = true;
    setBusy(true);
    try {
      if (owner) {
        if (!supabase) throw new Error("Sign in required");
        for (const [index, itemId] of ids.entries()) {
          const result = remove
            ? await supabase.rpc("remove_cribwise_library_item", { p_kind: kind, p_item_id: itemId })
            : await supabase.rpc("save_cribwise_library_item", {
                p_kind: kind,
                p_item_id: itemId,
                p_payload: payloads[index] ?? {},
                p_idempotency_key: crypto.randomUUID(),
              });
          if (result.error) throw new Error("Couldn’t update your account. Please try again.");
        }
      }
      setItems(current => {
        if (kind === "comparison") return {
          ...current, comparisons: [...payloads, ...current.comparisons.filter(c => !ids.includes(c.id))],
        };
        const rest = current[kind].filter(id => !ids.includes(id));
        return { ...current, [kind]: remove ? rest : [...rest, ...ids] };
      });
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function forExport() {
    if (!owner || !ready || !supabase) throw new Error("Sign in to export.");
    const { data, error } = await supabase.auth.getUser();
    if (error || data.user?.id !== owner) throw new Error("Sign in again to export.");
    return (await load(owner)).comparisons;
  }

  return {
    ...items, work, ready, busy, failed, signedIn: !!owner, forExport,
    save: (item: LocalComparison) => write("comparison", [item.id], false, [item]),
    remove: (id: string) => write("comparison", [id], true),
    restore: (items: LocalComparison[]) => {
      const copies = items.map(item => ({ ...item, id: crypto.randomUUID(), createdAt: new Date().toISOString() }));
      return write("comparison", copies.map(item => item.id), false, copies);
    },
    toggle: async (kind: Mark, listing: { id: string; origin?: string }) => {
      if ((kind !== "house" && kind !== "tray") || listing.origin !== "published_listing" || !publishedId(listing.id)) {
        throw new Error("Only published listings can be saved.");
      }
      await write(kind, [listing.id], items[kind].includes(listing.id));
    },
    clearTray: () => write("tray", items.tray, true),
    retry: () => retry(n => n + 1),
  };
}

const Context = createContext<ReturnType<typeof useLibraryState> | null>(null);

export function LibraryProvider({ owner, children }: { owner: string | null | undefined; children: ReactNode }) {
  const library = useLibraryState(owner);
  return <Context.Provider value={library}>
    {library.failed && <div className="shell" role="alert">Couldn’t load your account library. Saving is paused.{" "}
      <button type="button" onClick={library.retry}>Retry</button>
    </div>}
    {children}
  </Context.Provider>;
}

export function useLibrary() {
  const value = useContext(Context);
  if (!value) throw new Error("Library unavailable");
  return value;
}
