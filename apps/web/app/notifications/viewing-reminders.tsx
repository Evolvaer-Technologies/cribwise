"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../account-session";
import { useExperience } from "../account/role";
import { catalog } from "../houses/catalog";
import { reminderDue } from "../viewings/model";
import { useViewingPreview } from "../viewings/preview";

export function ViewingReminders() {
  const { profile } = useAccount();
  const role = useExperience();
  const store = useViewingPreview();
  const [now, setNow] = useState(Date.now);
  const enabled = !!profile?.userId && !!store && ["renter","agent","landlord"].includes(role);
  useEffect(()=>{
    if (!enabled) return;
    const timer = window.setInterval(()=>setNow(Date.now()),15000);
    return ()=>window.clearInterval(timer);
  },[enabled]);
  if (!enabled || !store) return null;

  const due = catalog.flatMap(home=>{
    const viewing = store.threads[home.id]?.viewing;
    return home.origin==="demo" && viewing && reminderDue(viewing,now)
      ? [{home, date:new Date(viewing.start)}] : [];
  }).sort((a,b)=>a.date.getTime()-b.date.getTime());
  if (!due.length) return null;
  return <section className="view-alerts" aria-label="Example viewing reminders">
    <h2>Viewings within 24 hours · Preview</h2>
    {due.map(({home,date})=>
      <Link key={home.id} href={"/viewings#viewing-"+home.id}>
        <strong>{home.name}</strong>
        <time dateTime={date.toISOString()}>
          {date.toLocaleString("en-GB",{weekday:"short",hour:"2-digit",minute:"2-digit"})} · local time →
        </time>
      </Link>)}
  </section>;
}
