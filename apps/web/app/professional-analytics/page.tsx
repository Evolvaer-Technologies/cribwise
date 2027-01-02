"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../account-session";
import { useExperience } from "../account/role";
import {
  exampleProperties,
  professionalAnalyticsEnabled,
  realProfessionalAnalyticsEnabled,
  professionalAnalyticsScopeLabel,
  professionalAnalyticsReportFixture,
  professionalAnalyticsReportLive,
  type AnalyticsFilter,
} from "./service";
import type { ProfessionalAnalyticsReport, AnalyticsDataRange, AnalyticsMetric, AnalyticsScope, DemandBucket } from "@evolvaer/contracts";
import { Performance } from "./performance";
import "./professional-analytics.css";

function MetricCard({ metric }: { metric: AnalyticsMetric }) {
  return <article className="pa-metric">
    <span>{metric.label}</span>
    <strong>{metric.suppressed ? "Suppressed" : metric.total.toLocaleString("en-GB")}</strong>
    <small>{metric.suppressed ? "Below cohort threshold" : `${metric.unique.toLocaleString("en-GB")} unique`}</small>
  </article>;
}

function DemandRow({ title, rows }: { title: string; rows: DemandBucket[] }) {
  const maximum = Math.max(1, ...rows.filter(row => !row.suppressed).map(row => row.value));
  return <section className="pa-demand-row" aria-labelledby={"demand-"+title.replaceAll(" ","-").toLowerCase()}>
    <h3 id={"demand-"+title.replaceAll(" ","-").toLowerCase()}>{title}</h3>
    {rows.map(row => <div className="pa-demand-bucket" key={row.label}>
      <span>{row.label}</span>
      {row.suppressed ? <strong>Suppressed</strong> :
        <><div aria-hidden="true"><span className="pa-fill" style={{ width: `${row.value/maximum*100}%` }} /></div>
          <strong>{row.value}</strong></>}
      <small>{row.suppressed ? "Below reporting threshold" : `${row.sampleSize} observations`}</small>
    </div>)}
  </section>;
}

export default function ProfessionalAnalyticsPage() {
  return <div className="landing cw-home"><div className="cw-wrap pa-page">
    <AnalyticsWorkspace/>
  </div></div>;
}

function AnalyticsWorkspace() {
  const role = useExperience();
  const { profile } = useAccount();
  const account = profile?.userId;
  if (!professionalAnalyticsEnabled) return <div className="pa-state"><p>Professional analytics is unavailable.</p>
    <Link href="/">Back to workspace</Link></div>;
  if (role === "pending") return <p role="status" className="pa-state">Loading workspace…</p>;
  if (role !== "landlord" && role !== "agent") return <div className="pa-state"><p role="alert">
    Professional analytics requires a landlord or agent workspace.
  </p><Link href="/houses">Browse homes</Link></div>;
  if (!account) return <p role="status" className="pa-state">Sign in to review analytics.</p>;

  return <Dashboard key={account} account={account}/>;
}

function Dashboard({ account }: { account: string }) {
  const [filter, setFilter] = useState<AnalyticsFilter>({
    range:"30d",scope:"portfolio",propertyId:"all",category:"all",
  });
  const [notice,setNotice] = useState("");
  const [exported,setExported] = useState("");
  const [loading,setLoading] = useState(realProfessionalAnalyticsEnabled);
  const [liveError,setLiveError] = useState("");
  const [report,setReport] = useState(() =>
    realProfessionalAnalyticsEnabled ? null : professionalAnalyticsReportFixture(account, filter)
  );

  useEffect(() => setExported(""), [filter]);
  useEffect(()=>{
    let active=true;
    setExported("");
    setLiveError("");
    if(realProfessionalAnalyticsEnabled) {
      setLoading(true);
      void professionalAnalyticsReportLive(filter).then(next=>{
        if(active){setReport(next);setLoading(false);}
      }).catch(()=>{
        if(active){setLoading(false);setLiveError("Live analytics could not be loaded. No simulated values are shown.");}
      });
    } else {
      setLoading(false);
      setReport(professionalAnalyticsReportFixture(account,filter));
    }
    return()=>{active=false;};
  },[account,filter]);

  if (liveError) return <div className="pa-state"><p role="alert">{liveError}</p>
    <button onClick={()=>setFilter({...filter})}>Retry analytics</button></div>;
  if (loading || !report) return <p className="pa-state" role="status">Loading live analytics…</p>;

  function prepareExport() {
    setNotice("");
    setExported(report?.synthetic
      ? "Preview export prepared locally. It contains only simulated aggregate data and no individual renter fields."
      : "Live aggregate export preview prepared locally. It contains no individual renter fields.");
  }
  const nextExpiry = report.statuses
    .filter(item => item.state === "published" && Date.parse(item.expiresAt ?? "") > Date.parse(report.generatedAt))
    .sort((a,b)=>Date.parse(a.expiresAt ?? "")-Date.parse(b.expiresAt ?? ""))[0];
  const homeName = (id: string) => report.properties.find(home=>home.listingId===id)?.name;
  return <>
    <header className="workspace-title">
      <div><p className="pa-kicker">{report.synthetic?"Professional workspace · Simulated":"Professional workspace · Live aggregate"}</p>
        <h1>Analytics and demand</h1>
        <p>{report.synthetic?"Example figures only. Not live market intelligence.":"Authorised Kribwise platform performance and aggregate demand. Not whole-market intelligence."}</p></div>
      <Link href="/" className="cw-pill blue">← Dashboard</Link>
    </header>

    <div className="pa-tools" aria-label="Analytics filters">
      <label>Date range<select value={filter.range} onChange={event => setFilter({...filter,range:event.target.value as AnalyticsDataRange})}>
        {(["7d","30d","90d","365d"] as const).map(range => <option value={range} key={range}>{range}</option>)}
      </select></label>
      <label>View<select value={filter.scope} onChange={event => setFilter({...filter,scope:event.target.value as AnalyticsScope})}>
        {(["portfolio","property","status","category"] as const).map(scope =>
          <option value={scope} key={scope}>{professionalAnalyticsScopeLabel(scope)}</option>)}
      </select></label>
      <label>Property<select value={filter.propertyId} onChange={event => setFilter({...filter,propertyId:event.target.value})}>
        <option value="all">All properties</option>
        {(report.synthetic ? exampleProperties : report.properties).map(property => <option value={property.listingId} key={property.listingId}>{property.name}</option>)}
      </select></label>
      <label>{report.synthetic ? "Pulse category" : "Status category"}<select value={filter.category} onChange={event => setFilter({...filter,category:event.target.value})}>
        <option value="all">All categories</option>
        {["Property walkthrough","Price reduction","New availability","Viewing opportunity","General update"].map(category =>
          <option key={category}>{category}</option>)}
      </select></label>
    </div>
    <Performance report={report} propertyId={filter.propertyId}/>
    <section className="pa-section" aria-labelledby="portfolio-metrics">
      <div className="pa-section-heading"><div>
        <p className="pa-kicker">{report.synthetic?"Simulated":"Live"} {filter.range} performance</p>
        <h2 id="portfolio-metrics">{professionalAnalyticsScopeLabel(filter.scope)} metrics</h2>
      </div><button type="button" onClick={prepareExport}>Prepare export preview</button></div>
      {notice && <p role="status">{notice}</p>}
      {exported && <p className="pa-notice" role="status">{exported}</p>}
      <div className="pa-metrics">{report.portfolioMetrics.map(metric => <MetricCard key={metric.key} metric={metric}/>)}</div>
      <EngagementTrend points={report.trend}/>
    </section>

    <section className="pa-section" aria-labelledby="property-performance">
      <h2 id="property-performance">Property performance</h2>

      {!report.properties.length && <p>Property breakdown unavailable.</p>}
      <div className="pa-property-grid">{report.properties.map(property =>
        <article key={property.listingId}>
          <strong>{property.name}</strong>
          <span>{property.area} · {property.category}</span>
          <p>{property.activeStatuses} active status{property.activeStatuses === 1 ? "" : "es"}</p>
          <div className="pa-property-metrics">{property.metrics.map(metric =>
            <div key={metric.key}><span>{metric.label}</span><b>{metric.suppressed?"Suppressed":metric.total.toLocaleString("en-GB")}</b></div>)}</div>

        </article>)}</div>
    </section>

    <section className="pa-section" aria-labelledby="pulse-performance">
      <h2 id="pulse-performance">Pulse status performance</h2>
      {nextExpiry?.expiresAt && <p className="pa-expiry">Next expiry · {homeName(nextExpiry.listingId) ?? nextExpiry.category} · {new Date(nextExpiry.expiresAt).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})} UTC</p>}
      <div className="pa-status-grid">{report.statuses.length ? report.statuses.map(status =>
        <article key={status.id}>
          <strong>{homeName(status.listingId)} {status.category}</strong>
          {status.mediaCompletion !== null && <progress aria-label="Media completion" max={100} value={status.mediaCompletion}/>}
          <span>{status.state} · Status {status.id.slice(-8)}</span>
          <p>Media completion {status.mediaCompletion === null ? "Unavailable" : `${status.mediaCompletion}%`}</p>
          <p>Average duration {status.averageDurationSeconds === null ? "Unavailable" : `${status.averageDurationSeconds}s`}</p>
          <div className="pa-status-metrics">{status.metrics.map(metric =>
            <span key={metric.key}>{metric.label} · <b>{metric.suppressed?"Suppressed":metric.total}</b></span>)}</div>
        </article>) : <p role="status">No status data available for this selection.</p>}</div>
    </section>

    <section className="pa-demand" aria-labelledby="demand-title">
      <div className="pa-section-heading"><div>
        <p className="pa-kicker">{report.synthetic ? "Simulated" : "Aggregate"} Kribwise demand</p>
        <h2 id="demand-title">Aggregate demand intelligence</h2>
      </div><span>{report.demand.sampleSize} sample observations</span></div>
      <p>{report.demand.methodology}</p>
      <p><strong>Data range:</strong> {report.demand.dateRange.from} to {report.demand.dateRange.to} ·
        <strong> Freshness:</strong> {new Date(report.demand.freshness).toLocaleString("en-GB")} ·
        <strong> Minimum cohort:</strong> {report.demand.minimumCohort}</p>
      <p className="pa-notice">Cohorts below {report.demand.minimumCohort} are suppressed. No exact location, private budget, workplace or individual viewing history is shown.</p>
      <div className="pa-demand-grid">
        <DemandRow title="Geographic demand" rows={report.demand.geography}/>
        <DemandRow title="Property types" rows={report.demand.propertyTypes}/>
        <DemandRow title="Bedrooms" rows={report.demand.bedrooms}/>
        <DemandRow title="Rent bands" rows={report.demand.rentBands}/>
        <DemandRow title="Availability" rows={report.demand.availability}/>
        <DemandRow title="Common requirements" rows={report.demand.requirements}/>
      </div>
    </section>
  </>;
}

function EngagementTrend({ points }: { points: ProfessionalAnalyticsReport["trend"] }) {
  const [series,setSeries] = useState<"total"|"unique">("total");
  if (!points.length) return <p>Engagement trend unavailable.</p>;
  const maximum = Math.max(...points.map(point=>point[series]));
  const label = series==="total" ? "Total events" : "Unique viewers";
  return <figure className="pa-trend">
    <figcaption>Engagement trend</figcaption>
    <div className="pa-series" role="group" aria-label="Chart metric">
      <button aria-pressed={series==="total"} onClick={()=>setSeries("total")}>Total events</button>
      <button aria-pressed={series==="unique"} onClick={()=>setSeries("unique")}>Unique viewers</button>
    </div>
    <p aria-live="polite">{label} · Peak {maximum}</p>
    <div className="pa-bars" aria-hidden="true">
      {points.map(point=><span key={point.date} title={point.date+" · "+point[series]}>
        <span className="pa-fill" style={{height:point[series]/(maximum || 1)*100+"%"}}/>
      </span>)}
    </div>
    <p>{points[0].date} – {points.at(-1)?.date}</p>
    <details><summary>View daily figures</summary>
      <table><thead><tr><th>Date</th><th>Events</th><th>Unique viewers</th></tr></thead>
        <tbody>{points.map(point=><tr key={point.date}><th scope="row">{point.date}</th><td>{point.total}</td><td>{point.unique}</td></tr>)}</tbody>
      </table>
    </details>
  </figure>;
}
