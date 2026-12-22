import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase-browser";

type Summary = {
  metrics:{section:string;metric:string;participants:number}[];
  commercial:{currency:string;buyers:number;net_minor:number}[];
  feedback:{context:string;rating:string;contributors:number}[];
  experiment:{key:string;hypothesis:string;starts:string;ends:string;active:boolean;rollout:number};
  evaluation:{variant:string;exposed:number;opens_pct:number;undecided_pct:number}[];
};
export function Analytics({lock}:{lock:()=>void}) {
  const [summary,setSummary]=useState<Summary>();
  const [notice,setNotice]=useState("");
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let active=true;
    setSummary(undefined);
    setNotice("Loading group metrics…");
    void supabase?.rpc("cribwise_growth_summary").then(({data,error})=>{
      if(!active) return;
      if(error?.code==="42501" || error?.code==="PGRST301") return lock();
      if(error || !data) return setNotice("Measurement unavailable.");
      setSummary(data);
      setNotice("");
    });
    return ()=>{active=false;};
  },[revision]);
  return <>
    <p>Last 30 days · Distinct consenting participants. Acquisition starts at the first eligible event. Activation and retention use cohorts with complete follow-up. Outcomes are voluntary and can overlap.</p>
    <p>Groups below ten and missing observations are omitted. An empty section does not imply zero.</p>
    <button onClick={()=>refresh(n=>n+1)}>Refresh measurement</button>
    <p role="status">{notice}</p>
    {summary && <>
      <div className="records">
        {["Acquisition","Activation","Engagement","Decision outcomes","Retention"].map(section=>
          <article className="empty-area" key={section}>
            <h3>{section}</h3>
            {summary.metrics.filter(m=>m.section===section).map(m=><p key={m.metric}>{m.metric.replaceAll("_"," ")} · {m.participants}</p>)}
          </article>)}
        <article className="empty-area"><h3>Commercial</h3>
          {summary.commercial.map(c=><p key={c.currency}>{c.buyers} buyers · Net {c.net_minor} minor units ({c.currency})</p>)}
        </article>
        <article className="empty-area"><h3>Feedback</h3>
          {summary.feedback.map(f=><p key={f.context+f.rating}>{f.context} · {f.rating} · {f.contributors}</p>)}
        </article>
      </div>
      <h3>{summary.experiment.key} · {summary.experiment.active?"Enabled":"Disabled"}</h3>
      <p>{summary.experiment.hypothesis}</p>
      <p>{summary.experiment.starts.slice(0,10)} to {summary.experiment.ends.slice(0,10)} · {summary.experiment.rollout}% rollout</p>
      <p>Seven days after exposure · Primary metric is calculator link clicks. The guardrail is the share reporting an undecided outcome.</p>
      {summary.evaluation.map(a=><p key={a.variant}>{a.variant} · {a.exposed} exposed · {a.opens_pct}% clicked · {a.undecided_pct}% undecided</p>)}
      <p>Descriptive results only. Check follow-up, sample size and guardrail changes before rollout.</p>
    </>}
  </>;
}
