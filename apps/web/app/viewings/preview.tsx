"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useExperience } from "../account/role";
import { catalog, type Listing } from "../houses/catalog";
import { previewEnabled, transition, type Action, type Conversation, type Side } from "./model";
import "./viewings.css";

type Inbox = {
  threads: Record<string, Conversation>;
  update: (id: string, sender: Side, action: Action) => void;
};
const Preview = createContext<Inbox | null>(null);

export function ViewingPreviewProvider({ children }: { children: ReactNode }) {
  const [threads, setThreads] = useState<Inbox["threads"]>({});
  if (!previewEnabled) return children;
  function update(id: string, sender: Side, action: Action) {
    if (!catalog.some(home => home.id === id && home.origin === "demo")) return;
    const now = Date.now();
    setThreads(previous => {
      const thread = previous[id] ?? { messages: [] };
      const next = transition(thread, sender, action, now);
      return next === thread ? previous : { ...previous, [id]: next };
    });
  }
  return <Preview.Provider value={{threads, update}}>{children}</Preview.Provider>;
}

const labels = { renter: "Renter", professional: "Landlord / agent" };
const actions = [
  ["Message", "M3 4h18v13H9l-6 4zM7 9h10M7 13h6"],
  ["Call", "M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q0 2-4 1Q4 18 3 7q-1-4 1-4Z"],
  ["Viewing", "M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M9 15l2 2 4-4"],
] as const;

export function PropertyContact({home, inbox = false}: {home: Listing; inbox?: boolean}) {
  const store = useContext(Preview);
  const role = useExperience();
  if (!store || home.origin !== "demo" || !["renter","landlord","agent"].includes(role)) return null;
  return <Contact key={home.id + role} home={home} store={store} inbox={inbox}
    initial={role === "renter" ? "renter" : "professional"} />;
}

function Contact({home, store, initial, inbox}: {home: Listing; store: Inbox; initial: Side; inbox: boolean}) {
  const thread = store.threads[home.id];
  const viewing = thread?.viewing;
  const [side, setSide] = useState(initial);
  const [panel, setPanel] = useState<string>(inbox ? viewing ? "Viewing" : "Message" : "");
  const [draft, setDraft] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [calling, setCalling] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!viewing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [viewing]);
  const expired = viewing && viewing.start <= now && ["Requested","Confirmed"].includes(viewing.state);
  const active = viewing && !expired && ["Requested","Confirmed"].includes(viewing.state);
  const send = (action: Action) => store.update(home.id, side, action);
  const other = side === "renter" ? "landlord / agent" : "renter";
  return <section className="view-contact" aria-label={"Contact preview for "+home.name}>
    <header>
      <strong>{inbox ? <Link href={"/houses/demo-"+home.id}>{home.name} ↗</Link> : "Contact landlord or agent"}</strong>
      {!inbox && <Link href="/viewings">My viewings →</Link>}
    </header>
    <small>Preview only · Nothing is sent, dialled or reserved. Clears on refresh.</small>
    <div className="view-actions">
      {actions.map(([name,path]) => <button key={name} type="button" aria-expanded={panel === name}
        onClick={()=>{setPanel(panel === name ? "" : name); setCalling(false);}}>
        <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>
        {name === "Viewing" ? viewing ? "Viewing" : side === "renter" ? "Book viewing" : "Viewings" : name}
      </button>)}
    </div>
    {viewing && <p role="status"><strong>{expired ? "Past" : viewing.state}</strong> · <time dateTime={new Date(viewing.start).toISOString()}>
      {new Date(viewing.start).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"})}
    </time> · local time</p>}
    {panel && <>
      <label>Preview as <select value={side} onChange={e=>{
        setSide(e.target.value === "renter" ? "renter" : "professional");
        setDraft(""); setDate(""); setError(""); setCalling(false);
      }}>
        <option value="renter">Renter</option><option value="professional">Landlord / agent</option>
      </select></label>
      {panel === "Message" && <>
        <div role="log" aria-label="Example conversation">
          {thread?.messages.map(({sender,body},i)=><p key={i} data-mine={sender===side}><strong>{labels[sender]}</strong> {body}</p>)}
        </div>
        <form onSubmit={e=>{e.preventDefault(); send({type:"message",body:draft}); setDraft("");}}>
          <label>Message {other}<textarea required rows={2} maxLength={600} value={draft}
            placeholder="Is this home still available?" onChange={e=>setDraft(e.target.value)}/></label>
          <button disabled={!draft.trim()}>Send preview</button>
        </form>
      </>}
      {panel === "Call" && <div>
        <p role="status">{calling ? "Simulated call · No connection" : "No phone number is shared."}</p>
        <button type="button" onClick={()=>setCalling(!calling)}>{calling ? "End preview" : "Preview call to "+other}</button>
      </div>}
      {panel === "Viewing" && <>
        {active ? <div className="view-actions">
          {side === "professional" && viewing.state === "Requested" && <>
            <button onClick={()=>send({type:"confirm"})}>Confirm</button>
            <button onClick={()=>send({type:"decline"})}>Decline</button>
          </>}
          {(side === "renter" || viewing.state === "Confirmed") &&
            <button onClick={()=>send({type:"cancel"})}>Cancel viewing</button>}
        </div> : side === "renter" ? <form onSubmit={e=>{
          e.preventDefault();
          const start = new Date(date).getTime();
          if (!Number.isFinite(start) || start <= Date.now()) return setError("Choose a future date and time.");
          send({type:"request", start}); setDate(""); setError("");
        }}>
          <label>Preferred date and time (local)<input type="datetime-local" required value={date}
            onChange={e=>{setDate(e.target.value);setError("");}}/></label>
          {error && <p role="alert">{error}</p>}
          <button>Request viewing</button>
        </form> : <p>No upcoming viewing.</p>}
      </>}
    </>}
  </section>;
}

export function ViewingInbox() {
  const store = useContext(Preview);
  const homes = catalog.filter(home=>store?.threads[home.id]);
  return <div className="cw-wrap viewing-inbox">
    <p className="cw-kicker">Example workspace</p>
    <h1>Messages &amp; viewings</h1>
    {!homes.length && <p>No conversations or viewing requests yet.</p>}
    <Link href="/houses?sample=1">Browse example homes →</Link>
    {homes.map(home=><PropertyContact key={home.id} home={home} inbox/>)}
  </div>;
}
