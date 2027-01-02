"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { pulseCategories, pulseDraft, pulseLimits, pulseStates, type PulseDraft, type PulseRecord, type PulseService } from "@evolvaer/contracts";
import { useAccount } from "../account-session";
import { useExperience } from "../account/role";
import { useProfessionalDashboard } from "../account/experience";
import { listingPhoto } from "../houses/catalog";
import { supabase } from "../../lib/supabase-browser";
import { ClaimCheck } from "./selection";
import { Composer } from "./composer";
import { blocked, createDraft, examples, realPublishingEnabled, realPulseService, simulator, studioEnabled, type Professional } from "./service";
import { Facts, PulseViewer } from "./viewer";
import { PulseHomeStatus } from "../pulse-home-status";
import { StudioOverview, LocalTime } from "./management";
import "./studio.css";

export default function PulseStudio() {
  const role=useExperience();
  const account=useAccount().profile?.userId;
  if (!studioEnabled) return <p>Pulse Studio is unavailable.</p>;
  if (role==="pending") return <p role="status">Checking workspace…</p>;
  if (role==="unavailable") return <button onClick={()=>location.reload()}>Workspace unavailable · Retry</button>;
  if (role==="expired" || !account) return <Link href="/login">Sign in to check Studio access</Link>;
  if (role!=="landlord" && role!=="agent") return <p role="alert">Pulse Studio requires a landlord or agent workspace.</p>;
  if (realPublishingEnabled && !supabase) return <p role="alert">Publishing service unavailable.</p>;
  return <Studio key={account+role} account={account} role={role}/>;
}

function Studio({account,role}:{account:string;role:Professional}) {
  const dashboard=useProfessionalDashboard();
  const [catalog]=useState(()=>examples(role));
  const files=useRef(new Map<string,File>());
  const [service,connect]=useState<PulseService>();
  const [rows,set]=useState<PulseRecord[]>([]);
  const [selecting,select]=useState(false);
  const [draft,edit]=useState<PulseDraft>();
  const [viewer,view]=useState("");
  const [error,fail]=useState("");
  const [search,find]=useState("");
  const [filter,filterBy]=useState("");
  const [category,setCategory]=useState("");
  const [listing,choose]=useState("");
  const [claim,inspect]=useState(false);
  const [availability,available]=useState("");
  const [revoked,revoke]=useState(false);
  const [occupied,occupy]=useState(false);

  useEffect(()=>{
    const cache=files.current;
    try {
      const store=realPublishingEnabled && supabase
        ? realPulseService(account,role,sessionStorage,cache) as unknown as PulseService
        : simulator(account,role,sessionStorage,catalog);
      set(store.list());connect(store);
      if ("refresh" in store) void (store as typeof store & {refresh:()=>Promise<PulseRecord[]>}).refresh()
        .then(rows=>set(rows)).catch(()=>fail("Studio data unavailable. Check tab storage and retry."));
      const hash=location.hash;
      select(hash==="#create" || hash==="#eligibility");
      inspect(hash==="#eligibility");
      // Only local examples can be opened directly. A claim never grants publishing authority.
      if(!realPublishingEnabled){
        const target=catalog.find(({home})=>home.origin==="demo" &&
          (hash==="#example-"+home.id || hash==="#updates-"+home.id));
        if(target && !blocked(target,role)){
          if(hash.startsWith("#example-")) edit(createDraft(target.home.id));
          else choose(target.home.id);
          history.replaceState(history.state,"",location.pathname);
        }
      }
    } catch { fail("Studio data unavailable. Check tab storage and retry."); }
    return ()=>cache.clear();
  },[account,role,catalog]);
  useEffect(()=>{
    if (!service) return;
    const timer=setInterval(()=>{
      try {
        const next=service.list();
        set(old=>JSON.stringify(old)===JSON.stringify(next)?old:next);
      } catch { fail("Studio storage unavailable. Reload to retry."); }
    },1000);
    return ()=>clearInterval(timer);
  },[service]);
  useEffect(()=>{
    if (draft) return;
    const keep=new Set(rows.flatMap(r=>r.media.map(m=>m.id)));
    files.current.forEach((_,id)=>{if(!keep.has(id)) files.current.delete(id);});
  },[draft,rows]);
  function reset(pick=false) {
    view("");edit(undefined);find("");filterBy("");choose("");setCategory("");fail("");select(pick);inspect(false);
    history.replaceState(history.state,"",location.pathname);
    window.scrollTo(0,0);
  }
  const now=Date.now();
  const property=catalog.find(p=>p.home.id===draft?.listingId);

  const query=search.trim().toLowerCase();
  const options=catalog.filter(p=>(!availability || p.availability===availability) &&
    [p.home.name,p.home.area,p.home.id,p.claim].join(" ").toLowerCase().includes(query));
  const scoped=rows.filter(row=> (!category || row.category===category) &&
    (!listing || row.listingId===listing) &&
    [row.caption,row.detail,row.category,row.tags,catalog.find(p=>p.home.id===row.listingId)?.home.name].join(" ").toLowerCase().includes(query));
  const matches=scoped.filter(row=>!filter || row.state===filter);
  function invalidate(permission:boolean,full:boolean) {
    revoke(permission); occupy(full);
    catalog[0]={...catalog[0],authority:permission?"revoked":role==="agent"?"agent":"owner",availability:full?"occupied":"available"};
    try { if(service) set(service.list()); } catch { fail("Unable to refresh example permissions."); }
  }
  return <div className="landing cw-home"><div className="cw-wrap studio">
    <Link href="/">← Professional workspace</Link>
    <header>
      <div><strong>{realPublishingEnabled?"PUBLISHING WORKSPACE":"PRIVATE SIMULATION"} · {role.toUpperCase()}</strong>
        <h1>Pulse Studio</h1><p>{realPublishingEnabled ? "Publishing can upload media and submit a real status." : "Tab-only simulation. No uploads or live publication."}</p>
      </div>
      {!draft && <button onClick={()=>reset(!selecting)}>{selecting?"Manage statuses":"Create Pulse"}</button>}
    </header>
    {error && <p role="alert">{error} <button onClick={()=>location.reload()}>Reload</button></p>}
    {!service && !error && <p role="status">Loading Studio…</p>}
    {service && (draft && property ? <Composer key={draft.id} initial={draft} property={property} {...{role,rows,service}}
      files={files.current} done={next=>{if(next)set(next);reset();}}/> : <>
      {!selecting && <StudioOverview rows={scoped} now={now} simulation={!realPublishingEnabled}
        filter={filter} choose={value=>{filterBy(value);view("");}}
        name={id=>catalog.find(item=>item.home.id===id)?.home.name ?? "Property unavailable"}/>}
      <div className="pulse-actions">
        <small>Local time</small>
        <span>Limits · {pulseLimits.active} open · {pulseLimits.daily} per day · {pulseLimits.cooldownMinutes} min cooldown</span>
      </div>
      {!realPublishingEnabled && <details><summary>Test permission changes · {catalog[0].home.name}</summary>
        <label><input type="checkbox" checked={revoked} onChange={e=>invalidate(e.target.checked,occupied)}/> Revoke example permission</label>
        <label><input type="checkbox" checked={occupied} onChange={e=>invalidate(revoked,e.target.checked)}/> Mark example occupied</label>
      </details>}
      <h2>{selecting?"Choose an example property":"Your statuses"}</h2>
      {selecting && claim && <ClaimCheck records={dashboard?.records ?? []}/>}
      <div className="pulse-actions">
        <label>Search<input type="search" value={search} onChange={e=>find(e.target.value)}/></label>
        {selecting ? <label>Availability<select value={availability} onChange={e=>available(e.target.value)}>
          <option value="">All properties</option>{["available","occupied","unknown"].map(s=><option key={s}>{s}</option>)}</select></label> :
          <>
            <label>Status<select value={filter} onChange={e=>filterBy(e.target.value)}><option value="">All statuses</option>
              {pulseStates.map(s=><option key={s}>{s}</option>)}</select></label>
            <label>Property<select value={listing} onChange={e=>choose(e.target.value)}><option value="">All properties</option>
              {catalog.map(p=><option key={p.home.id} value={p.home.id}>{p.home.name}</option>)}</select></label>
            <label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>
              {Object.keys(pulseCategories).map(c=><option key={c}>{c}</option>)}</select></label>
          </>}
      </div>
      {selecting ? <div className="pulse-grid">
        {!options.length && <p role="status">No matching examples.</p>}
        {options.map(p=><article key={p.home.id}>
          {p.claim==="missing"?<h3>Record missing</h3>:<>
            <img className="pulse-photo" src={listingPhoto(p.home.image)} alt=""/><Facts property={p}/></>}
          <button disabled={!!blocked(p,role)} onClick={()=>{edit(createDraft(p.home.id));window.scrollTo(0,0);}}>
            {blocked(p,role) || "Select "+p.home.name+" · Verified"}</button>
        </article>)}
      </div>:<>
        {(search || filter || category || listing) && <button className="studio-clear" onClick={()=>reset()}>Clear filters</button>}
        {!matches.length && <p role="status">{rows.length?"No statuses match these filters.":"No statuses yet. Choose Create Pulse to get started."}</p>}
        <div className="pulse-grid">{matches.map(row=>{
          const p=catalog.find(item=>item.home.id===row.listingId);
          const editable=["draft","failed"].includes(row.state);
          function manage(action:Parameters<PulseService["manage"]>[1]) {
            if (!window.confirm(action+(realPublishingEnabled?" this status?":" this simulated status?"))) return;
            try {
              void Promise.resolve(service!.manage(row.id,action)).then(next=>{set(next);view("");})
                .catch(()=>fail("Status changed. Refresh and try again."));
            } catch {fail("Status changed. Refresh and try again.");}
          }
          return <article key={row.id} className="studio-record">
            <div className="studio-property">
              {p && !realPublishingEnabled && <PulseHomeStatus size="compact" variant="property" imageUrl={listingPhoto(p.home.image)}/>}
              <div>
            <strong role="status">{row.state} · {row.category}</strong>
            <h3>{p?.home.name ?? "Missing property"}</h3>
            </div></div>
            <p>{row.caption || "Untitled draft"}</p>
            {["processing","scheduled","published","expired"].includes(row.state) && <div className="studio-window">
              <span>{row.state==="published" || row.state==="expired" ? "Started" : "Starts"} <LocalTime at={row.start}/></span>
              <span>{row.expires>0 && row.expires<=now ? "Expired" : "Expires"} <LocalTime at={row.expires}/></span>
            </div>}
            {row.reason && <p>{row.reason}</p>}
            {row.moderation!=="clear" && <p>Moderation · {row.moderation}</p>}
            <details><summary>History</summary>{row.history.map((h,i)=><p key={i}>{h.state} · {new Date(h.at).toLocaleString("en-GB")}</p>)}</details>
            <div className="pulse-actions">
              {editable && <button disabled={!!blocked(p,role)} onClick={()=>edit(pulseDraft.parse(row))}>{row.state==="draft"?"Edit draft":"Retry"}</button>}
              {row.state==="draft" && <button onClick={()=>manage("delete")}>Delete draft</button>}
              {row.state!=="restricted" && row.moderation==="clear" && <button disabled={!!blocked(p,role)} onClick={()=>{edit(createDraft(row.listingId,row));window.scrollTo(0,0);}}>
                {["expired","withdrawn"].includes(row.state)?"Republish":"Duplicate"}</button>}
              {["published","processing","scheduled"].includes(row.state) && <button onClick={()=>manage("withdraw")}>Withdraw</button>}
              {["expired","withdrawn","restricted","failed"].includes(row.state) && <button onClick={()=>manage("archive")}>Archive</button>}
              {["restricted","reported"].includes(row.moderation) && <button onClick={()=>manage("appeal")}>Request appeal</button>}
              {row.media.length>0 && <button onClick={()=>view(viewer===row.id?"":row.id)}>Preview</button>}
            </div>
            {viewer===row.id && p && row.media.length>0 && <PulseViewer draft={row} role={role} property={p} files={files.current} expires={row.expires||undefined}/>}
          </article>;
        })}</div>
      </>}
    </>)}
  </div></div>;
}
