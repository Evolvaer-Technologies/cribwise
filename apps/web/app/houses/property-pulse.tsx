"use client";

import { useEffect, useRef, useState } from "react";
import { pulseLimits, type PublicPulseStatus } from "@evolvaer/contracts";
import type { Listing } from "./catalog";
import { listingPhoto } from "./catalog";
import { pulseViewedStateAdapter } from "../pulse-viewed-state";
import { pulsePositionAdapter } from "../pulse-position";
import { supabase } from "../../lib/supabase-browser";

export const propertyPulseEnabled =
  process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW === "fixture";
export const realPropertyPulseEnabled =
  process.env.NEXT_PUBLIC_PULSE_PROPERTY_REAL === "fixture";

export type PropertyPulseAdapter = {
  forProperty(propertyKey: string, account: string | null, now?: number): PublicPulseStatus[];
  seen(propertyKey: string, account: string | null, statusIds: string[]): boolean[];
  markSeen(propertyKey: string, account: string | null, statusId: string): void;
};

export function propertyPulseAdapter(
  storage: Pick<Storage, "getItem" | "setItem">,
  clock: () => number = Date.now,
): PropertyPulseAdapter {
  function fixture(propertyKey: string, now: number) {
    const recent = new Date(now - 2 * 60 * 60 * 1000).toISOString();
    const expires = new Date(now + 5 * 24 * 60 * 60 * 1000).toISOString();
    const withdrawn = new Date(now - 30 * 60 * 1000).toISOString();
    const base = {
      listingId: propertyKey,
      propertyId: null,
      category: "General update" as const,
      detail: "Property update",
      tags: "Example property",
      publisher: {
        id: "fixture-professional",
        label: "Verified example agent",
        role: "agent" as const,
        verification: "verified" as const,
      },
      synthetic: true as const,
    };
    if (propertyKey === "oak") return [
      {
        ...base,
        id: "00000000-0000-4000-8000-000000000501",
        state: "active" as const,
        caption: "The kitchen has been refreshed. This is a temporary example update.",
        publishedAt: recent,
        expiresAt: expires,
        media: [{
          id: "sample",
          kind: "photo" as const,
          alt: "Example kitchen",
          overlay: "",
          zoom: 1,
          x: 50,
          y: 50,
        }],
      },
      {
        ...base,
        id: "00000000-0000-4000-8000-000000000502",
        category: "Viewing opportunity" as const,
        state: "active" as const,
        detail: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
        caption: "An example viewing slot is available. Confirm details independently.",
        publishedAt: withdrawn,
        expiresAt: expires,
        media: [],
      },
    ];
    if (propertyKey === "mill") return [{
      ...base,
      id: "00000000-0000-4000-8000-000000000503",
      state: "active" as const,
      category: "Future availability" as const,
      detail: new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      caption: "Example availability update. The permanent property record is unchanged.",
      publishedAt: recent,
      expiresAt: expires,
      media: [],
    }];
    return [];
  }
  function readSeen(propertyKey: string, account: string | null): string[] {
    return pulseViewedStateAdapter(account,storage).list()
      .filter(row=>row.propertyKey===propertyKey)
      .map(row=>row.statusId);
  }
  return {
    forProperty(propertyKey, _account, now = clock()) {
      return fixture(propertyKey, now).filter((status) =>
        ["active", "expired", "withdrawn", "restricted"].includes(status.state) &&
        status.expiresAt !== "" &&
        (status.state !== "active" ||
          Date.parse(status.expiresAt) > now));
    },
    seen(propertyKey, account, statusIds) {
      const seen = new Set(readSeen(propertyKey, account));
      return statusIds.map((id) => seen.has(id));
    },
    markSeen(propertyKey, account, statusId) {
      pulseViewedStateAdapter(account,storage).markSeen(propertyKey,statusId);
    },
  };
}

export function PropertyPulse({
  home,
  propertyKey,
  propertyId,
  account,
}: {
  home?: Listing;
  propertyKey: string;
  propertyId?: string;
  account: string | null;
}) {
  const [statuses, setStatuses] = useState<PublicPulseStatus[]>([]);
  const [seen, setSeen] = useState<boolean[]>([]);
  const [selected, setSelected] = useState<PublicPulseStatus>();
  const [imageFailed, setImageFailed] = useState(false);
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!propertyPulseEnabled) return;
    if (realPropertyPulseEnabled && supabase) {
      void supabase.from("cribwise_property_status_feed")
        .select("id,listing_id,property_id,category,detail,caption,tags,state,published_at,expires_at,moderation,reason")
        .eq("listing_id", propertyKey)
        .gt("expires_at", new Date().toISOString())
        .order("published_at",{ascending:false})
        .then(({data,error})=>{
          if(error){setStatuses([]);setSeen([]);return;}
          const rows=(data??[]).map(row=>({
            id:row.id,listingId:row.listing_id,propertyId:row.property_id,
            state:"active" as const,category:row.category,detail:row.detail,
            caption:row.caption,tags:row.tags,publishedAt:row.published_at,
            expiresAt:row.expires_at,publisher:{
              id:"verified-professional",label:"Verified professional",
              role:"agent" as const,verification:"verified" as const,
            },media:[],synthetic:false,
          })) as PublicPulseStatus[];
          setStatuses(rows);
          setSeen(rows.map(()=>false));
        });
      return;
    }
    let storage: Storage;
    try {
      storage = window.sessionStorage;
    } catch {
      return;
    }
    const adapter = propertyPulseAdapter(storage);
    const rows = adapter.forProperty(propertyKey, account).map((row) =>
      ({ ...row, propertyId: propertyId ?? null }));
    setStatuses(rows.filter((row) => row.state === "active"));
    setSeen(adapter.seen(propertyKey, account, rows.map((row) => row.id)));

    try {
      const saved = pulsePositionAdapter(account,storage).readProperty(propertyKey);
      if (saved) {
        const row = rows.find((item) => item.id === saved);
        if (row) setSelected(row);
      }
    } catch {}
  }, [account, propertyId, propertyKey]);

  useEffect(() => {
    if (selected) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [selected]);

  function open(status: PublicPulseStatus) {
    if(realPropertyPulseEnabled&&supabase&&status.id)
      void supabase.rpc("mark_cribwise_pulse_seen",{p_property_key:propertyId??propertyKey,p_status_id:status.id});
    try {
      const adapter = propertyPulseAdapter(window.sessionStorage);
      adapter.markSeen(propertyKey, account, status.id);
      setSeen(adapter.seen(propertyKey, account, statuses.map((row) => row.id)));
      pulsePositionAdapter(account,window.sessionStorage).saveProperty(propertyKey,status.id);
    } catch {}
    setImageFailed(false);
    setMessage("");
    setSelected(status);
  }

  function close() {
    setSelected(undefined);
  }

  async function share() {
    if (!selected) return;
    const text = `${selected.caption} · ${home?.name ?? "Property"} · Kribwise`;
    try {
      if (navigator.share) await navigator.share({ title: selected.category, text, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        setMessage("Property link copied.");
      }
    } catch {
      setMessage("Sharing was unavailable.");
    }
  }

  if (!propertyPulseEnabled) return null;

  const latest = statuses[0];
  return (
    <details className="pp-panel kw-panel pp-pulse" id="pp-pulse">
      <summary>
        <span>Active Pulse updates</span>
        <span className="pp-preview">{statuses.length ? statuses.length + " example update" + (statuses.length === 1 ? "" : "s") : "No active updates"}</span>
      </summary>
      <div className="pp-pulse-body">
        <p className="kw-caption">
          Temporary example content. It does not change the permanent property record or current rent.
        </p>
        {!statuses.length ? (
          <p>Property details remain available without an active status.</p>
        ) : (
          <>
            {latest && <p><strong>Latest:</strong> {latest.caption}</p>}
            <div className="pp-pulse-list">
              {statuses.map((status, index) => (
                <article key={status.id} data-unseen={!seen[index]}>
                  <div>
                    <strong>{status.category}</strong>
                    <small>{seen[index] ? "Seen" : "Unseen"} · Synthetic example</small>
                  </div>
                  {status.media.length > 0 && (
                    <img
                      className="pp-pulse-thumb"
                      src={listingPhoto(home?.image ?? 0)}
                      alt=""
                    />
                  )}
                  <p>{status.caption}</p>
                  <small>Ends {new Date(status.expiresAt).toLocaleString("en-GB")}</small>
                  <button type="button" onClick={() => open(status)} aria-label={"Open " + status.category}>
                    Open update
                  </button>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
      {selected && (
        <dialog ref={dialog} className="pp-pulse-dialog" aria-label="Property Pulse update"
          onCancel={close} onClose={close}>
          <button type="button" className="pp-pulse-close" onClick={close} aria-label="Close update">Close</button>
          <div className="pp-pulse-media">
            {selected.media.length ? selected.media.map((item) => item.kind === "photo" ? (
              imageFailed ? <p role="alert" key={item.id}>Media unavailable. Property details remain accessible.</p> :
                <img key={item.id} src={listingPhoto(home?.image ?? 0)} alt={item.alt}
                  onError={() => setImageFailed(true)} />
            ) : <p key={item.id} role="status">Video preview unavailable in this phase.</p>) :
              <div className="pp-pulse-empty-media" role="img" aria-label="No media for this update">No media</div>}
          </div>
          <div className="pp-pulse-copy">
            <small>Synthetic Pulse · Temporary content</small>
            <h2>{selected.category}</h2>
            <p>{selected.caption}</p>
            <p className="kw-caption">
              {selected.publisher.label} · {selected.publisher.verification} publisher verification
            </p>
            <p className="kw-caption">
              Published {new Date(selected.publishedAt).toLocaleString("en-GB")} ·
              Ends {new Date(selected.expiresAt).toLocaleString("en-GB")}
            </p>
            <div className="pp-actions">
              <button type="button" onClick={() => void share()}>Share property</button>
            </div>
            {message && <p role="status">{message}</p>}
          </div>
        </dialog>
      )}
    </details>
  );
}
