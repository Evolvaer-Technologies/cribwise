"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  housingIntent,
  type HousingIntent,
  type PulseDiscoveryFeedback,
  type PulseDiscoveryFilter,
  type PulsePropertyGroup,
  type PublicPulseStatus,
} from "@evolvaer/contracts";
import { catalog, listingPhoto, type Listing } from "./houses/catalog";
import { useAccount } from "./account-session";
import { useExperience } from "./account/role";
import { useLibrary } from "./library";
import { useFlatDemo } from "./flat-demo";
import "./pulse-discovery.css";

export const pulseDiscoveryEnabled =
  process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_PULSE_DISCOVERY === "fixture";

export type PulseDiscoveryAdapter = {
  groups(account:string|null,filter:PulseDiscoveryFilter,intentionId:string,limit:number):PulsePropertyGroup[];
  markSeen(account:string|null,propertyKey:string,statusId:string):void;
  hide(account:string|null,propertyKey:string):void;
  feedback(account:string|null,propertyKey:string,statusId:string|undefined,reason:PulseDiscoveryFeedback):void;
  report(account:string|null,propertyKey:string,statusId:string,reason:string):void;
};

const seenKey = (account:string|null) => ["kw.pulse.discovery.seen.v1", process.env.NODE_ENV, account??"guest"].join(".");
const hiddenKey = (account:string|null) => ["kw.pulse.discovery.hidden.v1", process.env.NODE_ENV, account??"guest"].join(".");
const feedbackKey = (account:string|null) => ["kw.pulse.discovery.feedback.v1", process.env.NODE_ENV, account??"guest"].join(".");
const positionKey = (account:string|null) => ["kw.pulse.discovery.position.v1", process.env.NODE_ENV, account??"guest"].join(".");

function readIntentions(account:string|null):HousingIntent[] {
  if (!account || typeof window==="undefined") return [];
  try {
    return z.array(housingIntent).parse(JSON.parse(sessionStorage.getItem(
      ["kw.intents.v1",process.env.NODE_ENV,account].join("."),
    )??"[]"));
  } catch {
    return [];
  }
}

function readStringArray(storage:Storage,key:string):string[] {
  try {
    const value=JSON.parse(storage.getItem(key)??"[]");
    return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];
  } catch {
    return [];
  }
}

export function pulseDiscoveryAdapter(storage:Storage,clock:()=>number=Date.now):PulseDiscoveryAdapter {
  const now=clock();
  function statusesFor(home:Listing):PublicPulseStatus[] {
    const published=new Date(now-90*60*1000).toISOString();
    const expires=new Date(now+5*86400000).toISOString();
    const base={
      listingId:home.id,propertyId:null,synthetic:true as const,
      publishedAt:published,expiresAt:expires,
      publisher:{id:"fixture-professional",label:"Verified example agent",role:"agent" as const,verification:"verified" as const},
    };
    if (home.id==="oak") return [
      {...base,id:"00000000-0000-4000-8000-000000000601",state:"active",
        category:"Property walkthrough",detail:"Kitchen and living room",caption:"A refreshed kitchen and living room are ready for a viewing.",
        tags:"Kitchen · Example",media:[{id:"sample-walkthrough",kind:"photo",alt:"Example kitchen",overlay:"",zoom:1,x:50,y:50}]},
      {...base,id:"00000000-0000-4000-8000-000000000602",state:"active",
        category:"Viewing opportunity",detail:new Date(now+2*86400000).toISOString(),caption:"An example viewing slot is available.",
        tags:"Viewing · Example",media:[]},
    ];
    if (home.id==="mill") return [
      {...base,id:"00000000-0000-4000-8000-000000000603",state:"active",
        category:"Price reduction",detail:"140",caption:"Example rent reduced by £5 per week.",
        tags:"Rent · Example",media:[{id:"sample-price",kind:"photo",alt:"Example home exterior",overlay:"£5 less per week",zoom:1,x:50,y:50}]},
    ];
    if (home.id==="maple") return [
      {...base,id:"00000000-0000-4000-8000-000000000604",state:"active",
        category:"New availability",detail:new Date(now+7*86400000).toISOString().slice(0,10),caption:"An example room is available.",
        tags:"Availability · Example",media:[]},
    ];
    if (home.id==="quay") return [
      {...base,id:"00000000-0000-4000-8000-000000000605",state:"active",
        category:"Future availability",detail:new Date(now+14*86400000).toISOString().slice(0,10),caption:"Example future availability confirmed.",
        tags:"Future · Example",media:[]},
    ];
    return [];
  }

  function strictMatch(home:Listing,intentions:HousingIntent[]) {
    const active=intentions.filter(row=>row.state==="active");
    if (!active.length) return {matches:true,explanation:{
      intentionId:null,intentionName:null,matched:["Public discovery"],preferred:[],unmatched:[],
      unknown:["Housing intention not selected"],budget:"unknown" as const,
      location:"unknown" as const,availability:"unknown" as const,commute:"unknown" as const,
    }};
    for (const intention of active) {
      const strict:string[]=[]; const unknown:string[]=[];
      if (intention.location.primary) {
        const area=intention.location.primary.toLowerCase();
        if (![home.area,intention.location.alternatives.join(" ")].join(" ").toLowerCase().includes(area))
          strict.push("Location");
      }
      const rent=intention.budget.rentMinor;
      if (intention.budget.limit==="Strict" && rent!==null) {
        const weekly=Math.round(rent/100/4.333);
        if (home.rent>weekly) strict.push("Weekly budget");
      }
      const bedrooms=intention.requirements.bedrooms;
      if (bedrooms?.priority==="Required" && !/^([1-9]|1[0-2])$/.test(bedrooms.value))
        unknown.push("Bedroom requirement");
      else if (bedrooms?.priority==="Required" && home.beds<Number(bedrooms.value))
        strict.push("Bedrooms");
      for (const field of ["garden","bills_included","furnished","parking","step_free_access","pets_allowed"] as const) {
        const item=intention.requirements[field];
        if (item?.priority==="Required") {
          if (field==="garden") {
            if (item.value==="Yes" && !home.garden) strict.push("Garden");
          } else unknown.push(field.replaceAll("_"," "));
        }
      }
      if (!strict.length) {
        const budget: "unknown"|"suitable"|"over" = rent===null ? "unknown" :
          intention.budget.limit==="Strict" && home.rent>Math.round(rent/100/4.333) ? "over":"suitable";
        const location: "unknown"|"suitable"|"unmatched" = intention.location.primary ?
          ([home.area,intention.location.alternatives.join(" ")].join(" ").toLowerCase()
            .includes(intention.location.primary.toLowerCase())?"suitable":"unmatched"):"unknown";
        const availability:"unknown"|"suitable"|"unavailable"="suitable";
        const commute:"available"|"unknown"|"unavailable"=intention.location.destination?"unknown":"unavailable";
        return {matches:true,explanation:{
          intentionId:intention.id,intentionName:intention.name||"Housing intention",
          matched:[intention.location.primary ? "Location":"Public property",bedrooms?.priority==="Required"?`${bedrooms.value}+ bedrooms`: "Bedroom preference optional"].filter(Boolean),
          preferred:intention.requirements.garden?.priority==="Preferred"?["Garden"]:[],
          unmatched:[],unknown,budget,location,availability,commute,
        }};
      }
    }
    return {matches:false,explanation:null};
  }

  function groups(account:string|null,filter:PulseDiscoveryFilter,intentionId:string,limit:number) {
    const intentions=readIntentions(account).filter(row=>row.id===intentionId||intentionId==="");
    const hidden=new Set(readStringArray(storage,hiddenKey(account)));
    const seen=readStringArray(storage,seenKey(account));
    const groups:PulsePropertyGroup[]=[];
    for (const home of catalog) {
      if (hidden.has(home.id)) continue;
      const statuses=statusesFor(home).filter(row=>row.state==="active" && Date.parse(row.expiresAt)>now);
      if (!statuses.length) continue;
      if (filter==="price" && !statuses.some(row=>row.category==="Price reduction")) continue;
      if (filter==="availability" && !statuses.some(row=>["New availability","Future availability"].includes(row.category))) continue;
      if (filter==="viewing" && !statuses.some(row=>row.category==="Viewing opportunity")) continue;
      if (filter==="saved") {
        const saved=readStringArray(storage,"kw.library.saved.fixture");
        if (!saved.includes(home.id)) continue;
      }
      const match=intentionId==="all" ? strictMatch(home,[]) : strictMatch(home,intentions);
      if (!match.matches) continue;
      const newest=statuses.reduce((latest,row)=>Date.parse(row.publishedAt)>Date.parse(latest.publishedAt)?row:latest);
      groups.push({
        propertyKey:home.id,propertyId:null,listingId:home.id,statuses,
        explanation:match.explanation!,unseen:statuses.filter(row=>!seen.includes(row.id)).length,
        updatedAt:newest.publishedAt,
      });
    }
    return groups
      .sort((a,b)=>b.unseen-a.unseen||Date.parse(b.updatedAt)-Date.parse(a.updatedAt))
      .slice(0,Math.max(1,limit));
  }
  function write(key:string,value:string[]) {
    try { storage.setItem(key,JSON.stringify(value)); } catch { /* Feed state remains view-only on storage failure. */ }
  }
  return {
    groups,
    markSeen(account,propertyKey,statusId) {
      const seen=readStringArray(storage,seenKey(account));
      if (!seen.includes(statusId)) write(seenKey(account),[...seen,statusId]);
      try { storage.setItem(positionKey(account),JSON.stringify({propertyKey,statusId})); } catch {}
    },
    hide(account,propertyKey) {
      const hidden=readStringArray(storage,hiddenKey(account));
      if (!hidden.includes(propertyKey)) write(hiddenKey(account),[...hidden,propertyKey]);
    },
    feedback(account,propertyKey,statusId,reason) {
      const rows=readStringArray(storage,feedbackKey(account));
      write(feedbackKey(account),[...rows,JSON.stringify({propertyKey,statusId,reason,at:now})]);
    },
    report(account,propertyKey,statusId,reason) {
      const rows=readStringArray(storage,feedbackKey(account));
      write(feedbackKey(account),[...rows,JSON.stringify({kind:"moderation",propertyKey,statusId,reason,at:now})]);
    },
  };
}

function statusMedia(status:PublicPulseStatus) {
  const item=status.media[0];
  if (!item) return null;
  if (item.kind==="photo") return listingPhoto(catalog.find(home=>home.id===status.listingId)?.image??0);
  return null;
}

export function PulseDiscoveryFeed({ carousel=false }: { carousel?:boolean }) {
  const { profile }=useAccount();
  const role=useExperience();
  const account=profile?.userId??null;
  const demo=useFlatDemo();
  const library=useLibrary();
  const [filter,setFilter]=useState<PulseDiscoveryFilter>("for-you");
  const [intentions,setIntentions]=useState<HousingIntent[]>([]);
  const [intentionId,setIntentionId]=useState("");
  const [groups,setGroups]=useState<PulsePropertyGroup[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [offline,setOffline]=useState(false);
  const [limit,setLimit]=useState(carousel?6:12);
  const [selected,setSelected]=useState<PulsePropertyGroup>();
  const [statusIndex,setStatusIndex]=useState(0);
  const [message,setMessage]=useState("");
  const [feedback,setFeedback]=useState<PulseDiscoveryFeedback>("already_seen");
  const [reportReason,setReportReason]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    setOffline(!navigator.onLine);
    const sync=()=>setOffline(!navigator.onLine);
    window.addEventListener("online",sync);window.addEventListener("offline",sync);
    setIntentions(readIntentions(account).filter(row=>["active","paused"].includes(row.state)));
    setLoaded(false);
    const timer=window.setTimeout(()=>{
      setGroups(pulseDiscoveryAdapter(sessionStorage).groups(account,filter,intentionId==="all"? "all":intentionId,limit));
      setLoaded(true);
    },carousel?100:250);
    return ()=>{
      window.removeEventListener("online",sync);window.removeEventListener("offline",sync);
      window.clearTimeout(timer);
    };
  },[account,filter,intentionId,limit,carousel]);

  useEffect(()=>{
    if (selected) dialog.current?.showModal();
    else dialog.current?.close();
  },[selected]);

  if(!pulseDiscoveryEnabled) return null;
  if(role==="pending") return <p role="status">Checking your Pulse discovery…</p>;

  function open(group:PulsePropertyGroup,index=0) {
    setStatusIndex(index);
    setSelected(group);
    setMessage("");
    try { pulseDiscoveryAdapter(sessionStorage).markSeen(account,group.propertyKey,group.statuses[index].id); } catch {}
  }
  function close() {
    try { sessionStorage.setItem("kw.pulse.discovery.feed-position",JSON.stringify({scroll:window.scrollY,propertyKey:selected?.propertyKey,statusId:selected?.statuses[statusIndex].id})); } catch {}
    setSelected(undefined);
  }
  function step(delta:number) {
    if (!selected) return;
    const next=(statusIndex+delta+selected.statuses.length)%selected.statuses.length;
    setStatusIndex(next);
    try { pulseDiscoveryAdapter(sessionStorage).markSeen(account,selected.propertyKey,selected.statuses[next].id); } catch {}
  }
  function toggleLibrary(home:Listing,kind:"house"|"tray") {
    setMessage("");
    if (home.origin==="demo") {
      demo.toggle(kind,home.id);
      if (kind==="house") {
        const key="kw.library.saved.fixture";
        try {
          const saved=readStringArray(sessionStorage,key);
          const next=saved.includes(home.id)?saved.filter(id=>id!==home.id):[...saved,home.id];
          sessionStorage.setItem(key,JSON.stringify(next));
        } catch {}
      }
      setMessage(kind==="house"?"Example saved for this visit.":"Example comparison selection updated.");
      return;
    }
    void library.toggle(kind,home).then(()=>{
      setMessage(kind==="house"?"Property save updated.":"Comparison selection updated.");
    }).catch(()=>setMessage("Could not update your selection. Please retry."));
  }
  async function share(statusOnly=false) {
    if (!selected) return;
    const status=selected.statuses[statusIndex];
    const url=new URL(`/houses/demo-${selected.propertyKey}`,location.origin).toString();
    const text=statusOnly?status.caption:`${selected.statuses[statusIndex].category} · ${catalog.find(home=>home.id===selected.propertyKey)?.name??"Property"}`;
    try {
      if (navigator.share) await navigator.share({title:"Kribwise",text,url});
      else { await navigator.clipboard.writeText(url); setMessage("Property link copied."); }
    } catch { setMessage("Sharing was unavailable."); }
  }
  function hide() {
    if (!selected) return;
    pulseDiscoveryAdapter(sessionStorage).hide(account,selected.propertyKey);
    setGroups(current=>current.filter(group=>group.propertyKey!==selected.propertyKey));
    close();
  }
  function submitFeedback() {
    if (!selected) return;
    pulseDiscoveryAdapter(sessionStorage).feedback(account,selected.propertyKey,selected.statuses[statusIndex].id,feedback);
    setMessage("Preference feedback saved privately in this preview.");
  }
  function submitReport() {
    if (!selected||!reportReason.trim()) return;
    pulseDiscoveryAdapter(sessionStorage).report(account,selected.propertyKey,selected.statuses[statusIndex].id,reportReason.trim());
    setReportReason("");
    setMessage("Status reported in this preview. No publisher or property record was changed.");
  }

  const active=groups.slice(0,limit);
  const current=selected?catalog.find(home=>home.id===selected.propertyKey):undefined;
  const status=selected?.statuses[statusIndex];
  const saved=demo.marks.house;
  if(carousel) return <section className="pulse-carousel" aria-labelledby="pulse-carousel-title">
    <div className="pulse-section-heading">
      <div><p className="cw-kicker">Pulse discovery</p><h2 id="pulse-carousel-title">Property updates</h2></div>
      <Link href="/pulse">Open Pulse feed →</Link>
    </div>
    {!loaded?<p role="status">Loading property updates…</p>:!active.length?<p>No active property updates. Conventional property discovery remains available.</p>:
      <div className="pulse-carousel-track">
        {active.slice(0,4).map(group=>{
          const home=catalog.find(item=>item.id===group.propertyKey);
          if(!home)return null;
          return <article key={group.propertyKey} data-unseen={group.unseen>0}>
            <button type="button" onClick={()=>open(group)} aria-label={`Open ${home.name} Pulse updates`}>
              <Image src={listingPhoto(home.image)} alt="" width={320} height={220}/>
              <small>{group.unseen?"Unseen update":"Previously viewed"}</small>
              <strong>{home.name}</strong>
              <span>{home.area} · £{home.rent}/wk</span>
              <span>{group.statuses.length>1?`${group.statuses.length} updates`:group.statuses[0].category}</span>
            </button>
          </article>;
        })}
      </div>}
  </section>;

  return <div className="pulse-discovery">
    <header className="pulse-discovery-banner">
      <div><p className="cw-kicker">Pulse discovery · Preview</p><h1>Property updates</h1>
        <p>Relevant updates based on explicit example housing intentions. No follower or social ranking.</p></div>
      <Link className="cw-pill" href="/houses">Browse all homes</Link>
    </header>
    {offline&&<p role="status" className="pulse-notice">Offline · Showing preview data already available in this tab.</p>}
    <div className="pulse-tools">
      <div role="tablist" aria-label="Pulse feed">
        {(["for-you","saved","price","availability","viewing"] as const).map((item,index)=>
          <button key={item} role="tab" aria-selected={filter===item} onClick={()=>setFilter(item)}>
            {["For you","Saved updates","Price","Availability","Viewings"][index]}
          </button>)}
      </div>
      <label>Housing intention
        <select value={intentionId} onChange={e=>setIntentionId(e.target.value)}>
          <option value="all">Combined public discovery</option>
          {intentions.map(row=><option value={row.id} key={row.id}>{row.name||"Untitled search"} · {row.state}</option>)}
        </select>
      </label>
      <Link href="/intentions">Edit intentions</Link>
      <button type="button" onClick={()=>{setLoaded(false);setGroups(pulseDiscoveryAdapter(sessionStorage).groups(account,filter,intentionId==="all"?"all":intentionId,limit));setLoaded(true);}}>Refresh</button>
    </div>
    {!loaded?<div className="pulse-loading" role="status" aria-label="Loading Pulse feed">
      {[1,2,3].map(item=><span key={item}/>)}
    </div>:!active.length?<section className="pulse-empty">
      <h2>No matching active updates</h2>
      <p>Try another intention or browse conventional property discovery.</p>
      <Link className="cw-pill blue" href="/houses">Browse homes</Link>
    </section>:<div className="pulse-feed-grid">
      {active.map(group=>{
        const home=catalog.find(item=>item.id===group.propertyKey);
        if(!home)return null;
        const photo=statusMedia(group.statuses[0]);
        const savedProperty=saved.includes(home.id);
        const compared=demo.marks.tray.includes(home.id);
        return <article key={group.propertyKey} data-unseen={group.unseen>0}>
          <button className="pulse-card-open" type="button" onClick={()=>open(group)} aria-label={`Open ${home.name}`}>
            {photo?<Image src={photo} alt="" width={640} height={420} sizes="(max-width:640px) 92vw, 33vw"/>:<div className="pulse-card-media">Media unavailable</div>}
          </button>
          <div className="pulse-card-copy">
            <div><small>{group.unseen?"Unseen":"Previously viewed"} · {group.statuses.length} update{group.statuses.length===1?"":"s"}</small>
              <h2>{home.name}</h2></div>
            <p>{home.area} · £{home.rent}/wk · {home.beds} bed</p>
            <p>{group.statuses[0].caption}</p>
            <details className="pulse-explanation"><summary>Why am I seeing this property?</summary>
              <p><strong>{group.explanation.intentionName??"No selected intention"}</strong></p>
              {!!group.explanation.matched.length&&<p>Matched · {group.explanation.matched.join(", ")}</p>}
              {!!group.explanation.preferred.length&&<p>Preferred · {group.explanation.preferred.join(", ")}</p>}
              {!!group.explanation.unmatched.length&&<p>Not matched · {group.explanation.unmatched.join(", ")}</p>}
              {!!group.explanation.unknown.length&&<p>Unknown · {group.explanation.unknown.join(", ")}</p>}
              <p>Budget · {group.explanation.budget} · Location · {group.explanation.location} · Availability · {group.explanation.availability}</p>
            </details>
            <div className="pulse-card-actions">
              <button type="button" aria-pressed={savedProperty} onClick={()=>toggleLibrary(home,"house")}>{savedProperty?"Saved":"Save"}</button>
              <button type="button" aria-pressed={compared} onClick={()=>toggleLibrary(home,"tray")}>{compared?"Added":"Compare"}</button>
              <Link href={`/houses/demo-${home.id}`}>Details</Link>
              <button type="button" onClick={()=>open(group)}>View updates</button>
            </div>
          </div>
        </article>;
      })}
    </div>}
    {active.length>=limit&&<button className="pulse-load" type="button" onClick={()=>setLimit(value=>value+6)}>Load more</button>}
    {message&&<p className="pulse-notice" role="status">{message}</p>}
    {selected&&status&&current&&<dialog ref={dialog} className="pulse-viewer" aria-label={`${current.name} Pulse viewer`}
      onCancel={close} onClose={close}
      onKeyDown={event=>{
        if(event.key==="ArrowLeft")step(-1);
        if(event.key==="ArrowRight")step(1);
        if(event.key==="Escape")close();
      }}>
      <button type="button" className="pulse-viewer-close" onClick={close} aria-label="Close Pulse viewer">Close</button>
      <div className="pulse-viewer-progress" aria-label="Status progress">
        {selected.statuses.map((item,index)=><button key={item.id} aria-label={`Status ${index+1}`} aria-current={index===statusIndex?"step":undefined}
          onClick={()=>setStatusIndex(index)}><span /></button>)}
      </div>
      <div className="pulse-viewer-media">
        {statusMedia(status)?<Image src={statusMedia(status)!} alt={status.media[0]?.alt||`${current.name} update`} width={900} height={1200} priority/>:
          <div role="status">Media unavailable · Property details remain accessible</div>}
      </div>
      <div className="pulse-viewer-copy">
        <small>{status.category} · {status.synthetic?"Synthetic example":"Status"}</small>
        <h2>{current.name}</h2>
        <p>{current.area} · £{current.rent}/wk · {current.beds} bed</p>
        <p>{status.caption}</p>
        <p className="kw-caption">{status.publisher.label} · {status.publisher.verification} · Published {new Date(status.publishedAt).toLocaleString("en-GB")} · Ends {new Date(status.expiresAt).toLocaleString("en-GB")}</p>
        <div className="pulse-viewer-actions">
          <button type="button" onClick={()=>toggleLibrary(current,"house")}>{saved.includes(current.id)?"Saved":"Save"}</button>
          <button type="button" onClick={()=>toggleLibrary(current,"tray")}>{demo.marks.tray.includes(current.id)?"Added":"Compare"}</button>
          <button type="button" onClick={()=>void share(false)}>Share property</button>
          <button type="button" onClick={()=>void share(true)}>Share status</button>
          <Link href={`/houses/demo-${current.id}`}>View property</Link>
          <button type="button" onClick={()=>{try{pulseDiscoveryAdapter(sessionStorage).hide(account,current.id);setGroups(items=>items.filter(item=>item.propertyKey!==current.id));close();}catch{setMessage("Could not hide this property.");}}}>Hide property</button>
        </div>
        <details><summary>Preference feedback</summary>
          <label>Reason<select value={feedback} onChange={e=>setFeedback(e.target.value as PulseDiscoveryFeedback)}>
            {([
              ["too_expensive","Too expensive"],["wrong_location","Wrong location"],["insufficient_bedrooms","Insufficient bedrooms"],
              ["wrong_property_type","Wrong property type"],["unsuitable_availability","Unsuitable availability"],["already_seen","Already seen"],
              ["not_interested_update","Not interested in this update"],["not_interested_property","Not interested in this property"],["misleading","Misleading information"],
            ] as const).map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select></label>
          <button type="button" onClick={submitFeedback}>Save preview feedback</button>
        </details>
        <details><summary>Report status</summary>
          <label>Reason<textarea rows={2} maxLength={500} value={reportReason} onChange={e=>setReportReason(e.target.value)} /></label>
          <button type="button" disabled={!reportReason.trim()} onClick={submitReport}>Submit preview report</button>
        </details>
      </div>
    </dialog>}
  </div>;
}

export function PulseDiscoveryCarousel() {
  return <PulseDiscoveryFeed carousel />;
}
