import { z } from "zod";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { calculationVersion, livingPence, type PrivateResidence } from "@evolvaer/contracts";
import { scenarios } from "@/lib/cost-scenarios";
import { supabase } from "@/lib/supabase-browser";

type Entry = { id:string; kind:string; title:string; day:string; notes:string|null; document:string|null; done:boolean };
type Journal = { entries:Entry[]; documents:{id:string; name:string; expires?:string}[] };
const minor = z.int().nonnegative();
const estimate = z.object({ id:z.uuid(), version:z.string(), predicted:minor });
const timestamp = z.iso.datetime({ offset:true });
const costHistory = z.object({
  forecasts:estimate.extend({
    label:z.string(), low:minor.nullable(), high:minor.nullable(), observed_at:timestamp,
  }).array(),
  available:estimate.extend({ observed:timestamp }).array(),
  evaluations:z.object({ id:z.uuid(), month:z.iso.date(), forecast:z.uuid(), actual:minor }).array(),
  plus:z.boolean(),
});
type History = z.infer<typeof costHistory>;
type Choices = { released:boolean; research:{evaluation:string}|null; pilot:{usefulness:number}|null };
const trendRows = z.object({ month:z.iso.date(), total:minor.nullable(), utilities:minor.nullable() }).array();
type Trend = z.infer<typeof trendRows>[number];
const money = (n:number|null) => n === null ? "No record" : "£" + Math.floor(n / 100) + "." + String(n % 100).padStart(2, "0");
const pence = (value: string) => /^0+([.]0{1,2})?$/.test(value) ? 0 : livingPence(value);

const monthLabel = new Intl.DateTimeFormat("en-GB", { month:"short", year:"numeric", timeZone:"UTC" });

function CostComparison({ forecast, result }: {
  forecast: History["forecasts"][number]; result: History["evaluations"][number];
}) {
  const { predicted, low, high } = forecast;
  const { actual, month } = result;
  const difference = actual - predicted;
  const scale = Math.max(predicted, actual, 1);
  return <figure className="cost-compare">
    <figcaption>
      <time dateTime={month.slice(0,7)}>{monthLabel.format(new Date(month))}</time>
      <strong>{difference === 0 ? "Matches forecast" :
        money(Math.abs(difference)) + (difference > 0 ? " over forecast" : " under forecast")}</strong>
    </figcaption>
    {[predicted, actual].map((amount, index) => <div key={index}>
      <span>{index ? "Recorded" : "Forecast"}</span><b>{money(amount)}</b>
      <div aria-hidden="true"><i style={{ width:(amount / scale * 100) + "%" }} /></div>
    </div>)}
    {low !== null && high !== null && <small>
      {actual >= low && actual <= high ? "Within scenario range" : "Outside scenario range"}
    </small>}
  </figure>;
}

export function PostMove({home}:{home:PrivateResidence}) {
  const [journal,setJournal] = useState<Journal>();
  const [history,setHistory] = useState<History>();
  const [choices,setChoices] = useState<Choices>();
  const [trend,setTrend] = useState<Trend[]>([]);
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const active = !home.closedAt;
  const load = useCallback(async (visit = false) => {
    if (!supabase) return;
    const args = { p_home:home.id };
    const [j,h,c] = await Promise.all([
      supabase.rpc("cribwise_home_journal",args),
      supabase.rpc("cribwise_home_history",args),
      supabase.rpc("cribwise_living_choices",{...args,p_visit:visit}),
    ]);
    const available = !j.error && Array.isArray(j.data?.entries) && Array.isArray(j.data?.documents);
    setJournal(available ? j.data : undefined);
    const parsed = costHistory.safeParse(h.data);
    setHistory(!h.error && parsed.success ? parsed.data : undefined);
    setChoices(typeof c.data?.released === "boolean" ? c.data : undefined);
    if (h.error || !parsed.success || !parsed.data.plus) setTrend([]);
    const ok = available && !h.error && parsed.success && !c.error;
    if (!ok) setNotice("Some private records are unavailable. Try refreshing.");
    return ok;
  },[home.id]);
  useEffect(() => { void load(true); },[load]);
  async function run(name:string,args:Record<string,unknown>,form?:HTMLFormElement) {
    if (busy || !supabase) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await supabase.rpc(name,{p_home:home.id,...args});
      if (result.error) throw Error();
      if (name === "cribwise_living_plus") setTrend(trendRows.parse(result.data));
      else {
        form?.reset();
        if (await load()) setNotice("Private records updated.");
      }
    } catch {
      setTrend([]);
      setNotice("Could not complete this action. Check the dates, permissions and existing records.");
    } finally { setBusy(false); }
  }
  function submit(name:string,fields:(get:(key:string)=>string)=>Record<string,unknown>) {
    return (event:FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      try { void run(name,fields(key => String(data.get(key) ?? "")),form); }
      catch { setNotice("Check the amounts and range."); }
    };
  }
  function entryForm(kind:string,item?:Entry) {
    return <form className="journal-form" key={item ? JSON.stringify(item) : kind} onSubmit={submit("save_cribwise_home_entry",get => ({
      p_id:item?.id ?? null,p_kind:kind,p_title:get("title"),p_day:get("day"),p_done:!!get("done"),
      p_notes:get("notes") || null,p_document:get("document") || null,
    }))}>
      <label>Title <input required name="title" maxLength={140} defaultValue={item?.title}/></label>
      <label>Date <input required type="date" name="day" defaultValue={item?.day}/></label>
      {kind === "maintenance" && <>
        <label>Correspondence <textarea name="notes" maxLength={4000} defaultValue={item?.notes ?? ""}/></label>
        <label>Evidence from vault (expires with original)
          <select name="document" defaultValue={item?.document ?? ""}>
            <option value="">None</option>
            {journal?.documents.map(d => <option key={d.id} value={d.id}>{d.name}{d.expires && " · expires " + new Date(d.expires).toLocaleDateString("en-GB")}</option>)}
          </select>
        </label>
      </>}
      <label><input type="checkbox" name="done" defaultChecked={item?.done}/> Complete</label>
      <button>{item ? "Save changes" : "Add entry"}</button>
    </form>;
  }
  const remove = (id:string, label:string) => <button onClick={() => {
    if (window.confirm("Delete this record and dependent comparisons?")) void run("delete_cribwise_home_result",{p_id:id});
  }} className="cost-delete">{label}</button>;
  return <fieldset disabled={busy} style={{border:0,minWidth:0,padding:0}}>
    <legend>Owner records</legend>
    <button onClick={() => { setNotice(""); void load(); }}>Refresh records and vault links</button>
    <p role="status">{notice}</p>
    {journal && [["maintenance","Maintenance journal"],["move-in","Move-in checklist"],["move-out","Move-out checklist"]].map(([kind,label]) => {
      const entries = journal.entries.filter(e => e.kind === kind);
      const complete = entries.filter(e => e.done).length;
      return <details className="living-panel journal" key={kind}>
        <summary><span>{label}</span>
          {entries.length > 0 && <span className="journal-count">{complete} of {entries.length} done</span>}
        </summary>
        {entries.length > 0
          ? <progress aria-label={label + " progress"} value={complete} max={entries.length} />
          : <p>{kind === "maintenance" ? "No maintenance records yet." : "No tasks yet."}</p>}
        {entries.map(e => {
          const evidence = journal.documents.find(d => d.id === e.document);
          return <article key={e.id} data-complete={e.done}>
            <label className="journal-task">
              <input type="checkbox" checked={e.done} disabled={!active} onChange={() => {
                void run("save_cribwise_home_entry", {
                  p_id:e.id, p_kind:e.kind, p_title:e.title, p_day:e.day,
                  p_done:!e.done, p_notes:e.notes, p_document:e.document,
                });
              }} />
              <span>{e.title}</span>
              <time dateTime={e.day}>{new Date(e.day).toLocaleDateString("en-GB", { dateStyle:"medium", timeZone:"UTC" })}</time>
            </label>
            {e.notes && <p className="journal-notes">{e.notes}</p>}
            {e.document && <p>Vault evidence · {evidence?.name ?? "Unavailable"}
              {evidence?.expires && " · expires " + new Date(evidence.expires).toLocaleDateString("en-GB")}</p>}
            <details>
              <summary>{active ? "Manage entry" : "Delete options"}</summary>
              {active && entryForm(kind,e)}
              <button className="bill-delete" onClick={() => {
                if (window.confirm("Delete entry? Vault originals are managed separately.")) void run("delete_cribwise_home_entry",{p_id:e.id});
              }}>Delete entry</button>
            </details>
          </article>;
        })}
        {active && entryForm(kind)}
      </details>;
    })}
    {history && <details className="living-panel">
      <summary>True Cost versus recorded expenses</summary>
      <p>Compare a saved monthly estimate with the whole household’s expenses due that month.</p>
      {history.forecasts.length === 0 && <p>No saved forecasts yet.</p>}
      {active && history.available.length>0 && <form onSubmit={submit("save_cribwise_home_forecast",get=>({
        p_snapshot:get("snapshot"),p_label:get("label"),
      }))}>
        <label>Previous estimate <select name="snapshot">{history.available.map(s=>
          <option key={s.id} value={s.id}>{s.observed} · {money(s.predicted)} · {s.version}</option>)}</select></label>
        <label>Estimate name <input name="label" required maxLength={100}/></label>
        <button>Import estimate</button>
      </form>}
      {active && <details><summary>Save a forecast for future months</summary>
        <p>Include all household costs outside the rent in extras. Low and high describe possible scenarios.</p>
        <form onSubmit={submit("save_cribwise_home_forecast",get=>{
          const result = scenarios(livingPence(get("rent")),{
            monthlyExtrasMinor:pence(get("extras")),lowMinor:pence(get("low")),highMinor:pence(get("high")),
          });
          return {p_label:get("label"),p_version:calculationVersion,p_prediction:result.monthlyMinor,
            p_low:result.lowMinor,p_high:result.highMinor};
        })}>
          <label>Forecast name <input name="label" required maxLength={100}/></label>
          {[["rent","Weekly rent"],["extras","Monthly extras"],["low","Low extras"],["high","High extras"]].map(([key,label])=>
            <label key={key}>{label} (£) <input name={key} inputMode="decimal" required/></label>)}
          <button>Save forecast</button>
        </form>
      </details>}
      {history.forecasts.map(f=><article key={f.id}>
        <h3>{f.label} · {money(f.predicted)}/month</h3>
        <small>Saved {f.observed_at.slice(0,10)} · {f.version}</small>
        {f.low !== null && f.high !== null && <p>Scenario range {money(f.low)} – {money(f.high)}</p>}
        {!history.evaluations.some(e=>e.forecast===f.id) && <p>No months compared yet.</p>}
        {history.evaluations.filter(e=>e.forecast===f.id).map(e=><div key={e.id}>
          <CostComparison forecast={f} result={e} />
          {remove(e.id, "Delete comparison for " + e.month.slice(0,7))}
        </div>)}
        {remove(f.id, "Delete forecast and comparisons")}
        {active && <form onSubmit={submit("evaluate_cribwise_home_cost",get=>({
          p_forecast:f.id,p_month:get("month")+"-01",p_confirm:!!get("confirm"),
        }))}>
          <label>Completed tenancy month after forecast <input type="month" required name="month"/></label>
          <label><input type="checkbox" required name="confirm"/> I checked all expenses due that month represent actual spending for the same home, payers and costs. This saves a fixed comparison even if I later edit expenses.</label>
          <button>Compare month</button>
        </form>}
      </article>)}
      {history.plus && <>
        <button onClick={()=>void run("cribwise_living_plus",{p_until:new Date().toISOString().slice(0,7)+"-01"})}>Living Plus · Show 12 months</button>
        {trend.map(t=><p key={t.month}>{t.month.slice(0,7)} · Total {money(t.total)} · Utilities {money(t.utilities)}</p>)}
      </>}
    </details>}
    {choices && <details className="living-panel">
      <summary>Optional research and pilot feedback</summary>
      <p>One home per study. Withdraw at any time. Completed group summaries remain. Nothing here is published on listings.</p>
      {choices.released && <p>Enrolment closed.</p>}
      {(["research","pilot"] as const).map(key=>choices[key] &&
        <button key={key} onClick={()=>void run("withdraw_cribwise_living_study",{p_study:key})}>Withdraw from {key}</button>)}
      {active && !choices.released && <>
        {!choices.research && history && history.evaluations.length>0 && <form onSubmit={submit("share_cribwise_living_outcome",get=>({
          p_evaluation:get("evaluation"),p_category:get("category"),p_outcome:Number(get("rating")),
        }))}>
          <label>Comparison <select name="evaluation">{history.evaluations.map(e=>
            <option key={e.id} value={e.id}>{history.forecasts.find(f=>f.id===e.forecast)?.label} · {e.month.slice(0,7)} · {money(e.actual)}</option>)}</select></label>
          <label>Property type <select name="category"><option>room</option><option>flat</option><option>house</option></select></label>
          <label>Housing satisfaction (1–5) <input required name="rating" type="number" min="1" max="5"/></label>
          <label><input type="checkbox" required/> I agree to internal review and group analysis of this forecast, recorded total, property type and rating.</label>
          <button>Join outcome research</button>
        </form>}
        {!choices.pilot && <form onSubmit={submit("join_cribwise_living_pilot",get=>({
          p_usefulness:Number(get("rating")),p_pence:pence(get("price")),
        }))}>
          <label>Expense tracking usefulness (1–5) <input required name="rating" type="number" min="1" max="5"/></label>
          <label>What would you pay monthly (£, zero allowed)? <input required name="price" inputMode="decimal"/></label>
          <label><input type="checkbox" required/> I agree to group analysis of my answers and recording whether I return to this home on days 30–36 after joining.</label>
          <button>Join feedback pilot</button>
        </form>}
      </>}
    </details>}
  </fieldset>;
}
