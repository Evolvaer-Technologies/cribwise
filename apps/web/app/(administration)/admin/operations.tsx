import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase-browser";
import { reportCategories } from "@/lib/report-categories";

const workflows = [
  ["moderation","reports","Reported contributions"],["moderation","moderate","Decide report"],
  ["appeals","appeals","Appeals queue"],["appeals","decide","Decide appeal"],
  ["jobs","jobs","Background jobs"],["retry","retry","Retry failed job"],
  ["providers","providers","Provider health and licensing"],["ai","ai","AI usage and evaluations · 7 days"],
  ["billing","billing","Inspect purchase"],["billing","price","Inspect price"],["billing","pause_price","Pause price"],
  ["entitlements","entitlements","Inspect entitlement grant"],["entitlements","revoke_grant","Revoke entitlement grant"],
  ["organisations","organisations","Inspect organisation"],["organisations","suspend_org","Suspend organisation"],
  ["partners","partners","Inspect partner"],["partners","suspend_partner","Suspend partner"],["partners","withdraw_offer","Withdraw offer"],
  ["flags","flags","Rollout settings"],["flags","rollout","Set rollout"],["flags","disable","Emergency disable"],
  ["privacy","privacy","Privacy requests"],["privacy","resolve","Update privacy request"],
];
export const operationPermissions = [...new Set(workflows.map(([permission])=>permission))];
const changes = ["moderate","decide","retry","pause_price","revoke_grant","suspend_org","suspend_partner","withdraw_offer","rollout","disable","resolve"];
const paged = ["reports","appeals","privacy","jobs","providers","ai"];
const titles: Record<string,string> = {
  billing:"Purchase", price:"Price", pause_price:"Price", entitlements:"Grant", revoke_grant:"Grant",
  organisations:"Organisation", suspend_org:"Organisation", partners:"Partner", suspend_partner:"Partner",
  withdraw_offer:"Offer", moderate:"Report", decide:"Report", retry:"Job", resolve:"Privacy request",
};

export function Operations({permissions,lock}:{permissions:string[];lock:()=>void}) {
  const allowed=workflows.filter(([permission])=>permissions.includes(permission));
  const [action,select]=useState(allowed[0][1]);
  const [records,setRecords]=useState<Record<string,unknown>[]>([]);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState<Record<string,string>>({});
  const [offset,setOffset]=useState(0);
  const change=changes.includes(action);
  const review=action==="moderate" || action==="decide";
  const name=allowed.find(([,key])=>key===action)?.[2];
  async function load(input:Record<string,string>,start=0) {
    if (!supabase || busy) return;
    setBusy(true);
    setRecords([]);
    setNotice("");
    try {
      const {data,error}=await supabase.rpc("cribwise_operations",{p_action:action,p_input:{...input,offset:start}});
      if(error?.code==="42501" || error?.code==="PGRST301") return lock();
      if(error || !data) throw Error();
      setOffset(start);
      setQuery(input);
      setRecords(Array.isArray(data)?data:[data]);
      setNotice(change?"Action recorded.":data.length===0?"No records for this selection.":"");
    } catch { setNotice("Operation unavailable. Refresh the record and check its state before retrying."); }
    finally { setBusy(false); }
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields:Record<string,string>={};
    new FormData(event.currentTarget).forEach((value,key)=>{if(String(value).trim()) fields[key]=String(value).trim();});
    if(change && !window.confirm([name,fields.id ?? fields.feature,fields.decision,fields.ticket].filter(Boolean).join(" · ")+"?")) return;
    void load(fields);
  }
  return <fieldset disabled={busy}>
    <label>Workflow<select value={action} onChange={event=>{
      select(event.target.value); setNotice("");setRecords([]);setOffset(0);
    }}>{allowed.map(([,key,title])=><option key={key} value={key}>{title}</option>)}</select></label>
    {action==="jobs" && <p>Filter by failed to inspect dead letters. Only failed jobs can be retried.</p>}
    {action==="ai" && <p>Each attempt counts once. Estimated USD excludes unpriced attempts. Evaluation scores are grouped by suite.</p>}
    {action==="providers" && <p>Availability is unknown after 15 minutes without a probe. Quota values reflect the last sample.</p>}
    {action==="resolve" && <p>Use the same ticket throughout review. Confirm secure fulfilment separately before closing. This action records status only.</p>}
    {review && <p>The contributor sees the reason for a restriction or appeal outcome. Omit reporter and staff identities.</p>}
    <form key={action} onSubmit={submit}>
      {titles[action] && <label>{titles[action]} ID<input required name="id" autoComplete="off"/></label>}
      {(action==="reports" || action==="appeals") && <label>Category<select name="category">
        <option value="">All</option>{reportCategories.map(c=><option key={c} value={c}>{c.replaceAll("_"," ")}</option>)}
      </select></label>}
      {(review || action==="rollout") && <label>Current revision<input name="revision" required type="number" min="1"/></label>}
      {(review || action==="resolve") && <>
        <label>Decision<select name="decision">{(action==="moderate"?["dismiss","hide"]:action==="decide"?["restore","uphold"]:
          ["reviewing","fulfilled","declined"]).map(d=><option key={d}>{d}</option>)}</select></label>
        <label>Reason<input name="reason" minLength={5} maxLength={review?600:300} required={review}/></label>
      </>}
      {(action==="jobs" || action==="retry") && <label>Job type<select name="kind">
        {!change && <option value="">All</option>}<option>enrichment</option><option>extraction</option><option>notification</option>
      </select></label>}
      {action==="jobs" && <label>Status<select name="status"><option value="">All</option>
        {["queued","running","retry","failed","cancelled","succeeded"].map(s=><option key={s}>{s}</option>)}
      </select></label>}
      {(action==="rollout" || action==="disable") && <label>Feature<select name="feature">
        {operationPermissions.filter(x=>x!=="flags").map(x=><option key={x}>{x}</option>)}
      </select></label>}
      {action==="rollout" && <label>Eligible staff (%)<input name="percentage" type="number" min="0" max="100" required/></label>}
      {change && <label>Ticket reference<input name="ticket" required pattern="[A-Z]{2,8}-[0-9]{1,12}" placeholder="OPS-123"/></label>}
      <button>{change?"Review and confirm":"Load records"}</button>
    </form>
    <p role="status">{busy?"Working…":notice}</p>
    <div className="records">{records.map((row,index)=><dl key={index}>
      {Object.entries(row).map(([key,value])=><div key={key}><dt>{key.replaceAll("_"," ")}</dt>
        <dd>{value===null?"—":String(value)}</dd></div>)}
    </dl>)}</div>
    {paged.includes(action) && <div className="actions">
      {offset>0 && <button onClick={()=>void load(query,offset-25)}>Previous</button>}
      {records.length===25 && offset<10000 && <button onClick={()=>void load(query,offset+25)}>Next</button>}
    </div>}
  </fieldset>;
}
