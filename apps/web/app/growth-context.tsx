"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { growth, growthEnabled, measure, preferences, publishedScope, type GrowthSource } from "@/lib/growth";
import { useAccount } from "./account-session";

export function GrowthContext({homes}:{homes:GrowthSource[]}) {
  if(!growthEnabled || !publishedScope(homes)) return null;
  return <Context key={homes.map(h=>h.id).join(",")} homes={homes}/>;
}
function Context({homes}:{homes:GrowthSource[]}) {
  const {profile}=useAccount();
  const account=profile?.userId;
  const compare=homes.length>1;
  const [consent,setConsent]=useState(false);
  const [variant,setVariant]=useState<string>();
  const [notice,setNotice]=useState("");
  const link=useRef<HTMLAnchorElement>(null);
  const event=useRef("");
  const inputs=useRef(homes).current;
  useEffect(()=>{
    if(!account) return;
    let active=true;
    void (async()=>{
      const status=await preferences();
      if(!active || !status.enabled || !status.analytics) return;
      setConsent(true);
      event.current ||= crypto.randomUUID();
      await measure(compare?"compare":"view",inputs,event.current);
      if(!active || !compare || !status.experiments) return;
      const result=await growth("assign",publishedScope(inputs)!);
      if(active && ["control","specific"].includes(result.variant)) setVariant(result.variant);
    })().catch(()=>{});
    return ()=>{active=false;};
  },[account,compare,inputs]);
  useEffect(()=>{
    if(!variant || !link.current || typeof IntersectionObserver==="undefined") return;
    let visible=false;
    function checkVisibility() {
      if(visible && document.visibilityState==="visible"){
        document.removeEventListener("visibilitychange",checkVisibility);
        observer.disconnect();
        void growth("expose",publishedScope(inputs)!).catch(()=>{});
      }
    }
    const observer=new IntersectionObserver(entries=>{
      visible=entries.some(x=>x.isIntersecting && x.intersectionRatio>=0.5);
      checkVisibility();
    },{threshold:0.5});
    document.addEventListener("visibilitychange",checkVisibility);
    observer.observe(link.current);
    return ()=>{
      document.removeEventListener("visibilitychange",checkVisibility);
      observer.disconnect();
    };
  },[variant,inputs]);
  if(!account) return compare?<Link href="/tools/rent">Explore the rent calculator</Link>:null;
  return <section className="empty-area">
    {compare && <Link href="/tools/rent" ref={link} onClick={()=>{if(consent) void measure("tool_opened",homes);}}>
      {variant==="specific"?"Check weekly rent against contract totals":"Explore the rent calculator"}
    </Link>}
    {compare && consent && <details><summary>Share an optional decision outcome</summary>
      <div className="actions">{(["chosen","shortlisted","undecided"] as const).map(value=>
        <button className="print-button" key={value} onClick={async()=>{
          setNotice(await measure(value,homes)?"Outcome recorded.":"Outcome unavailable.");
        }}>{value}</button>)}</div>
    </details>}
    <details><summary>{compare?"Rate this comparison":"Report intelligence accuracy"}</summary>
      <p>Submitted separately for review, with your account and a published listing reference. Feedback cannot verify or change a fact.</p>
      <div className="actions">{["useful","unclear","incorrect","outdated"].map(rating=>
        <button type="button" className="print-button" key={rating} onClick={async()=>{
          try {
            await growth("feedback",{context:compare?"comparison":"intelligence",rating,listingIds:homes.map(h=>h.id)});
            setNotice("Feedback sent for review.");
          } catch {setNotice("Feedback unavailable.");}
        }}>{rating}</button>)}</div>
    </details>
    <p role="status">{notice}</p>
  </section>;
}
