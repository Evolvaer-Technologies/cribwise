"use client";

import Image from "next/image";
import Link from "next/link";
import { createPortal } from "react-dom";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useExperience } from "../account/role";
import { catalog, listingPhoto, type Listing } from "../houses/catalog";
import { previewEnabled, transition, viewingStatus, type Action, type Conversation, type Side } from "./model";
import { ViewingPreparation } from "./preparation";
import { Schedule } from "./schedule";
import { replies } from "./enquiries";
import "./viewings.css";

type Inbox = {
  checks: Record<string,string[]>;
  setChecks: (id:string, next:string[])=>void;
  threads: Record<string, Conversation>;
  perspective?: Side;
  unread: (id: string, side: Side) => number;
  markRead: (id: string, side: Side) => void;
  setPerspective: (side: Side) => void;
  update: (id: string, sender: Side, action: Action) => void;
};
const Preview = createContext<Inbox | null>(null);
export function useViewingPreview() { return useContext(Preview); }

export function useInboxUnread() {
  const store = useViewingPreview();
  const role = useExperience();
  if (!store || !["renter","agent","landlord"].includes(role)) return 0;
  const side = store.perspective ?? (role==="renter" ? "renter" : "professional");
  return Object.keys(store.threads).reduce((total,id)=>total+store.unread(id,side),0);
}

export function ViewingPreviewProvider({ children }: { children: ReactNode }) {
  const [threads, setThreads] = useState<Inbox["threads"]>({});
  const [perspective, setPerspective] = useState<Side>();
  const [checks, setProgress] = useState<Inbox["checks"]>({});
  function setChecks(id:string,next:string[]) {
    setProgress(previous=>({...previous,[id]:next}));
  }
  const [seen, setSeen] = useState<Record<string, number>>({});
  if (!previewEnabled) return children;
  function unread(id: string, side: Side) {
    return threads[id]?.messages.slice(seen[side+":"+id] ?? 0).filter(m=>m.sender!==side).length ?? 0;
  }
  function markRead(id: string, side: Side) {
    const count = threads[id]?.messages.length;
    if (!count) return;
    const key = side+":"+id;
    setSeen(previous => (previous[key] ?? 0) >= count ? previous : {...previous, [key]:count});
  }
  function update(id: string, sender: Side, action: Action) {
    if (!catalog.some(home => home.id === id && home.origin === "demo")) return;
    const now = Date.now();
    setThreads(previous => {
      const thread = previous[id] ?? { messages: [] };
      const next = transition(thread, sender, action, now);
      return next === thread ? previous : { ...previous, [id]: next };
    });
  }
  return <Preview.Provider value={{threads, checks, setChecks, update, unread, markRead, perspective, setPerspective}}>{children}</Preview.Provider>;
}

const labels = { renter: "Renter", professional: "Landlord / agent" };
const actions = [
  ["Message", "M3 4h18v13H9l-6 4zM7 9h10M7 13h6"],
  ["Call", "M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q0 2-4 1Q4 18 3 7q-1-4 1-4Z"],
  ["Viewing", "M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M9 15l2 2 4-4"],
] as const;

type Panel = "Message" | "Viewing";

export function PropertyContact({home, inbox, start}: {home: Listing; inbox?: Panel; start?: Panel}) {
  const store = useContext(Preview);
  const role = useExperience();
  if (!store || home.origin !== "demo" || !["renter","landlord","agent"].includes(role)) return null;
  return <Contact key={home.id + role} home={home} store={store} inbox={inbox} start={start}
    initial={role === "renter" ? "renter" : "professional"} />;
}

function Contact({home, store, initial, inbox, start}: {home: Listing; store: Inbox; initial: Side; inbox?: Panel; start?: Panel}) {
  const thread = store.threads[home.id];
  const viewing = thread?.viewing;
  const side = store.perspective ?? initial;
  const [panel, setPanel] = useState<string>(inbox ?? start ?? "");
  useEffect(() => {
    if (inbox) { setPanel(inbox); setCalling(false); }
  }, [inbox]);
  const composer = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [calling, setCalling] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!thread) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [thread]);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [panel, thread?.messages]);
  const expired = viewing && viewingStatus(viewing, now) === "Past";
  const send = (action: Action) => store.update(home.id, side, action);
  const read = () => store.markRead(home.id, side);
  const other = side === "renter" ? "landlord / agent" : "renter";
  return <section className="view-contact" aria-label={"Contact preview for "+home.name}>
    <header>
      {inbox ? <Link className="view-summary" href={"/houses/demo-"+home.id}>
        <Image src={listingPhoto(home.image)} width={64} height={64} alt=""/>
        <span><strong>{home.name} ↗</strong><small>{home.area}</small>
          <small>£{home.rent}/wk · {home.beds} {home.beds===1 ? "bed" : "beds"}</small>
        </span>
      </Link> : <strong>Contact landlord or agent</strong>}
      {!inbox && <Link href={viewing ? "/viewings#viewing-"+home.id : "/viewings"}>My viewings →</Link>}
    </header>
    <small>Preview only · Nothing is sent, dialled or reserved. Clears on refresh.</small>
    <div className="view-actions">
      {actions.map(([name,path]) => <button key={name} type="button" aria-expanded={panel === name}
        onClick={()=>{if (name==="Message" && panel!==name) read(); setPanel(panel === name ? "" : name); setCalling(false);}}>
        <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>
        {name === "Viewing" ? viewing ? "Viewing" : side === "renter" ? "Book viewing" : "Viewings" : name}
      </button>)}
    </div>
    {viewing && <div className="view-ticket" role="status" data-state={expired ? "Past" : viewing.state}>
      <span aria-hidden="true">
        {new Date(viewing.start).toLocaleDateString("en-GB",{month:"short"})}
        <b>{new Date(viewing.start).getDate()}</b>
      </span>
      <div>
        <strong>Viewing · {expired ? "Past" : viewing.state}</strong>
        <time dateTime={new Date(viewing.start).toISOString()}>
          {new Date(viewing.start).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"})} · local time
        </time>
      </div>
    </div>}
    {panel && <>
      <label>Preview as <select value={side} onChange={e=>{
        store.setPerspective(e.target.value === "renter" ? "renter" : "professional");
        setDraft(""); setCalling(false);
      }}>
        <option value="renter">Renter</option><option value="professional">Landlord / agent</option>
      </select></label>
      {panel === "Message" && <>
        <div ref={log} onFocus={read} onClick={read} tabIndex={0} role="log" aria-label="Example conversation">
          {thread?.messages.map(({sender,body},i)=><p key={i} data-mine={sender===side}><strong>{sender===side ? "You" : labels[sender]}</strong>{body}</p>)}
        </div>
        {inbox && initial==="professional" && side==="professional" &&
          <div className="enquiry-replies" role="group" aria-label="Quick replies">
            <small>Quick replies · Edit before sending</small>
            {replies.map(([label,text])=>{
              const next = draft ? draft+"\n"+text : text;
              return <button type="button" key={label} disabled={next.length>600} onClick={()=>{
                setDraft(next);
                composer.current?.focus();
              }}>{label}</button>;
            })}
          </div>}
        <form onSubmit={e=>{e.preventDefault(); send({type:"message",body:draft}); setDraft("");}}>
          <label>Message {other}<textarea ref={composer} onFocus={read} required rows={2} maxLength={600} value={draft}
            placeholder={side==="professional" ? "Write a reply…" : "Is this home still available?"} onChange={e=>setDraft(e.target.value)}/></label>
          <button disabled={!draft.trim()}>Send preview</button>
        </form>
      </>}
      {panel === "Call" && <div>
        <p role="status">{calling ? "Simulated call · No connection" : "No phone number is shared."}</p>
        <button type="button" onClick={()=>setCalling(!calling)}>{calling ? "End preview" : "Preview call to "+other}</button>
      </div>}
      {panel==="Viewing" && side==="renter" && viewing?.state==="Confirmed" && !expired &&
        <ViewingPreparation home={home} start={viewing.start} done={store.checks[home.id] ?? []}
          onChange={next=>store.setChecks(home.id,next)}/>}
      {panel === "Viewing" && <Schedule key={side} side={side} thread={thread} now={now} send={send}/>}
    </>}
  </section>;
}

export function ContactShortcuts({ home, pause }: { home: Listing; pause?: () => void }) {
  const store = useViewingPreview();
  const role = useExperience();
  const [panel, setPanel] = useState<Panel>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
  }, [panel]);
  if (!store || home.origin !== "demo" || !["renter","landlord","agent"].includes(role)) return null;
  return <div className="contact-shortcuts" role="group" aria-label={"Preview contact for "+home.name}>
    {actions.map(([name,path]) => name === "Call" ? null :
      <button key={name} type="button" aria-haspopup="dialog" onClick={() => {
        pause?.();
        setPanel(name);
      }}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d={path}/></svg>
        {name}
      </button>)}
    {panel && createPortal(
      <dialog className="contact-sheet" aria-label={home.name+" contact preview"} ref={dialog}
        onClose={()=>setPanel(undefined)} onCancel={event=>event.stopPropagation()}
        onKeyDown={event=>event.stopPropagation()} onTouchStart={event=>event.stopPropagation()}
        onTouchEnd={event=>event.stopPropagation()}>
        <header><strong>{home.name}</strong>
          <button type="button" aria-label="Close contact preview" onClick={()=>dialog.current?.close()}>×</button>
        </header>
        <PropertyContact home={home} start={panel}/>
      </dialog>, document.body)}
  </div>;
}
