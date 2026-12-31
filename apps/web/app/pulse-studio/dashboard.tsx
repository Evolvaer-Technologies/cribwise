"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PulseRecord } from "@evolvaer/contracts";
import { useAccount } from "../account-session";
import { simulator, type Professional } from "./service";

export function StudioSummary({role}:{role:Professional}) {
  const account=useAccount().profile?.userId;
  const [rows,set]=useState<PulseRecord[]|null>();
  useEffect(()=>{
    if(!account) return;
    function read() {
      try { if(account) set(simulator(account,role,sessionStorage).list()); }
      catch { set(null); }
    }
    read();
    const timer=setInterval(read,5000);
    return ()=>clearInterval(timer);
  },[account,role]);
  const active=rows?.filter(r=>r.state==="published");
  return <section className="claim-panel" style={{marginBlock:"1rem"}} aria-label="Pulse Studio">
    <div className="claim-account"><h2>Pulse Studio</h2><strong>Simulation only</strong></div>
    {rows && active ? <>
      <p>{active.length} active · {rows.filter(r=>r.state==="draft").length} drafts</p>
      {active.slice(0,2).map(row=><p key={row.id}>{row.category} · {row.caption.slice(0,50)} · Example engagement: 32 views</p>)}
    </>:<p role="status">{rows===null?"Studio storage unavailable":"Loading Studio…"}</p>}
    <div className="claim-account"><Link href="/pulse-studio#create">Create Pulse →</Link>
      <Link href="/pulse-studio">Manage statuses →</Link></div>
  </section>;
}
