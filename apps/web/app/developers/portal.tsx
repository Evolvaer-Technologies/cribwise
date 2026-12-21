"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiScope } from "@evolvaer/contracts";
import { supabase } from "@/lib/supabase-browser";
import { useAccount } from "../account-session";

type Org = { organizationId: string; name: string; role: string };
type Key = { id: string; expiresAt: string; revokedAt: string | null; scopes: string[] };
type Usage = { used: number; allowance: number; requests: number; overageUnits: number; overageMinor: number };

export function Portal() {
  const { profile } = useAccount();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [status, setStatus] = useState("Loading access…");
  useEffect(() => {
    if (!profile?.userId || !supabase) return;
    let current = true;
    void supabase.rpc("list_cribwise_business_organizations").then(({ data, error }) => {
      if (!current) return;
      const allowed = ((data ?? []) as Org[]).filter(o => ["owner", "billing_admin"].includes(o.role));
      setOrgs(allowed);
      setStatus(error ? "Access unavailable." : allowed.length ? "" : "Organisation owner or billing access required.");
    });
    return () => { current = false; };
  }, [profile?.userId]);
  if (!profile?.userId) return <p><Link href="/login">Sign in</Link> to manage access.</p>;
  return <><p role="status">{status}</p>{orgs.map(org => <Client key={org.organizationId} org={org} />)}</>;
}

function Client({ org }: { org: Org }) {
  const id = org.organizationId;
  const [secret, setSecret] = useState("");
  const [keys, setKeys] = useState<Key[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<Usage | null>();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  useEffect(() => {
    if (!secret) return;
    const timer = setTimeout(() => setSecret(""), 60000);
    return () => clearTimeout(timer);
  }, [secret]);
  async function action(task: (client: NonNullable<typeof supabase>) => Promise<string>) {
    if (!supabase || busy) return;
    setBusy(true);
    setSecret("");
    setMessage("");
    try { setMessage(await task(supabase)); }
    catch { setMessage("Action unavailable. Check access and plan settings."); }
    finally { setBusy(false); }
  }
  function sandbox(create: boolean) {
    void action(async db => {
      const { data, error } = await db.rpc("manage_cribwise_sandbox_key", { p_org: id, p_create: create });
      if (error) throw error;
      setSecret(data ?? "");
      return create ? "New sandbox key issued for seven days." : "Sandbox access revoked.";
    });
  }
  return <section className="move-card">
    <h2>{org.name}</h2>
    <p role="status">{message}</p>
    {secret && <aside><p>Copy this key now. It disappears in 60 seconds or when you take another action.</p>
      <code>{secret}</code> <button onClick={() => setSecret("")}>Hide key</button></aside>}
    <fieldset disabled={busy}>
      {org.role === "owner" && <>
        <h3>Sandbox</h3>
        <button onClick={() => sandbox(true)}>Issue and replace sandbox key</button>
        <button onClick={() => sandbox(false)}>Revoke sandbox key</button>
        <h3>Live credentials</h3>
        <form onSubmit={e => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void action(async db => {
            const scopes = data.getAll("scope").map(String);
            if (!scopes.length) return "Select at least one permission.";
            const result = await db.rpc("issue_cribwise_api_key", { p_org: id, p_scopes: scopes,
              p_expiry: new Date(String(data.get("expiry"))).toISOString() });
            if (result.error) throw result.error;
            setSecret(result.data.secret);
            setKeys([]);
            return "Live credential issued.";
          });
        }}>
          {apiScope.options.map(scope => <label key={scope}><input type="checkbox" name="scope" value={scope} /> {scope}</label>)}
          <label>Expires at local time <input required type="datetime-local" name="expiry" /></label>
          <button>Issue live key</button>
        </form>
        <button onClick={() => action(async db => {
          setKeys([]);
          const result = await db.rpc("list_cribwise_api_keys", { p_org: id });
          if (result.error) throw result.error;
          setKeys(result.data);
          return result.data.length ? "" : "No live credentials.";
        })}>Refresh live keys</button>
        {keys.map(k => <p key={k.id}>{k.id} · {k.scopes.join(", ")} · Expires {new Date(k.expiresAt).toLocaleString()}
          {k.revokedAt ? " · Revoked" : <button onClick={() => action(async db => {
            const result = await db.rpc("revoke_cribwise_api_key", { p_org: id, p_key: k.id });
            if (result.error) throw result.error;
            setKeys(keys.filter(x => x.id !== k.id));
            return "Live key inactive.";
          })}>Revoke</button>}</p>)}
      </>}
      <h3>Usage and billing</h3>
      <label>UTC month <input type="month" value={month} onChange={e => {
        setMonth(e.target.value); setUsage(undefined);
      }} /></label>
      <button disabled={!month} onClick={() => action(async db => {
        setUsage(undefined);
        const result = await db.rpc("cribwise_api_usage", { p_org: id, p_month: month + "-01" });
        if (result.error) throw result.error;
        setUsage(result.data);
        return result.data ? "" : "No billing record for this month.";
      })}>Check usage</button>
      {usage && <p>{usage.requests} requests · {usage.used} units · {usage.allowance} included ·
        {usage.overageUnits} overage units · £{(usage.overageMinor / 100).toFixed(2)} overage</p>}
      <details><summary>Optional pilot feedback</summary>
        <form onSubmit={e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void action(async db => {
            const result = await db.rpc("submit_cribwise_api_pilot", { p_org: id,
              p_integrated: form.get("done") === "yes", p_minutes: Number(form.get("minutes")),
              p_pence: Number(form.get("offer")) * 100 });
            if (result.error) throw result.error;
            return "Organisation feedback saved.";
          });
        }}>
          <label>Integration completed? <select required name="done" defaultValue="">
            <option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option></select></label>
          <label>Minutes spent <input required type="number" min="0" max="525600" name="minutes" /></label>
          <label>Monthly willingness to pay (whole GBP) <input required type="number" min="0" max="1000000" name="offer" /></label>
          <button>Submit non-binding feedback</button>
        </form>
      </details>
    </fieldset>
  </section>;
}
