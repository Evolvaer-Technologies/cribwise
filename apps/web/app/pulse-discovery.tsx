"use client";

import { ContactShortcuts } from "./viewings/preview";

import { PulseWatch, PulseHousehold } from "./pulse-household";
import { propertyWatchingEnabled, realPropertyWatchingEnabled } from "./property-watching";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  housingIntent,
  pulseDiscoveryPage,
  pulseDiscoveryFilter,
  type HousingIntent,
  type PulseDiscoveryFeedback,
  type PulseDiscoveryFilter,
  type PulseDiscoveryCursor,
  type PulseDiscoveryPage,
  type PulsePropertyGroup,
  type PublicPulseStatus,
} from "@evolvaer/contracts";
import { catalog, listingPhoto, type Listing } from "./houses/catalog";
import { useAccount } from "./account-session";
import { useExperience } from "./account/role";
import { useFlatDemo } from "./flat-demo";
import { pulseViewedStateAdapter } from "./pulse-viewed-state";
import { preview as intentionsEnabled } from "./intentions/entry";
import { housingIntentKey, realHousingIntentService } from "./intentions/model";
import { usePropertySavedState } from "./property-saved-state";
import { pulsePositionAdapter } from "./pulse-position";
import { supabase } from "../lib/supabase-browser";
import "./pulse-discovery.css";
import { BrandLoader } from "./brand-loader";
import { PulseIcon, categoryIcons } from "./pulse-icon";
import { PulseHomeStatus } from "./pulse-home-status";

import { pulseDiscoveryEnabled } from "./pulse-flags";
export { pulseDiscoveryEnabled };
export const realPulseDiscoveryEnabled =
  process.env.NEXT_PUBLIC_PULSE_REAL_DISCOVERY === "fixture";

export type PulseDiscoveryAdapter = {
  groups(account:string|null,filter:PulseDiscoveryFilter,intentionId:string,limit:number,savedPropertyIds?:string[]):PulsePropertyGroup[];
  page(account:string|null,filter:PulseDiscoveryFilter,intentionId:string,cursor:PulseDiscoveryCursor,savedPropertyIds?:string[]):PulseDiscoveryPage;
  markSeen(account:string|null,propertyKey:string,statusId:string):void;
  hide(account:string|null,propertyKey:string):void;
  feedback(account:string|null,propertyKey:string,statusId:string|undefined,reason:PulseDiscoveryFeedback):void;
  report(account:string|null,propertyKey:string,statusId:string,reason:string):void;
};

const hiddenKey = (account:string|null) => ["kw.pulse.discovery.hidden.v1", process.env.NODE_ENV, account??"guest"].join(".");
const feedbackKey = (account:string|null) => ["kw.pulse.discovery.feedback.v1", process.env.NODE_ENV, account??"guest"].join(".");

function readIntentions(account:string|null):HousingIntent[] {
  if (!account || typeof window==="undefined") return [];
  try {
    return z.array(housingIntent).parse(JSON.parse(sessionStorage.getItem(housingIntentKey(account))??"[]"));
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

const additionalExampleHomes = [
  "sefton", "tyne", "millbrook", "birch", "oxford", "peel",
  "elm", "park", "canal", "rowan", "victoria", "leith",
];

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
    const raw=(()=>{try{return storage.getItem("kw.pulse.discovery.scenario")??"active";}catch{return "active";}})();
    const scenario=raw as "active"|"expired"|"withdrawn"|"restricted"|"revoked"|"property-unavailable"|"property-deleted";
    if (scenario==="property-deleted" && home.id==="maple") return [];
    if (scenario==="property-unavailable" && home.id==="quay") return [];
    if (scenario==="revoked" && home.id==="oak") {
      return [{...base,id:"00000000-0000-4000-8000-000000000606",state:"restricted",
        category:"General update",detail:"Publisher permission revoked",caption:"This status is restricted. The property record remains available.",
        tags:"Restricted · Example",media:[]}];
    }
    if (scenario==="expired" && home.id==="oak") return [{...base,id:"00000000-0000-4000-8000-000000000607",state:"expired",
      category:"Viewing opportunity",detail:new Date(now-1).toISOString(),caption:"This status expired. The saved property is unchanged.",
      tags:"Expired · Example",media:[]}];
    if (scenario==="withdrawn" && home.id==="mill") return [{...base,id:"00000000-0000-4000-8000-000000000608",state:"withdrawn",
      category:"Price reduction",detail:"140",caption:"This status was withdrawn. The advertised rent remains separate.",
      tags:"Withdrawn · Example",media:[]}];
    if (scenario==="restricted" && home.id==="maple") return [{...base,id:"00000000-0000-4000-8000-000000000609",state:"restricted",
      category:"New availability",detail:new Date(now+7*86400000).toISOString().slice(0,10),caption:"This status is restricted and unavailable.",
      tags:"Restricted · Example",media:[]}];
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
    const index = additionalExampleHomes.indexOf(home.id);
    if (home.origin === "demo" && index >= 0) {
      const viewing = index % 3 === 0;
      const available = index % 3 === 1;
      const date = new Date(now + (index + 1) * 86400000).toISOString();
      return [{
        ...base, id:`00000000-0000-4000-8000-000000000${610+index}`, state:"active",
        publishedAt:new Date(now-(100+index*15)*60000).toISOString(),
        category:viewing ? "Viewing opportunity" : available ? "Future availability" : "Property walkthrough",
        detail:viewing ? new Date(now+2*86400000).toISOString() : available ? date.slice(0,10) : home.name,
        caption:viewing ? `Example viewing at ${home.name} in ${home.area}.` :
          available ? `Example availability update for ${home.name}. Check the move-in date with the agent.` :
          `Explore ${home.name} · ${home.beds} bed · ${home.area}. Example walkthrough.`,
        tags:"Example", media:[{id:"sample-"+home.id,kind:"photo",alt:home.name+" example photo",overlay:"",zoom:1,x:50,y:50}],
      }];
    }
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

  function groups(account:string|null,filter:PulseDiscoveryFilter,intentionId:string,limit:number,savedPropertyIds:string[]=[]) {
    const intentions=intentionId==="all" ? [] : readIntentions(account).filter(row=>row.id===intentionId||intentionId==="");
    const hidden=new Set(readStringArray(storage,hiddenKey(account)));
    const viewed=pulseViewedStateAdapter(account,storage);
    const groups:PulsePropertyGroup[]=[];
    for (const home of catalog) {
      if (hidden.has(home.id)) continue;
      const statuses=statusesFor(home).filter(row=>row.state==="active" && Date.parse(row.expiresAt)>now);
      if (!statuses.length) continue;
      if (filter==="price" && !statuses.some(row=>row.category==="Price reduction")) continue;
      if (filter==="availability" && !statuses.some(row=>["New availability","Future availability"].includes(row.category))) continue;
      if (filter==="viewing" && !statuses.some(row=>row.category==="Viewing opportunity")) continue;
      if (filter==="saved") {
        if (!savedPropertyIds.includes(home.id)) continue;
      }
      const match=intentionId==="all" ? strictMatch(home,[]) : strictMatch(home,intentions);
      if (!match.matches) continue;
      const newest=statuses.reduce((latest,row)=>Date.parse(row.publishedAt)>Date.parse(latest.publishedAt)?row:latest);
      groups.push({
        propertyKey:home.id,propertyId:null,listingId:home.id,statuses,
        explanation:match.explanation!,unseen:viewed.seen(statuses.map(row=>row.id)).filter(seen=>!seen).length,
        updatedAt:newest.publishedAt,
      });
    }
    return groups
      .sort((a,b)=>{
        const preferenceGap=b.explanation.preferred.length-a.explanation.preferred.length;
        return preferenceGap||b.unseen-a.unseen||Date.parse(b.updatedAt)-Date.parse(a.updatedAt);
      })
      .slice(0,Math.max(1,limit));
  }
  function page(account:string|null,filter:PulseDiscoveryFilter,intentionId:string,cursor:PulseDiscoveryCursor,savedPropertyIds:string[]=[]):PulseDiscoveryPage {
    const all=groups(account,filter,intentionId,catalog.length,savedPropertyIds);
    const start=cursor.cursor ? all.findIndex(group=>group.propertyKey===cursor.cursor)+1 : 0;
    const from=start<0?0:start;
    const items=all.slice(from,from+cursor.limit);
    const remainder=all.slice(from+cursor.limit);
    return {
      items,
      nextCursor:remainder.length?items[items.length-1]?.propertyKey??null:null,
      explanation:{version:"deterministic-v1",mode:"deterministic"},
    };
  }

  function write(key:string,value:string[]) {
    try { storage.setItem(key,JSON.stringify(value)); } catch { /* Feed state remains view-only on storage failure. */ }
  }
  return {
    groups,
    page,
    markSeen(account,propertyKey,statusId) {
      pulseViewedStateAdapter(account,storage).markSeen(propertyKey,statusId);
      pulsePositionAdapter(account,storage).saveProperty(propertyKey,statusId);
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

export function realPulseDiscoveryAdapter(): PulseDiscoveryAdapter {
  if (!supabase) throw Error("Pulse discovery unavailable");
  const client = supabase;
  return {
    groups() { throw Error("Use the production async Pulse discovery page"); },
    page() { throw Error("Use the production page async adapter"); },
    markSeen(_account,propertyKey,statusId) {
      if (z.uuid().safeParse(propertyKey).success)
        void client.rpc("mark_cribwise_pulse_seen",{p_property_key:propertyKey,p_status_id:statusId});
    },
    hide() {},
    feedback(_account,propertyKey,statusId,reason) {
      void client.rpc("save_cribwise_pulse_feedback",{
        p_property_key:propertyKey,p_status_id:statusId,p_reason:reason,
      });
    },
    report(_account,propertyKey,statusId) {
      void client.rpc("save_cribwise_pulse_feedback",{
        p_property_key:propertyKey,p_status_id:statusId,p_reason:"misleading",
      });
    },
  };
}

export async function realPulseDiscoveryPage(
  filter:PulseDiscoveryFilter,
  intentionId:string,
  cursor:PulseDiscoveryCursor,
):Promise<PulseDiscoveryPage> {
  if (!supabase) throw Error("Pulse discovery unavailable");
  const { data,error }=await supabase.rpc("cribwise_pulse_discovery",{
    p_intention_id:intentionId && intentionId !== "all" ? intentionId : null,
    p_filter:filter,
    p_cursor:cursor.cursor,
    p_limit:cursor.limit,
  });
  if (error) throw error;
  return pulseDiscoveryPage.parse(data);
}

function statusMedia(status:PublicPulseStatus) {
  const home=catalog.find(home=>home.id===status.listingId);
  if(status.synthetic && home) return listingPhoto(home.image);
  const item=status.media[0];
  return item?.kind==="photo" ? `/api/pulse-media/${encodeURIComponent(item.id)}?status=${encodeURIComponent(status.id)}` : null;
}

function PulseRail({groups,open,account}:{account:string|null;groups:PulsePropertyGroup[];open:(group:PulsePropertyGroup)=>void}) {
  let viewed: Set<string> | undefined;
  if (!realPulseDiscoveryEnabled && groups.length) {
    try {
      viewed=new Set(pulseViewedStateAdapter(account,sessionStorage).list().map(item=>item.statusId));
    } catch { /* Use aggregate counts if tab storage is unavailable. */ }
  }
  return <div className="pulse-carousel-track pulse-home-grid" role="group" aria-label="Property stories">
    {groups.map(group=>{
      const home=catalog.find(item=>item.id===group.propertyKey);
      if(!home)return null;
      const count=group.statuses.length;
      const segments=viewed && group.statuses.map(status=>viewed.has(status.id));
      return <button type="button" key={home.id} data-unseen={group.unseen>0}
        onClick={()=>open(group)}
        aria-description={group.unseen?`${group.unseen} unseen`:"Viewed"}>
        <span className="sr-only">Open </span>
        <PulseHomeStatus imageUrl={listingPhoto(home.image)} activeStatusCount={count}
          statusSegments={segments?.filter(Boolean).length===count-group.unseen?segments:undefined}
          viewedStatusCount={count-group.unseen}/>
        <strong>{home.name}</strong>
        <small>£{home.rent}/wk</small>
        <small>{home.area.split(",")[0]}</small>
        <span className="sr-only"> Pulse updates</span>
      </button>;
    })}
  </div>;
}

export function PulseDiscoveryFeed({ carousel=false }: { carousel?:boolean }) {
  const { profile }=useAccount();
  const role=useExperience();
  const account=profile?.userId??null;
  if(!pulseDiscoveryEnabled) return null;
  if(role==="pending") return <BrandLoader label="Loading Pulse updates…"/>;
  return <AccountFeed key={JSON.stringify([account,role])} account={account} carousel={carousel}
    canManage={intentionsEnabled && !!account && role==="renter"}/>;
}

function AccountFeed({ account, carousel, canManage }: {
  account:string|null; carousel:boolean; canManage:boolean;
}) {
  const demo=useFlatDemo();
  const savedState=usePropertySavedState();
  const [filter,setFilter]=useState<PulseDiscoveryFilter>("for-you");
  const [intentions,setIntentions]=useState<HousingIntent[]>([]);
  const [intentionId,setIntentionId]=useState(canManage ? "" : "all");
  const [groups,setGroups]=useState<PulsePropertyGroup[]>([]);
  const [loading,setLoading]=useState(true);
  const [offline,setOffline]=useState(false);
  const [limit,setLimit]=useState(carousel?6:12);
  const requestLimit = realPulseDiscoveryEnabled ? limit : catalog.length;
  const [selected,setSelected]=useState<PulsePropertyGroup>();
  const [statusIndex,setStatusIndex]=useState(0);
  const [message,setMessage]=useState("");
  const [feedback,setFeedback]=useState<PulseDiscoveryFeedback>("already_seen");
  const [reportReason,setReportReason]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  const restored=useRef(false);
  const positionApplied=useRef(false);
  const touch=useRef<{x:number;y:number}|null>(null);

  const [paused,setPaused]=useState(false);
  const [holding,setHolding]=useState(false);

  useEffect(()=>{
    if (!restored.current && !carousel) {
      const position=pulsePositionAdapter(account,sessionStorage).readFeed();
      if (position) {
        setFilter(position.filter as PulseDiscoveryFilter);
        if (canManage) setIntentionId(position.intentionId??"all");
        setLimit(position.limit);
      }
      restored.current=true;
    }
    setOffline(!navigator.onLine);
    const sync=()=>setOffline(!navigator.onLine);
    window.addEventListener("online",sync);window.addEventListener("offline",sync);
    let cancelled=false;
    void (async()=>{
      if(!canManage) return;
      if(realPulseDiscoveryEnabled) {
        try {
          const rows=await realHousingIntentService().list();
          if(!cancelled) setIntentions(rows.filter(row=>["active","paused"].includes(row.state)));
        } catch {
          if(!cancelled) setIntentions([]);
        }
      } else {
        setIntentions(readIntentions(account).filter(row=>["active","paused"].includes(row.state)));
      }
    })();
    const timer=window.setTimeout(()=>{
      const next=async()=>{
        if(realPulseDiscoveryEnabled) {
          try {
            return (await realPulseDiscoveryPage(filter,intentionId==="all"?"all":intentionId,{cursor:null,limit:requestLimit})).items;
          } catch {
            return [];
          }
        }
        return pulseDiscoveryAdapter(sessionStorage).groups(account,filter,intentionId==="all"? "all":intentionId,requestLimit,demo.marks.house);
      };
      void next().then(nextGroups=>{
      if(cancelled) return;
      setGroups(nextGroups);
      setLoading(false);
      if (carousel || positionApplied.current) return;
      positionApplied.current=true;
      const position=pulsePositionAdapter(account,sessionStorage).readFeed();
      if (position?.scroll) {
        window.requestAnimationFrame(()=>{
          window.scrollTo({top:position.scroll,behavior:"instant"});
        });
      }
      if (position?.propertyKey && position.statusId) {
        const group=nextGroups.find(item=>item.propertyKey===position.propertyKey);
        const index=group?.statuses.findIndex(item=>item.id===position.statusId) ?? -1;
        if (group && index>=0) open(group,index);
      }
      });
    },carousel?100:250);
    return ()=>{
      cancelled=true;
      window.removeEventListener("online",sync);window.removeEventListener("offline",sync);
      window.clearTimeout(timer);
    };
  },[account,canManage,filter,intentionId,requestLimit,carousel,demo.marks.house]);

  useEffect(()=>{
    if (selected && !dialog.current?.open) dialog.current?.showModal();
    else if(!selected) dialog.current?.close();
  },[selected]);

  useEffect(()=>{
    if(!selected||paused||holding||selected.statuses[statusIndex]?.media[0]?.kind==="video") return;
    const active=groups.slice(0,limit);
    const timer=window.setTimeout(()=>{
      if(statusIndex+1<selected.statuses.length) setStatusIndex(value=>value+1);
      else {
        const propertyIndex=active.findIndex(group=>group.propertyKey===selected.propertyKey);
        if(propertyIndex>=0&&active[propertyIndex+1]) {
          setSelected(active[propertyIndex+1]);
          setStatusIndex(0);
        }
      }
    },6000);
    return ()=>window.clearTimeout(timer);
  },[selected,statusIndex,paused,holding,groups,limit]);

  useEffect(()=>{
    const item=selected?.statuses[statusIndex];
    if(!selected||!item)return;
    try {
      const service=realPulseDiscoveryEnabled?realPulseDiscoveryAdapter():pulseDiscoveryAdapter(sessionStorage);
      service.markSeen(account,selected.propertyKey,item.id);
      if(!realPulseDiscoveryEnabled){
        const viewed=pulseViewedStateAdapter(account,sessionStorage);
        const unseen=viewed.seen(selected.statuses.map(row=>row.id)).filter(value=>!value).length;
        setGroups(rows=>rows.map(row=>row.propertyKey===selected.propertyKey?{...row,unseen}:row));
      }
    } catch { /* Viewing remains available without session storage. */ }
  },[selected,statusIndex,account]);

  if(loading) return <BrandLoader label="Loading Pulse updates…"/>;

  function open(group:PulsePropertyGroup,index=0) {
    setStatusIndex(index);
    setPaused(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setSelected(group);
    setMessage("");
  }
  function rememberFeed() {
    try {
      if(!carousel) pulsePositionAdapter(account,sessionStorage).saveFeed({
        scroll:window.scrollY,
        propertyKey:null,
        statusId:null,
        filter,
        intentionId:intentionId==="all" ? null : intentionId,
        limit,
      });
    } catch {}
  }
  function close() {
    rememberFeed();
    setPaused(false);
    setHolding(false);
    dialog.current?.close();
    setSelected(undefined);
  }
  function step(delta:number) {
    if (!selected) return;
    const next=statusIndex+delta;
    if(next<0||next>=selected.statuses.length) stepProperty(delta);
    else setStatusIndex(next);
  }
  function stepProperty(delta:number) {
    if (!selected) return;
    setMessage("");
    const index=active.findIndex(group=>group.propertyKey===selected.propertyKey);
    if (index<0) return;
    const next=active[(index+delta+active.length)%active.length];
    if (!next) return;
    setStatusIndex(delta<0?next.statuses.length-1:0);
    setSelected(next);
  }
  function toggleLibrary(home:Listing,kind:"house"|"tray") {
    setMessage("");
    if(selected)setPaused(true);
    const removing=kind==="house" ? savedState.isSaved(home) : savedState.isCompared(home);
    void savedState.toggle(home,kind).then(()=>{
      const action=kind==="house"
        ? removing ? "removed from Saved" : "saved"
        : removing ? "removed from comparison" : "added to comparison";
      setMessage(home.name+" "+action+"."+(home.origin==="demo" ? " Example only." : ""));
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
    (realPulseDiscoveryEnabled?realPulseDiscoveryAdapter():pulseDiscoveryAdapter(sessionStorage)).hide(account,selected.propertyKey);
    setGroups(current=>current.filter(group=>group.propertyKey!==selected.propertyKey));
    close();
  }
  function submitFeedback() {
    if (!selected) return;
    (realPulseDiscoveryEnabled?realPulseDiscoveryAdapter():pulseDiscoveryAdapter(sessionStorage)).feedback(account,selected.propertyKey,selected.statuses[statusIndex].id,feedback);
    setMessage("Preference feedback saved privately in this preview.");
  }
  function submitReport() {
    if (!selected||!reportReason.trim()) return;
    (realPulseDiscoveryEnabled?realPulseDiscoveryAdapter():pulseDiscoveryAdapter(sessionStorage)).report(account,selected.propertyKey,selected.statuses[statusIndex].id,reportReason.trim());
    setReportReason("");
    setMessage("Status reported in this preview. No publisher or property record was changed.");
  }
  const active=groups.slice(0,limit);
  const current=selected?catalog.find(home=>home.id===selected.propertyKey):undefined;
  const status=selected?.statuses[statusIndex];
  const previewActions=!realPulseDiscoveryEnabled && status?.synthetic && current?.origin==="demo";
  const examples=demo.marks.tray.filter(id=>catalog.some(home=>home.origin==="demo"&&home.id===id));
  const compareLink=examples.length>=2 && <Link className="cw-pill yellow" onNavigate={rememberFeed}
    href={"/compare?homes="+examples.join(",")+"&sample=1"}>Compare {examples.length} examples</Link>;
  const rail=<PulseRail account={account} groups={active} open={open}/>;
  return <>{carousel ? <section className="pulse-carousel" aria-labelledby="pulse-carousel-title">
    <div className="pulse-section-heading">
      <div><p className="cw-kicker">Pulse discovery{!realPulseDiscoveryEnabled && " · Examples"}</p><h2 id="pulse-carousel-title">Property updates</h2></div>
      <Link href="/pulse">View all →</Link>
    </div>
    {!active.length?<p>No active property updates. Conventional property discovery remains available.</p>:
      rail}
  </section> : <div className="pulse-discovery">
    <header className="pulse-discovery-banner">
      <div><p className="cw-kicker">Pulse discovery · Preview</p><h1>Property updates</h1>
        <p>{realPulseDiscoveryEnabled ? "See what’s changed in homes that match your search." : "These are example updates. Prices and availability are simulated."}</p></div>
      <Link className="cw-pill" href="/houses">Browse all homes</Link>
    </header>
    {!realPulseDiscoveryEnabled && groups.length > 12 && <div className="pulse-section-heading">
      <strong aria-live="polite">{active.length} of {groups.length} example homes</strong>
      <button type="button" className="pulse-load" aria-expanded={limit>12}
        aria-controls="pulse-results" onClick={()=>setLimit(limit>12?12:groups.length)}>
        {limit>12?"Show fewer":"View all"}
      </button>
    </div>}
    {!!active.length&&rail}
    {offline&&<p role="status" className="pulse-notice">Offline · Showing preview data already available in this tab.</p>}
    <div className="pulse-tools">
      <div role="tablist" aria-label="Pulse feed">
        {pulseDiscoveryFilter.map((item,index)=>
          <button key={item} role="tab" id={"pulse-tab-"+item} aria-controls="pulse-results"
            aria-selected={filter===item} tabIndex={filter===item ? 0 : -1} onClick={()=>setFilter(item)}
            onKeyDown={event=>{
              const count = pulseDiscoveryFilter.length;
              let next: number;
              switch (event.key) {
                case "ArrowLeft": next = (index + count - 1) % count; break;
                case "ArrowRight": next = (index + 1) % count; break;
                case "Home": next = 0; break;
                case "End": next = count - 1; break;
                default: return;
              }
              event.preventDefault();
              setFilter(pulseDiscoveryFilter[next]);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
            }}>
            <PulseIcon name={(["pulse","save","price","calendar","eye"] as const)[index]} label={["For you","Saved updates","Price","Availability","Viewings"][index]}/>
          </button>)}
      </div>
      {intentions.length>0&&<label>Housing intention
        <select value={intentionId} onChange={e=>setIntentionId(e.target.value)}>
          {!realPulseDiscoveryEnabled&&<option value="">All active searches</option>}
          <option value="all">Public discovery</option>
          {intentions.map(row=><option value={row.id} key={row.id}>{row.name||"Untitled search"} · {row.state}</option>)}
        </select>
      </label>}
      {canManage&&<Link href="/intentions"><PulseIcon name="edit" label="Edit intentions"/></Link>}
      <button type="button" onClick={()=>{void (realPulseDiscoveryEnabled
        ? realPulseDiscoveryPage(filter,intentionId==="all"?"all":intentionId,{cursor:null,limit}).then(page=>page.items).catch(()=>[])
        : Promise.resolve(pulseDiscoveryAdapter(sessionStorage).groups(account,filter,intentionId==="all"?"all":intentionId,requestLimit,demo.marks.house))
      ).then(rows=>setGroups(rows));}}><PulseIcon name="refresh" label="Refresh"/></button>
    </div>
    {compareLink}
    <div id="pulse-results" role="tabpanel" aria-labelledby={"pulse-tab-"+filter}>
    {!active.length?<section className="pulse-empty">
      <h2>No matching active updates</h2>
      <p>{intentions.length ? "Try another search or browse all homes." : "Check back later or browse all homes."}</p>
      <Link className="cw-pill blue" href="/houses">Browse homes</Link>
    </section>:<div className="pulse-feed-grid">
      {active.map(group=>{
        const home=catalog.find(item=>item.id===group.propertyKey);
        if(!home)return null;
        const photo=statusMedia(group.statuses[0]);
        const savedProperty=savedState.isSaved(home);
        const compared=savedState.isCompared(home);
        return <article key={group.propertyKey} data-unseen={group.unseen>0}>
          <button className="pulse-card-open" type="button" onClick={()=>open(group)}>
            <span className="sr-only">Open {home.name} · </span>
            <span className="pulse-card-category"><PulseIcon name={categoryIcons[group.statuses[0].category]} label={group.statuses[0].category}/></span>
            <span className="pulse-card-state"><PulseIcon name={group.unseen?"unseen":"eye"} label={group.unseen?"Unseen":"Viewed"}/> {group.statuses.length}</span>
            {photo?<Image unoptimized={!group.statuses[0].synthetic} src={photo} alt="" width={640} height={420} sizes="(max-width:640px) 92vw, 33vw"/>:<div className="pulse-card-media">Media unavailable</div>}
          </button>
          <div className="pulse-card-copy">
            <h2>{home.name}</h2>
            <div className="pulse-card-rent">
              £{home.rent}/wk
              {group.statuses[0].synthetic && group.statuses[0].category==="Price reduction" &&
                <s>Previously £{home.rent+5}/wk</s>}
            </div>
            <p>{home.area} · {home.beds} bed</p>
            <p>{group.statuses[0].caption}</p>
            <details className="pulse-explanation"><summary>Why am I seeing this property?</summary>
              <p><strong>{group.explanation.intentionName??"No selected intention"}</strong></p>
              {!!group.explanation.matched.length&&<p>Matched · {group.explanation.matched.join(", ")}</p>}
              {!!group.explanation.preferred.length&&<p>Preferred · {group.explanation.preferred.join(", ")}</p>}
              {!!group.explanation.unmatched.length&&<p>Not matched · {group.explanation.unmatched.join(", ")}</p>}
              {!!group.explanation.unknown.length&&<p>Unknown · {group.explanation.unknown.join(", ")}</p>}
              <p>Budget · {group.explanation.budget} · Location · {group.explanation.location} · Availability · {group.explanation.availability}</p>
            </details>
            {!realPulseDiscoveryEnabled && group.statuses[0]?.synthetic && <ContactShortcuts home={home}/>}
            <div className="pulse-card-actions">
              <button type="button" aria-pressed={savedProperty} onClick={()=>toggleLibrary(home,"house")}><PulseIcon name={savedProperty?"saved":"save"} label={savedProperty?"Saved":"Save"}/></button>
              <button type="button" aria-pressed={compared} onClick={()=>toggleLibrary(home,"tray")}><PulseIcon name={compared?"added":"compare"} label={compared?"Added":"Compare"}/></button>
              <Link onNavigate={rememberFeed} href={`/houses/demo-${home.id}`}><PulseIcon name="home" label="Details"/></Link>
              <button type="button" onClick={()=>open(group)}><PulseIcon name="play" label="View updates"/></button>
            </div>
          </div>
        </article>;
      })}
    </div>}
    </div>
      {!realPulseDiscoveryEnabled&&<details className="pulse-scenarios"><summary>Preview controls</summary><label>Test invalidation
        <select value="active" onChange={e=>{
          try {
            sessionStorage.setItem("kw.pulse.discovery.scenario",e.target.value);
            window.setTimeout(()=>{
              void (realPulseDiscoveryEnabled
                ? realPulseDiscoveryPage(filter,intentionId==="all"?"all":intentionId,{cursor:null,limit}).then(page=>page.items).catch(()=>[])
                : Promise.resolve(pulseDiscoveryAdapter(sessionStorage).groups(account,filter,intentionId==="all"?"all":intentionId,requestLimit,demo.marks.house))
              ).then(setGroups);
            },100);
          } catch {}
        }}>
          <option value="active">Active statuses</option>
          <option value="expired">Expired oak status</option>
          <option value="withdrawn">Withdrawn mill status</option>
          <option value="restricted">Restricted maple status</option>
          <option value="revoked">Revoked oak publisher</option>
          <option value="property-unavailable">Unavailable quay property</option>
          <option value="property-deleted">Deleted maple record</option>
        </select>
      </label></details>}
    {realPulseDiscoveryEnabled&&active.length>=limit&&<button className="pulse-load" type="button" onClick={()=>setLimit(value=>value+6)}>Load more</button>}
    {!selected&&message&&<p className="pulse-notice" role="status">{message}</p>}
    </div>}
    {selected&&status&&current&&<dialog ref={dialog} className="pulse-viewer" aria-label={`${current.name} Pulse viewer`}
      onCancel={event=>{event.preventDefault();close();}}
      onTouchStart={event=>{
        if(event.touches.length!==1) return;
        touch.current={x:event.touches[0].clientX,y:event.touches[0].clientY};
      }}
      onTouchEnd={event=>{
        const start=touch.current;
        touch.current=null;
        if(!start) return;
        const end=event.changedTouches[0];
        const dx=end.clientX-start.x;
        const dy=end.clientY-start.y;
        if((event.target as HTMLElement).closest(".pulse-viewer-copy"))return;
        if(Math.abs(dy)>70&&Math.abs(dy)>Math.abs(dx)) {close();return;}
        if(Math.abs(dx)>50&&Math.abs(dx)>2*Math.abs(dy)) step(dx<0?1:-1);
      }}
      onKeyDown={event=>{
        if((event.target as HTMLElement).closest("textarea,select,input,summary"))return;
        if(event.key==="ArrowLeft")step(-1);
        if(event.key==="ArrowRight")step(1);

        if(event.key===" " && event.target===event.currentTarget){event.preventDefault();setPaused(value=>!value);}
      }}>
      <button type="button" className="pulse-viewer-close" onClick={close} aria-label="Close Pulse viewer"><PulseIcon name="close" label="Close"/></button>
      <div className="pulse-viewer-progress" aria-label="Status progress">
        {selected.statuses.map((item,index)=><button key={item.id} aria-label={`Status ${index+1}`} aria-current={index===statusIndex?"step":undefined}
          onClick={()=>setStatusIndex(index)}><span /></button>)}
      </div>
      <div className="pulse-viewer-layout">
        <div className="pulse-viewer-media"
          onPointerDown={()=>setHolding(true)}
          onPointerUp={()=>setHolding(false)}
          onPointerCancel={()=>setHolding(false)}
          onPointerLeave={()=>setHolding(false)}>
          {!status.synthetic && status.media[0]?.kind==="video" ?
            <video controls playsInline aria-label={status.media[0].alt} src={`/api/pulse-media/${encodeURIComponent(status.media[0].id)}?status=${encodeURIComponent(status.id)}`}/> :
          statusMedia(status)?<Image unoptimized={!status.synthetic} src={statusMedia(status)!} alt={status.media[0]?.alt||`${current.name} update`} width={900} height={1200} priority/>:
            <div role="status">Media unavailable · Property details remain accessible</div>}
        </div>
        <div className="pulse-viewer-copy">
          <div className="pulse-step">
            <button type="button" aria-label="Previous update" onClick={()=>step(-1)}>‹</button>
            <span aria-live="polite">{statusIndex+1} / {selected.statuses.length}</span>
            <button type="button" aria-label="Next update" onClick={()=>step(1)}>›</button>
          </div>
          <small><strong className="pulse-tag"><PulseIcon name={categoryIcons[status.category]} label={status.category}/></strong>{status.synthetic?" · Example":""}</small>
          <h2>{current.name} <span>£{current.rent}/wk</span></h2>
          <p>{current.area} · {current.beds} bed</p>
          <p className="pulse-viewer-caption">{status.caption}</p>
          <div className="pulse-direct">
            <Link onNavigate={rememberFeed} href={`/houses/demo-${current.id}`}><PulseIcon name="home" label="View property"/></Link>
            <button type="button" aria-pressed={savedState.isSaved(current)} onClick={()=>toggleLibrary(current,"house")}><PulseIcon name={savedState.isSaved(current)?"saved":"save"} label={savedState.isSaved(current)?"Saved":"Save"}/></button>
            <button type="button" aria-pressed={savedState.isCompared(current)} onClick={()=>toggleLibrary(current,"tray")}><PulseIcon name={savedState.isCompared(current)?"added":"compare"} label={savedState.isCompared(current)?"Added":"Compare"}/></button>
            {previewActions && propertyWatchingEnabled && !realPropertyWatchingEnabled &&
              <PulseWatch key={JSON.stringify([account,current.id])} account={account} home={current.id} pause={()=>setPaused(true)}/>}
          </div>
          {previewActions && <ContactShortcuts key={current.id} home={current} pause={()=>setPaused(true)}/>}
          {compareLink}
          {message&&<p role="status">{message}</p>}
          {status.media[0]?.kind!=="video"&&<button type="button" className="pulse-viewer-pause" onClick={()=>setPaused(value=>!value)} aria-pressed={paused}>
            <PulseIcon name={paused?"play":"pause"} label={paused?"Resume playback":"Pause playback"}/>
          </button>}
          <p className="kw-caption">{status.publisher.label} · {status.publisher.verification} · Published {new Date(status.publishedAt).toLocaleString("en-GB")} · Ends {new Date(status.expiresAt).toLocaleString("en-GB")}</p>
        <div className="pulse-viewer-actions">
          <button type="button" onClick={()=>stepProperty(-1)}><PulseIcon name="back" label="Previous property"/></button>
          <button type="button" onClick={()=>stepProperty(1)}><PulseIcon name="next" label="Next property"/></button>
          <button type="button" onClick={()=>void share(false)}><PulseIcon name="link" label="Share property"/></button>
          <button type="button" onClick={()=>void share(true)}><PulseIcon name="share" label="Share status"/></button>
          <button type="button" onClick={hide}><PulseIcon name="hide" label="Hide property"/></button>
        </div>
        {previewActions && <PulseHousehold key={JSON.stringify([account,current.id,status.id])}
          account={account} home={current.id} statusId={status.id} expiresAt={status.expiresAt} pause={()=>setPaused(true)}/>}
        <details onToggle={e=>{if(e.currentTarget.open)setPaused(true);}}><summary>Preference feedback</summary>
          <label>Reason<select value={feedback} onChange={e=>setFeedback(e.target.value as PulseDiscoveryFeedback)}>
            {([
              ["too_expensive","Too expensive"],["wrong_location","Wrong location"],["insufficient_bedrooms","Insufficient bedrooms"],
              ["wrong_property_type","Wrong property type"],["unsuitable_availability","Unsuitable availability"],["already_seen","Already seen"],
              ["not_interested_update","Not interested in this update"],["not_interested_property","Not interested in this property"],["misleading","Misleading information"],
            ] as const).map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select></label>
          <button type="button" onClick={submitFeedback}>Save preview feedback</button>
        </details>
        <details onToggle={e=>{if(e.currentTarget.open)setPaused(true);}}><summary>Report status</summary>
          <label>Reason<textarea rows={2} maxLength={500} value={reportReason} onChange={e=>setReportReason(e.target.value)} /></label>
          <button type="button" disabled={!reportReason.trim()} onClick={submitReport}>Submit preview report</button>
        </details>
        </div>
      </div>
    </dialog>}
  </>;
}

export function PulseDiscoveryCarousel() {
  return <PulseDiscoveryFeed carousel />;
}
