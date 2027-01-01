"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { intentTransitions, type HousingIntent, type IntentState } from "@evolvaer/contracts";
import { useAccount } from "../account-session";
import { useExperience } from "../account/role";
import { useHousingProfiles } from "../housing-profiles";
import { blankIntent, proposalConflicts, duplicate, fromProfile, households, previewService, realHousingIntentService, type Household } from "./model";
import { preview, realIntentEnabled } from "./entry";
import { Editor } from "./editor";
import "./intentions.css";

export default function Intentions() {
  const { profile } = useAccount();
  const role = useExperience();
  if (!preview) return <p>Housing intentions are unavailable. <Link href="/houses">Browse homes</Link></p>;
  if (!profile || role === "pending") return <p role="status">Checking account…</p>;
  if (!profile.userId || role === "expired") return <Link href="/login">Sign in to manage housing intentions</Link>;
  if (role === "unavailable") return <button onClick={() => location.reload()}>Account unavailable · Retry</button>;
  if (role !== "renter") return <p role="alert">Housing intentions are private to renter accounts.</p>;
  return <Dashboard key={profile.userId} account={profile.userId}/>;
}

function Dashboard({ account }: { account: string }) {
  const {activeProfile} = useHousingProfiles();
  const [rows, update] = useState<HousingIntent[]>();
  const [groups, setGroups] = useState<Household[]>([]);
  const [groupError, unavailable] = useState(false);
  const [draft, edit] = useState<HousingIntent>();
  const [busy, saving] = useState(false);
  const [error, fail] = useState("");
  const [online, connected] = useState(true);
  const [notice, announce] = useState("");
  useEffect(() => {
    let current = true;
    const network = () => connected(navigator.onLine);
    network();
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    async function load() {
      const groups = await households(account).catch(() => null);
      const service = realIntentEnabled ? realHousingIntentService() : previewService(account, groups ?? [], sessionStorage);
      const list = await service.list();
      if (!current) return;
      unavailable(!groups);
      setGroups(groups ?? []);
      update(list);
    }
    void load().catch(() => { if (current) fail("This tab could not read your intentions. Check browser storage."); });
    return () => {
      current = false;
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, [account]);

  async function save(row: HousingIntent) {
    saving(true); fail(""); announce("");
    try {
      if (row.groupId) {
        const latest = await households(account);
        const group = latest.find(g => g.id === row.groupId);
        if (!group?.owner || JSON.stringify(group.shared) !== JSON.stringify(groups.find(g => g.id === row.groupId)?.shared) ||
            (row.state === "active" && proposalConflicts(group.shared, row).length)) {
          fail("Group access or requirements changed. Reload before continuing."); return;
        }
      }
      const service = realIntentEnabled ? realHousingIntentService() : previewService(account,groups,sessionStorage);
      update(await service.save(row));
      edit(undefined); announce("Saved in this tab · " + row.state);
    } catch { fail("Couldn’t save. Check storage or group access and try again."); }
    finally { saving(false); }
  }
  const actions: Partial<Record<IntentState,string>> = {active:"Resume", paused:"Pause", archived:"Archive", fulfilled:"Mark fulfilled"};
  const start = (row?: HousingIntent) => { edit(row); fail(""); announce(""); };
  return <div className="intent-work">
    <div className="intent-banner">
      <Image src="/landing/plan-houses.webp" fill sizes="100vw" alt=""/>
      <div><strong>PRIVATE · {realIntentEnabled ? "LIVE" : "PREVIEW"}</strong><h1>Housing intentions</h1>
        <p>{realIntentEnabled ? "Saved to your account with account and household permissions." : "Saved in this tab until you close it. No live matching or alerts."}</p></div>
    </div>
    {!online && <p role="status">Offline · Changes stay in this tab. Group access requires a connection.</p>}
    {notice && <p role="status">{notice}</p>}
    {!rows && !error && <p role="status">Loading intentions…</p>}
    {rows && !draft && <>
      <div className="intent-actions">
        <button className="primary" onClick={() => start(blankIntent())}>＋ New intention</button>
        {activeProfile && activeProfile.recommendationsEnabled && <button onClick={() => start(fromProfile(activeProfile))}>
          Use areas, commute and limits from {activeProfile.name}</button>}
        <Link href="/houses">Browse homes →</Link>
      </div>
      <details id="household"><summary>Household intentions</summary>
        {groupError ? <p>Groups unavailable. Reconnect and reload.</p> : !groups.length ?
          <Link href="/groups">Open Groups to join a household</Link> : groups.map(group =>
          <div key={group.id}>{group.owner ? <button onClick={() => start({...blankIntent(),groupId:group.id,goal:"Household search"})}>
            Create for {group.name}</button> : <p>{group.name} · Only the owner can propose a search.</p>}</div>)}
      </details>
      {!rows.length && <h2>No intentions yet. Start when you’re ready.</h2>}
      <div className="intent-grid">{rows.map(row => <article key={row.id}>
        <strong>{row.state} · {groups.find(g => g.id === row.groupId)?.name ?? "Individual"}</strong>
        <h2>{row.name || "Untitled search"}</h2>
        <p>{row.goal} · {row.location.primary || "Location open"} · {row.urgency}</p>
        {row.state === "draft" && <p>Step {row.step+1} of 6</p>}
        {row.state === "active" && <p>Example only · 3 potential homes, 1 new listing</p>}
        {row.state !== "draft" && <details><summary>Review search</summary>
          <p>{row.location.alternatives.join(" · ") || "No alternative locations"}</p>
          <p>{row.budget.rentMinor === null ? "Rent open" : "£" + (row.budget.rentMinor / 100).toFixed(2) + " monthly rent"} · {row.budget.limit}</p>
          <p>{Object.keys(row.requirements).length} preferences · Alerts {row.notifications} (preview)</p>
        </details>}
        {row.reviewDate && <p>Review {row.reviewDate}</p>}
        <div className="intent-actions">
          {["draft","active","paused"].includes(row.state) && <button disabled={busy} onClick={() => start({...row, step:row.state === "draft" ? row.step : 0})}>
            {row.state === "draft" ? "Continue draft" : "Edit"}</button>}
          <button disabled={busy} onClick={() => start(duplicate(row))}>Duplicate</button>
          {intentTransitions[row.state].filter(next => !(row.state === "draft" && next === "active")).map(next =>
            <button key={next} disabled={busy} onClick={() => {
              if ((next === "archived" || next === "fulfilled") && !window.confirm(actions[next] + " this intention?")) return;
              void save({...row,state:next});
            }}>{actions[next]}</button>)}
        </div>
      </article>)}</div>
    </>}
    {draft && <Editor initial={draft} group={groups.find(g => g.id === draft.groupId)} busy={busy} close={() => start()} save={save}/>}
    {error && <p role="alert">{error} {!rows && <button onClick={() => location.reload()}>Retry</button>}</p>}
  </div>;
}
