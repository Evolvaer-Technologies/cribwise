"use client";

import { createPortal } from "react-dom";
import "./property-pulse.css";
import { useEffect, useRef, useState } from "react";
import { type PublicPulseStatus } from "@evolvaer/contracts";
import type { Listing } from "./catalog";
import { PulseHomeStatus } from "../pulse-home-status";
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

export const sampleCardPulseEnabled = propertyPulseEnabled && !realPropertyPulseEnabled;

export function CardPulse({home,account,onViewed}:{
  home:Listing; account:string|null; onViewed?:(remaining:number)=>void;
}) {
  if(!sampleCardPulseEnabled || home.origin!=="demo") return null;
  return <PropertyPulse key={JSON.stringify([account,home.id])} home={home} propertyKey={home.id}
    account={account} compact onViewed={onViewed}/>;
}

export function PropertyPulse({
  home,
  propertyKey,
  propertyId,
  account,
  compact=false,
  onViewed,
}: {
  compact?:boolean;
  onViewed?:(remaining:number)=>void;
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
    setSelected(undefined);
    setStatuses([]);
    setSeen([]);
    if (realPropertyPulseEnabled) {
      if (!supabase) return;
      let cancelled = false;
      void supabase.from("cribwise_property_status_feed")
        .select("id,listing_id,property_id,category,detail,caption,tags,state,published_at,expires_at,moderation,reason")
        .eq("listing_id", propertyKey)
        .gt("expires_at", new Date().toISOString())
        .order("published_at",{ascending:false})
        .then(({data,error})=>{
          if(cancelled)return;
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
      return () => { cancelled = true; };
    }
    if(home?.origin !== "demo") return;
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

    if(compact) return;
    try {
      const saved = pulsePositionAdapter(account,storage).readProperty(propertyKey);
      if (saved) {
        const row = rows.find((item) => item.id === saved);
        if (row) setSelected(row);
      }
    } catch {}
  }, [account, propertyId, propertyKey, home?.origin, compact]);

  useEffect(() => {
    if (selected) {
      if(!dialog.current?.open) dialog.current?.showModal();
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
      if(!compact) pulsePositionAdapter(account,window.sessionStorage).saveProperty(propertyKey,status.id);
    } catch {}
    setImageFailed(false);
    setMessage("");
    setSelected(status);
  }

  function close() {
    try { if(!compact) pulsePositionAdapter(account,window.sessionStorage).clearProperty(propertyKey); } catch {}
    dialog.current?.close();
    setSelected(undefined);
    onViewed?.(remaining);
  }

  async function share() {
    if (!selected) return;
    const url=compact ? new URL("/houses/demo-"+encodeURIComponent(propertyKey),location.origin).href : location.href;
    const text = `${selected.caption} · ${home?.name ?? "Property"} · Kribwise`;
    try {
      if (navigator.share) await navigator.share({ title: selected.category, text, url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage("Property link copied.");
      }
    } catch {
      setMessage("Sharing was unavailable.");
    }
  }

  if (!propertyPulseEnabled) return null;

  const index = statuses.findIndex(row=>row.id===selected?.id);
  function step(delta:number) {
    if(statuses.length>1) open(statuses[(index+delta+statuses.length)%statuses.length]);
  }
  const photo = home?.origin==="demo" ? listingPhoto(home.image) : undefined;
  const remaining=statuses.filter((_,i)=>!seen[i]).length;
  if(compact&&!statuses.length)return null;
  return <>
    {compact ? <button type="button" className="card-pulse" aria-haspopup="dialog"
      aria-label={`Pulse · ${home?.name} · ${remaining?remaining+" unseen":"Viewed"}`}
      onClick={()=>open(statuses.find((_,i)=>!seen[i])??statuses[0])}>
      <PulseHomeStatus imageUrl={photo} size="compact" statusSegments={statuses.map((_,i)=>!!seen[i])}/>
      <span>Pulse <small>{remaining?remaining+" new":"Viewed"}</small></span>
    </button> :
    <details className="pp-panel kw-panel pp-pulse" id="pp-pulse">
      <summary>
        <span>Active Pulse updates</span>
        <span className="pp-preview">{statuses.length ? statuses.length + (statuses[0].synthetic?" example update":" update") + (statuses.length === 1 ? "" : "s") : "No active updates"}</span>
      </summary>
      <div className="pp-pulse-body">
        <p className="kw-caption">
          {statuses[0]?.synthetic?"Temporary example content. ":""}Updates leave the property record and rent unchanged.
        </p>
        {!statuses.length ? (
          <p>Property details remain available without an active status.</p>
        ) : (
          <>
            <div className="pp-pulse-list pulse-home-grid">
              {statuses.map((status, i) => (
                <button type="button" key={status.id} onClick={()=>open(status)}
                  aria-label={"Open "+status.category} aria-description={seen[i]?"Viewed":"Unseen"}>
                  <PulseHomeStatus imageUrl={status.synthetic?photo:undefined} viewedStatusCount={seen[i]?1:0}/>
                  <strong>{status.category}</strong>
                  <small>{seen[i]?"Viewed":"Unseen"}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </details>}
      {selected && createPortal(
        <dialog ref={dialog} className="pp-pulse-dialog" aria-label="Property Pulse update"
          onCancel={event=>{event.preventDefault();close();}}
          onKeyDown={event=>{
            if(event.key==="ArrowLeft")step(-1);
            if(event.key==="ArrowRight")step(1);
          }}>
          <button type="button" className="pp-pulse-close" onClick={close} aria-label="Close update">Close</button>
          <div className="pp-pulse-media">
            {selected.synthetic && photo && !imageFailed
              ? <img src={photo} alt={home?.name+" example property"} onError={()=>setImageFailed(true)}/>
              : <p role="status">Property photo unavailable</p>}
          </div>
          <div className="pp-pulse-copy">
            {statuses.length>1&&<div className="pp-actions">
              <button type="button" onClick={()=>step(-1)}>Previous</button>
              <span aria-live="polite">{index+1} / {statuses.length}</span>
              <button type="button" onClick={()=>step(1)}>Next</button>
            </div>}
            <small className="pp-badge">{selected.synthetic?"Synthetic Pulse":"Pulse"} · Temporary content</small>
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
        </dialog>, document.body
      )}
  </>;
}
