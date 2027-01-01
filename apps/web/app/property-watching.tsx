"use client";

import { useEffect, useState } from "react";
import {
  propertyWatch,
  type PublicPulseStatus,
  type PropertyWatch,
  type PropertyWatchPreferences,
  type PropertyWatchService,
} from "@evolvaer/contracts";
import { z } from "zod";
import Link from "next/link";
import { useAccount } from "./account-session";
import { propertyPulseAdapter } from "./houses/property-pulse";
import { supabase } from "../lib/supabase-browser";

export const propertyWatchingEnabled =
  process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_PROPERTY_WATCHING_PREVIEW === "fixture";
export const realPropertyWatchingEnabled =
  process.env.NEXT_PUBLIC_PROPERTY_WATCHING_REAL === "fixture";

export const defaultWatchPreferences: PropertyWatchPreferences = {
  categories: ["price", "availability", "viewing", "pulse", "significant"],
  frequency: "daily",
  muted: false,
};

export function watchingKey(account: string | null) {
  return ["kw.property.watch.v1", process.env.NODE_ENV, account ?? "guest"].join(".");
}

export function mockWatchService(
  account: string | null,
  storage: Pick<Storage, "getItem" | "setItem">,
  clock: () => number = Date.now,
): PropertyWatchService {
  const key = watchingKey(account);
  const read = () => z.array(propertyWatch).parse(JSON.parse(storage.getItem(key) ?? "[]"));
  const write = (rows: PropertyWatch[]) => {
    storage.setItem(key, JSON.stringify(rows));
    return rows;
  };
  return {
    list() {
      try { return read(); } catch { return []; }
    },
    get(propertyKey) {
      return this.list().find((row) => row.propertyKey === propertyKey) ?? null;
    },
    watch(propertyKey, listingId, propertyId, preferences = defaultWatchPreferences) {
      const rows = this.list();
      const next: PropertyWatch = {
        propertyKey,
        propertyId,
        listingId,
        preferences,
        watchedAt: new Date(clock()).toISOString(),
      };
      return write([next, ...rows.filter((row) => row.propertyKey !== propertyKey)]);
    },
    update(propertyKey, preferences) {
      return write(this.list().map((row) => row.propertyKey === propertyKey ? { ...row, preferences } : row));
    },
    mute(propertyKey) {
      return write(this.list().map((row) =>
        row.propertyKey === propertyKey
          ? { ...row, preferences: { ...row.preferences, muted: true } }
          : row));
    },
    unwatch(propertyKey) {
      return write(this.list().filter((row) => row.propertyKey !== propertyKey));
    },
  };
}

export function usePropertyWatching(account: string | null, propertyKey: string, listingId?: string) {
  const [watch, setWatch] = useState<PropertyWatch | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!propertyWatchingEnabled) return;
    if (realPropertyWatchingEnabled && supabase) {
      void supabase.rpc("cribwise_property_watch", { p_listing_id: listingId ?? propertyKey }).then(({data,error})=>{
        if (error || !data) { setWatch(null); if(error)setError("Watching unavailable."); return; }
        setWatch(propertyWatch.parse({
          propertyKey,
          propertyId:data.propertyId ?? null,
          listingId:data.listingId,
          preferences:{categories:data.categories,frequency:data.frequency,muted:data.muted},
          watchedAt:new Date().toISOString(),
        }));
      });
      return;
    }
    try {
      setWatch(mockWatchService(account, sessionStorage).get(propertyKey));
    } catch {
      setWatch(null);
      setError("Watching unavailable. Property details remain accessible.");
    }
  }, [account, propertyKey]);

  function save(
    listingId: string,
    propertyId: string | null,
    preferences: PropertyWatchPreferences = defaultWatchPreferences,
  ) {
    setError("");
    if (realPropertyWatchingEnabled && supabase) {
      void supabase.rpc("save_cribwise_property_watch",{
        p_listing_id:listingId,
        p_property_id:propertyId,
        p_idempotency_key:crypto.randomUUID(),
        p_preferences:preferences,
      }).then(({data,error})=>{
        if(error||!data){setError("Could not update watching. Please retry.");return;}
        setWatch(propertyWatch.parse({
          propertyKey,
          propertyId:data.propertyId??null,
          listingId:data.listingId,
          preferences:{categories:data.categories,frequency:data.frequency,muted:data.muted},
          watchedAt:new Date().toISOString(),
        }));
      });
      return;
    }
    try {
      const next = mockWatchService(account, sessionStorage).watch(propertyKey, listingId, propertyId, preferences);
      setWatch(next.find((row) => row.propertyKey === propertyKey) ?? null);
    } catch {
      setError("Could not update watching. Your saved property was not changed.");
    }
  }

  function update(preferences: PropertyWatchPreferences) {
    setError("");
    if (realPropertyWatchingEnabled && supabase && watch) {
      void supabase.rpc("save_cribwise_property_watch",{
        p_listing_id:watch.listingId,
        p_property_id:watch.propertyId,
        p_idempotency_key:crypto.randomUUID(),
        p_preferences:preferences,
      }).then(({data,error})=>{
        if(error||!data){setError("Could not save watching preferences. Please retry.");return;}
        setWatch({...watch,preferences});
      });
      return;
    }
    try {
      const next = mockWatchService(account, sessionStorage).update(propertyKey, preferences);
      setWatch(next.find((row) => row.propertyKey === propertyKey) ?? null);
    } catch {
      setError("Could not save watching preferences. Please retry.");
    }
  }

  function mute() {
    setError("");
    if(realPropertyWatchingEnabled&&supabase&&watch) {
      void supabase.rpc("save_cribwise_property_watch",{
        p_listing_id:watch.listingId,p_property_id:watch.propertyId,
        p_idempotency_key:crypto.randomUUID(),
        p_preferences:{...watch.preferences,muted:true},
      }).then(({error})=>{
        if(error)setError("Could not mute watching. Please retry.");else setWatch({...watch,preferences:{...watch.preferences,muted:true}});
      });
      return;
    }
    try {
      const next = mockWatchService(account, sessionStorage).mute(propertyKey);
      setWatch(next.find((row) => row.propertyKey === propertyKey) ?? null);
    } catch {
      setError("Could not mute watching. Please retry.");
    }
  }

  function unwatch() {
    setError("");
    if(realPropertyWatchingEnabled&&supabase&&watch) {
      void supabase.rpc("cribwise_unwatch_property",{p_listing_id:watch.listingId}).then(({error})=>{
        if(error)setError("Could not unwatch this property. Please retry.");else setWatch(null);
      });
      return;
    }
    try {
      mockWatchService(account, sessionStorage).unwatch(propertyKey);
      setWatch(null);
    } catch {
      setError("Could not unwatch this property. Please retry.");
    }
  }
  return { watch, error, save, update, mute, unwatch };
}

export function PropertyWatchControls({
  account,
  propertyKey,
  listingId,
  propertyId,
}: {
  account: string | null;
  propertyKey: string;
  listingId: string;
  propertyId: string | null;
}) {
  const watching = usePropertyWatching(account, propertyKey, listingId);
  if (!propertyWatchingEnabled) return null;
  const prefs = watching.watch?.preferences ?? defaultWatchPreferences;

  function patch(change: Partial<PropertyWatchPreferences>) {
    watching.update({ ...prefs, ...change });
  }
  return (
    <section className="pp-watch" aria-label="Property watching">
      {watching.watch ? (
        <>
          <strong>Watching this property</strong>
          <label>Notification frequency
            <select value={prefs.frequency}
              onChange={(event) => patch({ frequency: event.target.value as PropertyWatchPreferences["frequency"] })}>
              <option value="immediate">Immediate preview</option>
              <option value="daily">Daily preview</option>
              <option value="weekly">Weekly preview</option>
            </select>
          </label>
          <div className="pp-watch-categories" role="group" aria-label="Property update preferences">
            {(["price", "availability", "viewing", "pulse", "significant"] as const).map((category) =>
              <label key={category}>
                <input type="checkbox" checked={prefs.categories.includes(category)}
                  onChange={(event) => patch({
                    categories: event.target.checked
                      ? [...prefs.categories, category]
                      : prefs.categories.filter((item) => item !== category),
                  })} />
                {{ price: "Price", availability: "Availability", viewing: "Viewings", pulse: "Pulse", significant: "Significant changes" }[category]}
              </label>)}
          </div>
          <div className="pp-actions">
            <button type="button" onClick={() => prefs.muted ? patch({ muted: false }) : watching.mute()}>
              {prefs.muted ? "Resume" : "Mute"}
            </button>
            <button type="button" onClick={watching.unwatch}>Unwatch</button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => watching.save(listingId, propertyId)}>
          Watch this property
        </button>
      )}
      {watching.error && <p role="alert">{watching.error}</p>}
      {watching.watch?.preferences.muted && <p role="status">Watching is muted. Preferences are retained.</p>}
    </section>
  );
}

export function PropertyWatchPreview() {
  const { profile } = useAccount();
  const [updates, setUpdates] = useState<Array<{ id: string; title: string; summary: string; href: string; read: boolean }>>([]);
  useEffect(() => {
    if (!propertyWatchingEnabled) return;
    try {
      const account = profile?.userId ?? null;
      const watches = mockWatchService(account, sessionStorage).list();
      const pulse = propertyPulseAdapter(sessionStorage);
      const seenKey = ["kw.property.watch.preview.read.v1", process.env.NODE_ENV, account ?? "guest"].join(".");
      let read: string[] = [];
      try { read = JSON.parse(sessionStorage.getItem(seenKey) ?? "[]"); } catch {}
      const rows = watches.flatMap((watch) =>
        pulse.forProperty(watch.propertyKey, account)
          .filter((status) => status.state === "active")
          .filter((status) => watch.preferences.categories.includes(
            status.category === "Price reduction" ? "price"
              : status.category === "Viewing opportunity" ? "viewing"
                : status.category === "Future availability" ? "availability"
                  : "pulse",
          ))
          .filter((status) => !watch.preferences.muted)
          .map((status) => ({
            id: status.id,
            title: status.category,
            summary: status.caption,
            href: watch.propertyId ? `/houses/${watch.listingId}` : `/houses/demo-${watch.propertyKey}`,
            read: read.includes(status.id),
          })),
      );
      setUpdates(rows);
    } catch {
      setUpdates([]);
    }
  }, [profile?.userId]);
  if (!propertyWatchingEnabled) return null;
  function markRead(id: string) {
    const account = profile?.userId ?? null;
    const key = ["kw.property.watch.preview.read.v1", process.env.NODE_ENV, account ?? "guest"].join(".");
    try {
      const read: string[] = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      sessionStorage.setItem(key, JSON.stringify([...new Set([...read, id])]));
    } catch {}
    setUpdates((current) => current.map((row) => row.id === id ? { ...row, read: true } : row));
  }
  return (
    <section className="property-watch-preview" aria-label="Watching preview">
      <details>
        <summary>Property watching preview</summary>
        <p className="kw-caption">Isolated preview only. No push or email delivery is enabled.</p>
        {updates.length ? updates.map((update) => (
          <article key={update.id} data-read={update.read}>
            <strong>{update.title}</strong>
            <p>{update.summary}</p>
            <div className="pp-actions">
              <Link href={update.href}>Open property</Link>
              {!update.read && <button type="button" onClick={() => markRead(update.id)}>Mark read</button>}
            </div>
          </article>
        )) : <p>No preview updates. Watch a property to create a local fixture update.</p>}
      </details>
    </section>
  );
}

export function PropertyChangePreview({
  propertyKey,
  title = "Property",
}: {
  propertyKey: string;
  title?: string;
}) {
  if (!propertyWatchingEnabled) return null;
  let statuses: PublicPulseStatus[] = [];
  try {
    statuses = propertyPulseAdapter(sessionStorage).forProperty(propertyKey, null)
      .filter((status) => status.state === "active");
  } catch {}
  if (!statuses.length) return null;
  return (
    <section className="property-change-preview" aria-label={`${title} change preview`}>
      <strong>Current property change preview</strong>
      {statuses.map((status) => <p key={status.id}>{status.category} · {status.caption}</p>)}
      <small>Recalculate from current assumptions only. Existing votes and saved snapshots remain unchanged.</small>
    </section>
  );
}
