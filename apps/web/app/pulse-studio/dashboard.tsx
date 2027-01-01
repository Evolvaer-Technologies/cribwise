"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PulseRecord } from "@evolvaer/contracts";
import { useAccount } from "../account-session";
import { PulseHomeStatus } from "../pulse-home-status";
import { listingPhoto } from "../houses/catalog";
import { blocked, examples, realPublishingEnabled, simulator, type Professional } from "./service";

export function StudioSummary({role}:{role:Professional}) {
  const account=useAccount().profile?.userId;
  const [rows,set]=useState<PulseRecord[]|null>();
  useEffect(()=>{
    if(!account || realPublishingEnabled) return;
    function read() {
      try { if(account) set(simulator(account,role,sessionStorage).list()); }
      catch { set(null); }
    }
    read();
    const timer=setInterval(read,5000);
    return ()=>clearInterval(timer);
  },[account,role]);
  const properties=examples(role).filter(property=>!blocked(property,role));
  const active=rows?.filter(r=>r.state==="published" && r.moderation==="clear");
  return <section className="claim-panel portfolio-studio" aria-label="Pulse Studio">
    <div className="portfolio-heading">
      <h2>Pulse Studio</h2>
      <Link href="/pulse-studio">Manage statuses →</Link>
    </div>
    {realPublishingEnabled ? <p>Open Studio to review property permissions.</p> :
      rows && active ? <>
        <p>Simulation only · {active.length} active · {rows.filter(r=>r.state==="draft").length} drafts</p>
        <div className="portfolio-stories pulse-home-grid" role="group" aria-label="Example property updates">
          <Link href="/pulse-studio#create"><PulseHomeStatus variant="create"/>Create Pulse</Link>
          {properties.map(({home})=>{
            const count=active.filter(row=>row.listingId===home.id).length;
            return <Link key={home.id} href={`/pulse-studio#${count?"updates":"example"}-${home.id}`}
              aria-description={count?"Manage simulated updates":"Create a simulated update"}>
              <PulseHomeStatus imageUrl={listingPhoto(home.image)} activeStatusCount={count}/>
              {home.name}
              <small>£{home.rent}/wk · {home.area.split(",")[0]}</small>
              <small>{count?`${count} active`:"+ Add update"}</small>
            </Link>;
          })}
        </div>
      </> : <p role="status">{rows===null?"Studio storage unavailable":"Loading Studio…"}</p>}
  </section>;
}
