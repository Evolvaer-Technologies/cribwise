"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../account-session";
import { useExperience } from "../account/role";
import {
  professionalAnalyticsEnabled,
  realProfessionalAnalyticsEnabled,
  professionalAnalyticsScopeLabel,
  professionalAnalyticsReportFixture,
  professionalAnalyticsReportLive,
  type AnalyticsFilter,
} from "./service";
import type { AnalyticsDataRange, AnalyticsMetric, AnalyticsScope, DemandBucket } from "@evolvaer/contracts";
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
        <><div aria-label={`${row.label}: ${row.value}`}><i style={{ width: `${row.value/maximum*100}%` }} /></div>
          <strong>{row.value}</strong></>}
      <small>{row.suppressed ? "Below 10 minimum cohort" : `${row.sampleSize} illustrative observations`}</small>
    </div>)}
  </section>;
}

export default function ProfessionalAnalyticsPage() {
  const role = useExperience();
  const { profile } = useAccount();
  const account = profile?.userId;
  const [filter, setFilter] = useState<AnalyticsFilter>({
    range:"30d",scope:"portfolio",propertyId:"all",category:"all",
  });
  const [notice,setNotice] = useState("");
  const [exported,setExported] = useState("");
  const [loading,setLoading] = useState(realProfessionalAnalyticsEnabled);
  const [liveError,setLiveError] = useState("");
  const [report,setReport] = useState(() =>
    professionalAnalyticsReportFixture(account ?? "guest", filter)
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
      setReport(professionalAnalyticsReportFixture(account ?? "guest",filter));
    }
    return()=>{active=false;};
  },[account,filter]);

  if (!professionalAnalyticsEnabled) return <div className="pa-page"><p>Professional analytics is unavailable.</p>
    <Link href="/">Back to workspace</Link></div>;
  if (role === "pending") return <p role="status" className="pa-page">Loading workspace…</p>;
  if (role !== "landlord" && role !== "agent") return <div className="pa-page"><p role="alert">
    Professional analytics requires a landlord or agent workspace.
  </p><Link href="/houses">Browse homes</Link></div>;
  if (!account) return <p role="status" className="pa-page">Sign in to review analytics.</p>;

  function prepareExport() {
    setNotice("");
    setExported(report.synthetic
      ? "Preview export prepared locally. It contains only simulated aggregate data and no individual renter fields."
      : "Live aggregate export preview prepared locally. It contains no individual renter fields.");
  }
  const maximumTrend = Math.max(1, ...report.trend.map(point => point.total));

  return <div className="pa-page">
    <header className="pa-banner">
      <div><p className="pa-kicker">{report.synthetic?"PRIVATE PROFESSIONAL WORKSPACE · SIMULATED":"PRIVATE PROFESSIONAL WORKSPACE · LIVE AGGREGATE"}</p>
        <h1>Analytics and demand</h1>
        <p>{report.synthetic?"Illustrative portfolio performance and Kribwise platform demand. Not live market intelligence.":"Authorised Kribwise platform performance and aggregate demand. Not whole-market intelligence."}</p></div>
      <Link href="/" className="pa-link">← Professional workspace</Link>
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
        {report.properties.map(property => <option value={property.listingId} key={property.listingId}>{property.name}</option>)}
      </select></label>
      <label>Status category<select value={filter.category} onChange={event => setFilter({...filter,category:event.target.value})}>
        <option value="all">All categories</option>
        {["Property walkthrough","Price reduction","New availability","Viewing opportunity","General update"].map(category =>
          <option key={category}>{category}</option>)}
      </select></label>
    </div>
    {loading && <p role="status" className="pa-notice">Loading live analytics…</p>}
    {liveError && <p role="alert" className="pa-notice">{liveError}</p>}

    <section className="pa-section" aria-labelledby="portfolio-metrics">
      <div className="pa-section-heading"><div>
        <p className="pa-kicker">{report.synthetic?"Simulated":"Live"} {filter.range} performance</p>
        <h2 id="portfolio-metrics">{professionalAnalyticsScopeLabel(filter.scope)} metrics</h2>
      </div><button type="button" onClick={prepareExport}>Prepare export preview</button></div>
      {notice && <p role="status">{notice}</p>}
      {exported && <p className="pa-notice" role="status">{exported}</p>}
      <div className="pa-metrics">{report.portfolioMetrics.map(metric => <MetricCard key={metric.key} metric={metric}/>)}</div>
      <figure className="pa-trend" aria-label="Illustrative engagement trend">
        <figcaption>Engagement trend · total events and unique viewers</figcaption>
        <div className="pa-bars" role="img" aria-label="Total event trend">
          {report.trend.map(point => <span key={point.date} title={`${point.date}: ${point.total} events, ${point.unique} unique`}>
            <i style={{height:`${point.total/maximumTrend*100}%`}} />
          </span>)}
        </div>
        <p>{report.trend[0]?.date} to {report.trend.at(-1)?.date} · Correlation only, not causal attribution.</p>
      </figure>
    </section>

    <section className="pa-section" aria-labelledby="property-performance">
      <h2 id="property-performance">Property performance</h2>
      <p>Totals and unique users are separate. Active and historical statuses remain distinguishable.</p>
      <div className="pa-property-grid">{report.properties.map(property =>
        <article key={property.listingId}>
          <strong>{property.name}</strong>
          <span>{property.area} · {property.category}</span>
          <p>{property.activeStatuses} active status{property.activeStatuses === 1 ? "" : "es"}</p>
          <div className="pa-property-metrics">{property.metrics.slice(0,5).map(metric =>
            <div key={metric.key}><span>{metric.label}</span><b>{metric.suppressed?"Suppressed":metric.total.toLocaleString("en-GB")}</b></div>)}</div>
          <small>Recent change history remains separate from Pulse engagement.</small>
        </article>)}</div>
    </section>

    <section className="pa-section" aria-labelledby="pulse-performance">
      <h2 id="pulse-performance">Pulse status performance</h2>
      <div className="pa-status-grid">{report.statuses.length ? report.statuses.map(status =>
        <article key={status.id}>
          <strong>{status.category}</strong>
          <span>{status.state} · Status {status.id.slice(-8)}</span>
          <p>Media completion {status.mediaCompletion === null ? "Unavailable" : `${status.mediaCompletion}%`}</p>
          <p>Average duration {status.averageDurationSeconds === null ? "Unavailable" : `${status.averageDurationSeconds}s`}</p>
          <div className="pa-status-metrics">{status.metrics.map(metric =>
            <span key={metric.key}>{metric.label} · <b>{metric.suppressed?"Suppressed":metric.total}</b></span>)}</div>
        </article>) : <p role="status">No statuses match this category or date range.</p>}</div>
    </section>

    <section className="pa-demand" aria-labelledby="demand-title">
      <div className="pa-section-heading"><div>
        <p className="pa-kicker">Anonymised Kribwise demand</p>
        <h2 id="demand-title">Aggregate demand intelligence</h2>
      </div><span>{report.demand.sampleSize} sample observations</span></div>
      <p>{report.demand.methodology}</p>
      <p><strong>Data range:</strong> {report.demand.dateRange.from} to {report.demand.dateRange.to} ·
        <strong> Freshness:</strong> {new Date(report.demand.freshness).toLocaleString("en-GB")} ·
        <strong> Minimum cohort:</strong> {report.demand.minimumCohort}</p>
      <p className="pa-notice">Cohorts below 10 are suppressed. No exact location, private budget, workplace or individual viewing history is shown.</p>
      <div className="pa-demand-grid">
        <DemandRow title="Geographic demand" rows={report.demand.geography}/>
        <DemandRow title="Property types" rows={report.demand.propertyTypes}/>
        <DemandRow title="Bedrooms" rows={report.demand.bedrooms}/>
        <DemandRow title="Rent bands" rows={report.demand.rentBands}/>
        <DemandRow title="Availability" rows={report.demand.availability}/>
        <DemandRow title="Common requirements" rows={report.demand.requirements}/>
      </div>
    </section>
  </div>;
}
