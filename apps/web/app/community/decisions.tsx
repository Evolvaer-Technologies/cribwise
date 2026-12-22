"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase-browser";
import { communityRepository } from "@/lib/community";
import { useAccount } from "../account-session";

type Notice = {id:string; category:string; resolution:string; resolved_at:string; appeal:string|null; decision:string|null; can_appeal:boolean};
export function Decisions() {
  const {profile}=useAccount();
  const user=profile?.userId;
  const [version,refresh]=useState(0);
  const [notice,setNotice]=useState("");
  const [items,setItems]=useState<Notice[]>([]);
  useEffect(()=>{
    let active=true;
    if(user && supabase) void Promise.resolve(supabase.rpc("cribwise_contributor_notices")).then(result=>{
      if(result.error) throw Error();
      if(active) setItems(Array.isArray(result?.data)?result.data:[]);
    }).catch(()=>{if(active) setNotice("Moderation notices unavailable.");});
    return ()=>{active=false;};
  },[user,version]);
  if(!user) return null;
  if(!items.length) return notice?<p role="status">{notice}</p>:null;
  return <details className="empty-area">
    <summary>Moderation notices ({items.length})</summary>
    <p role="status">{notice}</p>
    {items.map(item=><article key={item.id}>
      <h3>{item.category.replaceAll("_"," ")} · {item.resolved_at.slice(0,10)}</h3>
      <p>Restriction reason · {item.resolution}</p>
      {item.appeal && <p>Appeal {item.appeal} {item.decision}</p>}
      {item.can_appeal && <form onSubmit={event=>{
        event.preventDefault();
        const reason=String(new FormData(event.currentTarget).get("reason"));
        if(supabase) void communityRepository(supabase,user).write({op:"appeal",reportId:item.id,reason})
          .then(()=>{ setNotice("Appeal submitted."); refresh(v=>v+1); })
          .catch(()=>setNotice("Appeal unconfirmed. Refresh before retrying."));
      }}>
        <label>Why should this decision be reconsidered? <input required name="reason" maxLength={600}/></label>
        <button className="button">Request independent review</button>
      </form>}
    </article>)}
  </details>;
}
