"use client";

import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase-browser";
import { Analytics } from "./analytics";
import { Operations, operationPermissions } from "./operations";
import { useAccount } from "@/app/account-session";

type Session = {environment:"live"|"fixture"; data:string[]};
type Row = Record<string,unknown>;
type Request = {name:string; args:Row};
const panels = [
  ["Dashboard","dashboard"],["Support","support"],["Catalogue","catalogue","evidence"],
  ["Identity","review","merge","reverse"],["Evidence","correct","expire","dispute","reprocess"],["Audit","audit"],["Operational tools",...operationPermissions],["Growth","analytics"],
];
const marks = ["correct","dispute","expire","reprocess"];
const label = (s:string)=>s.replaceAll("_"," ");
const ticket = <label>Ticket reference<input name="ticket" required pattern="[A-Z]{2,8}-[0-9]{1,12}" placeholder="OPS-123" /></label>;
const field = (name:string,title:string)=><label>{title}<input name={name} required autoComplete="off" /></label>;
const revision = <label>Revision<input type="number" min="1" required name="revision" /></label>;

export function Console() {
  const {profile}=useAccount();
  const [session,setSession]=useState<Session>();
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    if(!session) return;
    const lock=()=>setSession(undefined);
    const timer=setTimeout(lock,9*60*1000);
    window.addEventListener("pagehide",lock);
    return ()=>{ clearTimeout(timer); window.removeEventListener("pagehide",lock); };
  },[session]);
  async function verify(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!supabase || busy) return;
    const code=String(new FormData(e.currentTarget).get("code"));
    e.currentTarget.reset();
    setBusy(true);
    setNotice("");
    try {
      const factors=await supabase.auth.mfa.listFactors();
      const factor=factors.data?.totp.find(f=>f.status==="verified");
      if(!factor) throw Error();
      const verified=await supabase.auth.mfa.challengeAndVerify({factorId:factor.id,code});
      if(verified.error) throw Error();
      const result=await supabase.rpc("cribwise_admin_overview",{p_view:"session"});
      if(result.error || !Array.isArray(result.data?.data) || !["fixture","live"].includes(result.data.environment)) throw Error();
      setSession(result.data);
    } catch { setNotice("Access unavailable. Check your enrolled authenticator and permissions."); }
    finally { setBusy(false); }
  }
  if(!profile?.userId) return <p>Sign in with your staff account to continue.</p>;
  if(session) return <Workspace session={session} lock={()=>setSession(undefined)} />;
  return <>
    <h1>Staff verification</h1>
    <form onSubmit={verify}>
      <label>Authenticator code<input required name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"/></label>
      <button disabled={busy}>Verify access</button>
    </form>
    <p role="status">{notice}</p>
  </>;
}

function Workspace({session,lock}:{session:Session;lock:()=>void}) {
  const can=(key:string)=>session.data.includes(key);
  const tabs=panels.filter(([, ...permissions])=>permissions.some(can));
  const [tab,setTab]=useState(tabs[0][0]);
  const [action,setAction]=useState(marks.find(can) ?? "");
  const [mode,setMode]=useState(can("review")?"queue":can("reverse")?"merge":"approve");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [rows,setRows]=useState<Row[]>([]);
  const [page,setPage]=useState<Request>();
  const offset=Number(page?.args.p_offset ?? 0);
  function clear() { setRows([]); setPage(undefined); setNotice(""); }
  async function run(name:string,args:Row,paged=false) {
    if(busy || !supabase) return;
    setBusy(true);
    clear();
    try {
      const {data,error}=await supabase.rpc("cribwise_admin_"+name,args);
      if(error?.code==="42501" || error?.code==="PGRST301") return lock();
      if(error) throw Error();
      const result=name==="overview"?data.data:data;
      if(name==="overview" && data.environment!==session.environment) return lock();
      const records=Array.isArray(result)?result:[typeof result==="object"?result:{request_id:result}];
      setRows(records);
      if(paged) setPage({name,args});
      setNotice(!records.length?"No matching records.":
        name==="contributor_verification" && data.status==="cleanup_pending"
          ?"Decision queued. It will apply after document cleanup; refresh the queue to check its status.":
        name==="match" || name==="evidence"?"Action recorded. Refresh the queue or search to review the change.":"");
    } catch { setNotice("Request unavailable. Check the reference and refresh before retrying."); }
    finally { setBusy(false); }
  }
  const overview=(view:string)=>run("overview",{p_view:view});
  useEffect(()=>{
    if(tab==="Dashboard" || tab==="Audit") void overview(tab.toLowerCase());
  },[tab]);
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const get=(key:string)=>String(data.get(key) ?? "").trim();
    const p_ticket=get("ticket");
    if(tab==="Catalogue") return void run("search",{p_kind:get("kind"),p_query:get("query"),p_offset:0},true);
    if(tab==="Support") return void run("support",{p_ticket,p_account:get("account"),p_action:get("action")});
    if(tab==="Identity") {
      if(mode==="queue" || mode==="merge") return void run("matches",{p_mode:mode,p_offset:0},true);
      if(mode==="contributors") return void run("contributor_verification",{p_action:"queue",p_ticket:null,p_account:null,p_listing_id:null});
      if(mode==="role-requests") return void run("contributor_role",{p_action:"queue",p_ticket:null,p_request:null,p_offset:0},true);
      if(mode==="role-action") {
        const p_action=get("action"),p_request=get("request");
        if(window.confirm("Confirm "+p_action+" for role request "+p_request+"?"))
          void run("contributor_role",{p_action,p_ticket,p_request,p_offset:0});
        return;
      }
      if(mode==="contributor-action") {
        const p_action=get("action");
        return void run("contributor_verification",{p_action,p_ticket,p_account:get("account"),p_listing_id:get("listing")});
      }
      const p_action=get("action");
      if(mode==="new") return void run("match",{p_ticket,p_action,p_alias:get("alias"),p_canonical:get("canonical"),
        p_evidence:get("evidence"),p_revision:Number(get("revision"))});
      if(window.confirm("Confirm "+p_action+" for request "+get("previous")+"?"))
        void run("match",{p_ticket,p_action,p_previous:get("previous")});
      return;
    }
    let p_value:unknown=null;
    if(action==="correct") {
      try { p_value=JSON.parse(get("value")); }
      catch { return setNotice("Enter a JSON number, boolean or quoted text."); }
    }
    if(window.confirm("Confirm "+action+" for evidence "+get("id")+" revision "+get("revision")+"?"))
      void run("evidence",{p_action:action,p_ticket,p_id:get("id"),p_revision:Number(get("revision")),p_value});
  }
  return <>
    <header>
      <h1>Operations</h1>
      {session.environment==="fixture"?<strong className="fixture">Development fixtures</strong>:<strong>Live platform data</strong>}
      <button onClick={lock}>Lock console</button>
    </header>
    <fieldset disabled={busy}>
      <nav aria-label="Administration">{tabs.map(([name])=>
        <button key={name} aria-pressed={tab===name} onClick={()=>{ if(tab!==name){clear(); setTab(name);} }}>{name}</button>)}</nav>
      <h2>{tab}</h2>
      {tab==="Growth"?<Analytics lock={lock}/>:tab==="Operational tools"?<Operations permissions={session.data} lock={lock} />:(tab==="Dashboard" || tab==="Audit")?<div className="actions">
        <button onClick={()=>void overview(tab.toLowerCase())}>Refresh</button>
        <p>{tab==="Audit"?"Latest 100 events":"Worker activity reflects recorded jobs. A missing success time means health is unknown."}</p>
      </div>:<form key={tab} onSubmit={submit}>
        {tab==="Support" && <>
          {field("account","Account ID")}{ticket}
          <label>Case action<select name="action"><option>inspect</option><option>open</option><option>escalate</option><option>resolve</option></select></label>
        </>}
        {tab==="Catalogue" && <>
          <label>Record type<select name="kind">
            {can("catalogue") && <><option>properties</option><option>units</option><option>offers</option></>}
            {can("evidence") && <option>evidence</option>}
          </select></label>
          <label>Search public records<input name="query" minLength={2} maxLength={100} required/></label>
        </>}
        {tab==="Identity" && <>
          <label>Workflow<select value={mode} onChange={e=>{clear();setMode(e.target.value);}}>
            {can("review") && <><option value="queue">Review queue</option><option value="new">Flag a match</option></>}
            {can("reverse") && <option value="merge">Active merges</option>}
            <option value="approve">Decide or reverse</option>
            {can("review") && <><option value="contributors">Contributor verification queue</option><option value="contributor-action">Contributor decision</option>
              <option value="role-requests">Contributor role change queue</option><option value="role-action">Contributor role decision</option></>}
          </select></label>
          {mode==="new" && <>
            {field("alias","Duplicate ID")}{field("canonical","Canonical ID")}{field("evidence","Evidence ID")}{revision}{ticket}
            <label>Reason<select name="action"><option>ambiguous</option><option>conflict</option></select></label>
          </>}
          {mode==="approve" && <>
            {field("previous","Queue or merge request ID")}{ticket}
            <label>Decision<select name="action">
              {can("review") && <option>reject</option>}{can("merge") && <option>merge</option>}{can("reverse") && <option>reverse</option>}
            </select></label>
          </>}
          {mode==="contributor-action" && <>
            {field("account","Contributor account ID")}
            {field("listing","Listing ID")}
            {ticket}
            <label>Decision<select name="action">
              <option value="approve">Approve contributor identity</option>
              <option value="reject">Reject contributor identity</option>
              <option value="revoke">Revoke contributor identity</option>
              <option value="verify_authority">Verify authority over this listing</option>
              <option value="revoke_authority">Revoke listing authority</option>
            </select></label>
            <p>A house badge requires separate verification of identity and authority over that specific listing.</p>
          </>}
          {mode==="role-action" && <>
            {field("request","Role request ID")}{ticket}
            <label>Decision<select name="action"><option value="approve">Approve</option><option value="reject">Reject</option></select></label>
            <p>Review the request independently. Approval resets contributor verification and all listing authority.</p>
          </>}
        </>}
        {tab==="Evidence" && <>
          {field("id","Evidence ID")}{revision}{ticket}
          <label>Action<select value={action} onChange={e=>setAction(e.target.value)}>
            {marks.filter(can).map(m=><option key={m}>{m}</option>)}
          </select></label>
          {action==="correct" && field("value","Corrected JSON scalar")}
        </>}
        <button>{tab==="Catalogue"?"Search":"Continue"}</button>
      </form>}
      <p role="status">{busy?"Working…":notice}</p>
      <div className="records">
        {rows.map((row,i)=>tab==="Dashboard"?Object.entries(row).map(([key,value])=>
          <dl className="metric" key={key}><dt>{label(key)}</dt><dd>{String(value??"Unknown")}</dd></dl>):
          <dl key={i}>
            {Object.entries(row).map(([key,value])=>
              <div key={key}><dt>{label(key)}</dt><dd>{String(value??"—")}</dd></div>)}
            {typeof row.documentObjectKey==="string" && (
              <div>
                <dt>verification document</dt>
                <dd><button type="button" disabled={busy} onClick={async()=>{
                  if(!supabase) return;
                  const {data,error}=await supabase.storage
                    .from("contributor-verification")
                    .createSignedUrl(row.documentObjectKey as string,300);
                  if(error) setNotice("Document unavailable.");
                  else if(data?.signedUrl) window.open(data.signedUrl,"_blank","noopener,noreferrer");
                }}>Open private document</button></dd>
              </div>
            )}
          </dl>)}
      </div>
      {page && <div className="actions">{[-25,25].map(delta=>
        <button key={delta} disabled={delta<0?!offset:rows.length<25 || offset>=10000}
          onClick={()=>void run(page.name,{...page.args,p_offset:offset+delta},true)}>{delta<0?"Previous":"Next"}</button>)}</div>}
    </fieldset>
  </>;
}
