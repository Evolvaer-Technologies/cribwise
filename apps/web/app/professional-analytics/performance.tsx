import { useState } from "react";
import type { ProfessionalAnalyticsReport } from "@evolvaer/contracts";
import { exampleEnquiries } from "./service";

const comparisons = [
  ["enquiries","Enquiries"], ["viewings","Viewing requests"],
  ["qualified_views","Pulse views"], ["saves","Saves"],
] as const;

export function Performance({report,propertyId}:{report:ProfessionalAnalyticsReport;propertyId:string}) {
  const [key,setKey] = useState<string>("enquiries");
  const cohort = report.synthetic ? exampleEnquiries(report.range,propertyId) : null;
  const minimum = report.demand.minimumCohort;
  const current = report.portfolioMetrics.find(m=>m.key==="enquiries");
  const visible = cohort && current && !current.suppressed && cohort.current===current.total && cohort.current>=minimum;
  const trend = visible && cohort.previous>=minimum ? cohort : null;
  const linked = visible && cohort.linked>=minimum && cohort.current-cohort.linked>=minimum ? cohort : null;
  const rate = linked ? Math.round(100*linked.linked/linked.current) : null;
  const rows = report.properties.map(home=>({
    name:home.name, id:home.listingId, metric:home.metrics.find(m=>m.key===key),
  }));
  const max = Math.max(1,...rows.map(({metric})=>metric && !metric.suppressed ? metric.total : 0));
  return <section className="pa-section pa-performance" aria-labelledby="pa-overview">
    <div className="pa-summary">
    <p className="pa-kicker">{report.synthetic ? "Simulated" : "Live"} · {report.range}</p>
    <h2 id="pa-overview">Enquiries and viewings</h2>
    <div className="pa-highlights">
      <article>
        <h3>Enquiry trend</h3>
        {trend ? <>
          <strong>{trend.current>trend.previous?"+":""}{Math.round((trend.current-trend.previous)*100/trend.previous)}%</strong>
          {[["Previous",trend.previous],["Current",trend.current]].map(([label,count])=>
            <div className="pa-rank" key={label}><span>{label}</span>
              <span className="pa-fill" aria-hidden="true" style={{width:Number(count)*100/Math.max(trend.current,trend.previous)+"%"}}/>
              <b>{count}</b></div>)}
        </> : <p>{cohort ? "Below reporting threshold" : "Previous period unavailable"}</p>}
      </article>
      <article>
        <h3>Viewing request conversion</h3>
        {linked && rate!==null ? <div className="pa-conversion">
          <strong style={{backgroundImage:"conic-gradient(var(--yellow) "+rate+"%,#ffffff30 0)"}}><span>{rate}%</span></strong>
          <p>{linked.linked} of {linked.current} enquiries led to a viewing request.</p>
        </div> : <p>{cohort ? "Below reporting threshold" : "Linked viewing requests unavailable"}</p>}
      </article>
    </div>
    </div>
    {rows.length>0 && <div className="pa-comparison">
      <h3>Compare properties</h3>
      <div className="pa-series" role="group" aria-label="Compare properties by">
        {comparisons.map(([value,label])=><button type="button" key={value} aria-pressed={value===key}
          onClick={()=>setKey(value)}>{label}</button>)}
      </div>
      <div aria-live="polite">{rows.map(({id,name,metric})=>
        <div className="pa-rank" key={id}><span>{name}</span>
          {metric && !metric.suppressed ? <>
            <span className="pa-fill" aria-hidden="true" style={{width:metric.total*100/max+"%"}}/>
            <b>{metric.total.toLocaleString("en-GB")}</b>
          </> : <small>{metric ? "Suppressed" : "Unavailable"}</small>}
        </div>)}</div>
    </div>}
  </section>;
}
