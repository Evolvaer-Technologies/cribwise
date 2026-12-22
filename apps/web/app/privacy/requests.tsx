"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase-browser";
import { useAccount } from "../account-session";

type Request = {id:string; kind:string; state:string; reason:string|null};
export function Requests() {
  const {profile}=useAccount();
  const [items,setItems]=useState<Request[]>([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  async function update(kind:string|null=null,cancel:string|null=null) {
    if(!supabase || busy) return;
    setBusy(true);
    try {
      const {data,error}=await supabase.rpc("cribwise_privacy_requests",{p_kind:kind,p_cancel:cancel});
      if(error || !Array.isArray(data)) throw Error();
      setItems(data);
      setNotice(kind?"Request recorded. Use the reference below for correspondence.":cancel?"Request cancelled.":data.length?"":"No requests.");
    } catch { setNotice("Requests unavailable. Please use the contact address above."); }
    finally {setBusy(false);}
  }
  if(!profile?.userId) return null;
  return <details onToggle={e=>{if(e.currentTarget.open) void update();}}>
    <summary>Manage privacy requests</summary>
    <p>These requests start a staff review. Send details using the contact above with your reference. For account deletion, the separate confirmation and grace period still apply.</p>
    <form onSubmit={e=>{e.preventDefault();void update(String(new FormData(e.currentTarget).get("kind")));}}>
      <label>Request type <select name="kind">{["access","correction","export","deletion","retention"].map(k=><option key={k}>{k}</option>)}</select></label>
      <button disabled={busy} className="button">Submit request</button>
    </form>
    <p role="status">{notice}</p>
    {items.map(item=><article key={item.id}>
      <p>{item.kind} · {item.state} · <code>{item.id}</code></p>
      {item.reason && <p>{item.reason}</p>}
      {["requested","reviewing"].includes(item.state) && <button className="button" disabled={busy}
        onClick={()=>void update(null,item.id)}>Cancel request</button>}
    </article>)}
  </details>;
}
