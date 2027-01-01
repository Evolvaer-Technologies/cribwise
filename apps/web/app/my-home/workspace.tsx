"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { privateResidence, type PrivateResidence } from "@evolvaer/contracts";
import { supabase } from "@/lib/supabase-browser";
import { useAccount } from "../account-session";
import { TenancyDocumentAssistant } from "../intelligence/tenancy-document-assistant";
import { TenancyForm, TenancyTimeline } from "./residence";
import { PostMove } from "./post-move";
import { Expenses } from "./expenses";

export function MyHome() {
  const { profile } = useAccount();
  const [homes, setHomes] = useState<PrivateResidence[]>([]);
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("Loading homes…");
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = useCallback((id: string) => {
    setSelected(id);
    setRevision(n => n + 1);
  }, []);
  useEffect(() => {
    if (!profile?.userId) return;
    if (!supabase) {
      setNotice("Homes unavailable.");
      return;
    }
    let current = true;
    void supabase.rpc("list_cribwise_residences").then(({ data, error }) => {
      if (!current) return;
      const result = privateResidence.array().safeParse(data);
      setFailed(!!error || !result.success);
      setHomes(!error && result.success ? result.data : []);
      setNotice(error || !result.success ? "Homes unavailable. Please retry." : "");
    });
    const refresh = () => setRevision(n => n + 1);
    window.addEventListener("focus", refresh);
    return () => { current = false; window.removeEventListener("focus", refresh); };
  }, [profile?.userId, revision]);
  if (!profile) return <p role="status">Loading homes…</p>;
  if (!profile.userId) return <section className="living-panel living-welcome">
      <h2>Your household in one place</h2>
      <p>Track expenses, tenancy dates and repairs.</p>
      <Link className="cw-pill blue" href="/login">Sign in</Link>
  </section>;
  const home = homes.find(h => h.id === selected) ?? homes[0];
  return <>
    <div className="living-actions">
      {home && <label>Household <select value={home.id} onChange={e => setSelected(e.target.value)}>
        {homes.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
      </select></label>}
      <Link href="/houses">Browse homes</Link>
      <Link href="/notifications#reminders">Reminders</Link>
    </div>
    <p role="status">{notice}</p>
    {failed && <button onClick={() => {
      setFailed(false);
      setNotice("Loading homes…");
      setRevision(n => n + 1);
    }}>Retry loading homes</button>}
    {home && <Household key={home.id + (home.closedAt ?? "")} home={home} reload={reload} revision={revision} />}
    {!home && !notice && <h2>Set up your household</h2>}
    <div className="living-setup">
    <details className="living-panel" key={"create-" + homes.length}>
      <summary>Add a private home</summary>
      <TenancyForm saved={reload} />
    </details>
    <details className="living-panel" key={"join-" + homes.length}>
      <summary>Join a household</summary>
      <p>Existing members will see your nickname. Only join if you recognise the invitation.</p>
      <form onSubmit={async e => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const result = await supabase?.rpc("join_cribwise_residence", {
          p_token: String(data.get("code")).trim(), p_nickname: String(data.get("name")),
        });
        if (!result || result.error) return setNotice("Invitation unavailable or expired.");
        reload(result.data);
      }}>
        <label>Single-use code <input required autoComplete="off" name="code" maxLength={64} /></label>
        <label>Nickname <input required name="name" maxLength={60} /></label>
        <button>Join home</button>
      </form>
    </details>
    </div>
  </>;
}

function Household({ home, reload, revision }: { home: PrivateResidence; reload: (id: string) => void; revision: number }) {
  const expenses = useRef<HTMLHeadingElement>(null);
  const members = useRef<HTMLDetailsElement>(null);
  const tenancy = useRef<HTMLDetailsElement>(null);
  const vault = useRef<HTMLDetailsElement>(null);
  const owner = home.role === "owner";
  const [token, setToken] = useState("");
  const [notice, setNotice] = useState("");
  async function invitation(create: boolean) {
    const result = await supabase?.rpc("invite_cribwise_resident", { p_home: home.id, p_create: create });
    setToken(result?.data ?? "");
    setNotice(!result || result.error ? "Invitation unavailable." : create ? "Code ready." : "Code cancelled.");
  }
  async function remove(id: string) {
    if (!window.confirm("End membership? Previous allocations and contributions stay in the ledger.")) return;
    const result = await supabase?.rpc("remove_cribwise_resident", { p_home: home.id, p_member: id });
    if (!result || result.error) return setNotice("Could not end membership.");
    setToken("");
    reload(home.id);
  }
  return <>
    {home.closedAt && <p>Closed on {home.closedAt.slice(0,10)} · Private archive</p>}
    <p role="status">{notice}</p>
    <div className="home-shortcuts" role="group" aria-label="Household shortcuts">
      {[
        { label: "Expenses", target: expenses, colour: "#ffda51", path: "M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 13h4" },
        { label: "Members", target: members, colour: "#ff79a8", path: "M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M1 20a7 6 0 0 1 14 0 M16 5a3 3 0 0 1 0 6 M17 14q5 0 5 6" },
        ...(owner ? [
          { label: "Tenancy", target: tenancy, colour: "#97e6c7", path: "M3 6h18v15H3z M7 3v6 M17 3v6 M3 11h18 M9 16l2 2 4-4" },
          { label: "Documents", target: vault, colour: "#b9c5ff", path: "M2 5h8l3 3h9v12H2z M2 11h20" },
        ] : []),
      ].map(({ label, target, colour, path }) =>
        <button key={label} onClick={() => {
          const node = target.current;
          if (!node) return;
          if (node instanceof HTMLDetailsElement) node.open = true;
          (node.querySelector("summary") ?? node).focus({ preventScroll: true });
          node.scrollIntoView({ block: "start" });
        }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" style={{ background: colour }}>
            <path d={path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          {label}
        </button>
      )}
    </div>
    <Expenses headingRef={expenses} key={home.id} home={home} revision={revision} />
    <details ref={members} className="living-panel">
      <summary>Household members ({home.members.length})</summary>
      {home.members.map(m => <p key={m.id}>{m.name} {m.id === home.memberId && "(you)"}
        {(owner ? m.id !== home.memberId : m.id === home.memberId) &&
          <button onClick={() => remove(m.id)}>{owner ? "Remove" : "Leave household"}</button>}
      </p>)}
      {owner && !home.closedAt && <>
        <p>Share privately. Anyone with the code can join once within 24 hours. A replacement invalidates the previous code.</p>
        <button onClick={() => invitation(true)}>Create or replace code</button>
        <button onClick={() => invitation(false)}>Cancel code</button>
        {token && <p><code>{token}</code></p>}
      </>}
    </details>
    <button onClick={async () => {
      const result = await supabase?.rpc("export_cribwise_residence", { p_home: home.id });
      if (!result?.data || result.error) return setNotice("Export unavailable.");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(result.data,null,2)], { type: "application/json" }));
      link.download = "my-home.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }}>Download my home records (JSON)</button>
    {owner && <>
      <details ref={tenancy} className="living-panel">
        <summary>Private tenancy</summary>
        <TenancyTimeline home={home} />
        {!home.closedAt && <p className="home-reminder">
          In-app reminders start 30 days before each date when Cost changes is enabled.{" "}
          <Link href="/notifications#cost-changes">Review notification settings</Link>
        </p>}
        {!home.closedAt && <TenancyForm key={JSON.stringify(home.tenancy)} home={home} saved={reload} />}
      </details>
      <details ref={vault} className="living-panel">
        <summary>Private document vault</summary>
        <TenancyDocumentAssistant readOnly={!!home.closedAt} residenceId={home.id} />
      </details>
      <PostMove home={home} />
      {!home.closedAt && <details className="living-panel">
        <summary>Close this home</summary>
        <p>Keep a private archive. Closing ends all memberships except yours, invitations, reminders and study participation.</p>
        <button onClick={async () => {
          if (!window.confirm("Close permanently and revoke household access?")) return;
          const result = await supabase?.rpc("close_cribwise_residence", { p_home: home.id });
          if (!result || result.error) return setNotice("Closure unavailable.");
          reload(home.id);
        }}>Close home</button>
      </details>}
      <details className="living-panel">
        <summary>Delete this home</summary>
        <p>Deletes household records for everyone. Private document originals retain their separate seven-day expiry. Delete them in the vault first for immediate removal.</p>
        <button onClick={async () => {
          if (!window.confirm("Permanently delete this household and all expense records?")) return;
          const result = await supabase?.rpc("delete_cribwise_residence", { p_home: home.id });
          if (!result || result.error) return setNotice("Deletion unavailable.");
          reload("");
        }}>Delete home permanently</button>
      </details>
    </>}
  </>;
}
