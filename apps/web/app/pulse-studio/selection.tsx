"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import type { Claim } from "../account/claim-summary";
import { publishedListings, type VerificationListing } from "../profile/verification-listings";

// The account session owns this transient selection. No claim reference in URLs or storage.
export const StudioSelection = createContext<{
  id?:string; select:(id:string)=>void;
}>({ select:()=>{} });

export function CheckPulse({id}:{id:string}) {
  const router=useRouter();
  const selection=useContext(StudioSelection);
  return <button className="cw-pill" onClick={()=>{
    selection.select(id);
    router.push("/pulse-studio#eligibility");
  }}>Check Pulse eligibility</button>;
}

export function ClaimCheck({records}:{records:Claim[]}) {
  const {id}=useContext(StudioSelection);
  const selected=records.find(row=>row.listingId===id);
  const [listing,set]=useState<VerificationListing|null>();
  useEffect(()=>{
    if(!selected) return;
    let current=true;
    const key=selected.listingId;
    void publishedListings(key).then(rows=>{
      if(current) set(rows.find(row=>row.id.toLowerCase()===key) ?? null);
    }).catch(()=>{if(current) set(null);});
    return ()=>{current=false;};
  },[selected]);
  return <section aria-label="Portfolio selection">
    <h3>{!selected?"Claim unavailable": listing===undefined?"Checking listing…":
      listing?listing.name+" · "+listing.area:"Listing unavailable"}</h3>
    {selected && <p>Ref · {selected.listingId.slice(-8)} · Claim {selected.status}</p>}
    <p>Availability and publishing authority unconfirmed. Live publishing disabled.</p>
    <p>Use an example property to try Studio.</p>
  </section>;
}
