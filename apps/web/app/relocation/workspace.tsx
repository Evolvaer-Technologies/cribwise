"use client";

import { PartnerServices } from "../partners/services";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../account-session";
import { ContextualAssistant } from "../intelligence/contextual-assistant";
import { supabase } from "@/lib/supabase-browser";
import { ShiftPlanner, type Plan } from "./shift-planner";
import { Dashboard, type Organisation } from "./dashboard";
import { PilotFeedback } from "./pilot";

export function Workspace() {
  const { profile } = useAccount();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [notice, setNotice] = useState("Loading programmes…");
  useEffect(() => {
    if (!profile?.userId || !supabase) return;
    let current = true;
    Promise.all([supabase.rpc("my_cribwise_relocations"), supabase.rpc("list_cribwise_business_organizations")])
      .then(([personal, business]) => {
        if (!current) return;
        if (personal.error || business.error) return setNotice("Programme access unavailable.");
        setPlans(personal.data);
        setOrgs(business.data);
        setNotice(personal.data.length ? "" : "No active programme memberships.");
      });
    return () => { current = false; };
  }, [profile?.userId]);
  if (!profile?.userId) return <p><Link href="/login">Sign in</Link> to open your relocation workspace.</p>;
  return <>
    <h1>Plan your move</h1>
    <p>Your homes, comparisons, budget and assistant conversations stay private.</p>
    <nav aria-label="Moving tools">{[["Homes", "/houses"], ["Compare", "/compare"], ["Budget", "/budget"],
      ["Ask Kribwise", "#moving-help"]].map(([name, href]) => <Link key={href} href={href}>{name}</Link>)}</nav>
    <p role="status">{notice}</p>
    {plans.map(plan => <section className="move-card" key={plan.id}>
      <h2>{plan.name}</h2>
      <p>{orgs.find(o => o.organizationId === plan.organizationId)?.name} · {plan.status}</p>
      {plan.status === "open" && <ShiftPlanner plan={plan} />}
      <Progress plan={plan} />
      {plan.status === "open" && <PilotFeedback programme={plan.id} />}
    </section>)}
    <div id="moving-help"><ContextualAssistant context={{ topic: "checks" }} heading="Ask about your move" /></div>
    {process.env.NEXT_PUBLIC_PARTNERS_ENABLED === "true" && plans.some(plan => plan.status === "open") &&
      <PartnerServices context="moving" />}
    {orgs.filter(o => ["owner", "manager", "coordinator", "billing_admin"].includes(o.role))
      .map(org => <Dashboard key={org.organizationId} org={org} />)}
  </>;
}

function Progress({ plan }: { plan: Plan }) {
  const [shared, setShared] = useState<string | null>();
  const [stage, setStage] = useState("searching");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    void supabase?.rpc("cribwise_progress", { p_programme: plan.id, p_action: "read" })
      .then(({ data, error }) => error ? setNotice("Sharing status unavailable.") : setShared(data));
  }, [plan.id]);
  async function update(action: string) {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("cribwise_progress", { p_programme: plan.id, p_action: action });
    if (!error) setShared(data);
    setNotice(error ? "Could not update sharing." : "Sharing updated.");
    setBusy(false);
  }
  return <div>
    <h3>Share one milestone</h3>
    <p>Optional. Programme administrators will see your account ID and chosen stage until you withdraw it.</p>
    <p role="status">{shared === undefined ? "" : shared ? "Shared stage · " + shared : "Nothing shared"} {notice}</p>
    {plan.status === "open" && <><select aria-label="Milestone" value={stage} onChange={e => setStage(e.target.value)}>
      {["searching", "shortlisted", "secured", "moved"].map(s => <option key={s}>{s}</option>)}
    </select>
    <button disabled={busy || shared === undefined} onClick={() => update(stage)}>Share milestone</button></>}
    {shared && <button disabled={busy} onClick={() => update("withdraw")}>Stop sharing</button>}
  </div>;
}
