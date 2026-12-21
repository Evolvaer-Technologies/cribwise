import { useState } from "react";
import { supabase } from "@/lib/supabase-browser";
import { PricingPage } from "../pricing/pricing-page";

export type Organisation = { organizationId: string; role: string; name: string };
type Programme = { id: string; name: string; status: string; workplaces: string[];
  shared: { account: string; stage: string }[] };
type Indicators = { completionPercent: number | null; meanSatisfaction: number;
  medianSearchHours: number; reportedFeasiblePercent: number | null };

function Report({ id }: { id: string }) {
  const [report, setReport] = useState<{ pilot: Indicators | null }>();
  const [notice, setNotice] = useState("");
  async function load(download: boolean) {
    setReport(undefined);
    const response = await supabase?.rpc("cribwise_relocation_report", { p_programme: id });
    if (!response || response.error) return setNotice("Report unavailable.");
    setNotice("");
    setReport(response.data);
    if (!download) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(response.data, null, 2)], { type: "application/json" }));
    link.download = "relocation-report.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const pilot = report?.pilot;
  const percent = (n: number | null) => n === null ? "Suppressed" : n + "%";
  return <>
    <button onClick={() => load(false)}>Show pilot indicators</button>
    <button onClick={() => load(true)}>Download JSON report</button>
    <p role="status">{notice}</p>
    {report && (pilot ? <ul>
      <li>Completed · {percent(pilot.completionPercent)}</li>
      <li>Mean satisfaction · {pilot.meanSatisfaction}/5</li>
      <li>Median search time · {pilot.medianSearchHours} hours</li>
      <li>Self-reported journey feasibility · {percent(pilot.reportedFeasiblePercent)}</li>
    </ul> : <p>Indicators unavailable until closure or suppressed for privacy.</p>)}
  </>;
}

export function Dashboard({ org }: { org: Organisation }) {
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [notice, setNotice] = useState("");
  const id = org.organizationId;
  async function load() {
    setProgrammes([]);
    const result = await supabase?.rpc("cribwise_relocation_dashboard", { p_org: id });
    if (!result || result.error) return setNotice("Dashboard unavailable.");
    setProgrammes(result.data);
    setNotice(result.data.length ? "" : "No programmes.");
  }
  return <section className="move-card">
    <h2>{org.name} · Business</h2>
    {org.role !== "billing_admin" && <>
      <button onClick={load}>Load programme dashboard</button>
      {programmes.map(p => <article key={p.id}>
        <h3>{p.name} · {p.status}</h3>
        <p>Active workplaces ({p.workplaces.length}) · {p.workplaces.join(", ") || "None"}</p>
        <h4>Voluntarily shared milestones</h4>
        {p.shared.length ? p.shared.map(m => <p key={m.account}>{m.account} · {m.stage}</p>) : <p>None shared</p>}
        <Report id={p.id} />
      </article>)}
      <details>
        <summary>Allocate a paid relocation</summary>
        <p>Each allocation uses one purchased move or subscription period. It sponsors 100 monthly assistant units.</p>
        <form onSubmit={async e => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const result = await supabase?.rpc("sponsor_cribwise_business_entitlement", {
            p_organization_id: id, p_account_id: data.get("account"), p_capability: "premium.assistant",
            p_source_reference: data.get("reference"), p_reason: "Sponsored move",
            p_included_units: 100, p_usage_period: "month",
          });
          setNotice(!result || result.error ? "Check membership, reference and available purchases." : "Allocation recorded.");
        }}>
          <label>Active employee account ID <input required name="account" /></label>
          <label>Unique move reference <input required name="reference" maxLength={160} /></label>
          <button>Allocate allowance</button>
        </form>
      </details>
    </>}
    {["owner", "billing_admin"].includes(org.role) && <details>
      <summary>Organisation billing and pilot pricing</summary>
      <PricingPage organizationId={id} />
      <form onSubmit={async e => {
        e.preventDefault();
        const amount = Number(new FormData(e.currentTarget).get("amount"));
        const result = await supabase?.rpc("cribwise_pilot_offer", { p_org: id, p_pence: amount * 100 });
        setNotice(!result || result.error ? "Could not save response." : "Pricing feedback saved.");
      }}>
        <label>What would you pay per move? (whole GBP, optional)
          <input name="amount" type="number" required min="0" max="1000000" />
        </label>
        <button>Submit non-binding feedback</button>
      </form>
    </details>}
    <p role="status">{notice}</p>
  </section>;
}
