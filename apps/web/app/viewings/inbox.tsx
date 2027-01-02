"use client";

import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { useExperience } from "../account/role";
import { catalog, listingPhoto } from "../houses/catalog";
import { PropertyContact, useInboxUnread, useViewingPreview } from "./preview";
import { reminderDue, viewingStatus, type Conversation } from "./model";
import { enquiryFilters, matchesEnquiry, type EnquiryFilter } from "./enquiries";
import "./inbox.css";

const filters = ["All", "Upcoming", "Pending", "Confirmed", "Cancelled", "Declined", "Past"] as const;
type Filter = typeof filters[number] | "Time changes";
const queues = ["Pending","Confirmed","Time changes"] as const;
const localDate = (date: Date) => date.toDateString();

function Calendar({ starts, day, select, initialStart }: {
  starts: number[]; initialStart?: number; day: string; select: (date: string) => void;
}) {
  const [month, setMonth] = useState(() => new Date(day || (initialStart ?? starts[0] ?? Date.now())));
  const year = month.getFullYear();
  const index = month.getMonth();
  const offset = (new Date(year,index,1).getDay()+6)%7;
  const days = new Date(year,index+1,0).getDate();
  const occupied = new Set(starts.map(start=>localDate(new Date(start))));
  function shift(amount: number) {
    select("");
    setMonth(new Date(year,index+amount,1));
  }
  return <section className="view-month" aria-label="Viewing calendar">
    <header>
      <button aria-label="Previous month" onClick={()=>shift(-1)}>‹</button>
      <strong aria-live="polite">{month.toLocaleDateString("en-GB",{month:"long",year:"numeric"})}</strong>
      <button aria-label="Next month" onClick={()=>shift(1)}>›</button>
    </header>
    <div className="view-days">
      {["Mo","Tu","We","Th","Fr","Sa","Su"].map(d=><small key={d}>{d}</small>)}
      {Array.from({length:days},(_,i)=>{
        const date = new Date(year,index,i+1);
        const key = localDate(date);
        const style = i===0 ? {gridColumnStart:offset+1} : undefined;
        return occupied.has(key) ?
          <button key={key} style={style} aria-pressed={day===key}
            aria-label={date.toLocaleDateString("en-GB",{dateStyle:"long"})}
            onClick={()=>select(day===key ? "" : key)}>{i+1}</button> :
          <span key={key} style={style}>{i+1}</span>;
      })}
    </div>
    {day && <button className="view-clear" onClick={()=>select("")}>All dates ×</button>}
  </section>;
}

function latest(thread: Conversation) {
  return thread.messages.at(-1)?.body ?? "Start a message";
}

export function InboxFrame({children}:{children:ReactNode}) {
  return <div className="landing cw-home inbox-page">
    <div className="cw-wrap viewing-inbox">{children}</div>
  </div>;
}

export function ViewingInbox({messagesFirst = false}: {messagesFirst?: boolean} = {}) {
  const store = useViewingPreview();
  const unread = useInboxUnread();
  const role = useExperience();
  const [mode, setMode] = useState<"Message"|"Viewing"|undefined>(messagesFirst ? "Message" : undefined);
  const [enquiry,setEnquiry] = useState<EnquiryFilter>("All");
  const [opened,setOpened] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [jump,setJump] = useState(0);
  const [day, setDay] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(()=>{
    if (location.hash==="#messages") setMode("Message");
    const target = catalog.find(home=>home.origin==="demo" && location.hash==="#viewing-"+home.id);
    if (target && store?.threads[target.id]?.viewing) {
      setSelected(target.id);
      setJump(n=>n+1);
      setMode("Viewing");
      document.getElementById("view-detail")?.focus();
    }
  },[]);
  useEffect(()=>{
    const timer = window.setInterval(()=>setNow(Date.now()),15000);
    return ()=>window.clearInterval(timer);
  },[]);
  if (!store || role==="pending") return <InboxFrame><p role="status">Loading preview…</p></InboxFrame>;
  if (role!=="renter" && role!=="agent" && role!=="landlord") return <InboxFrame><p role="alert">Account unavailable.</p></InboxFrame>;
  const homes = catalog.filter(home=>home.origin==="demo" && store.threads[home.id]);
  const bookings = homes.flatMap(home=>{
    const viewing = store.threads[home.id].viewing;
    return viewing ? [{home, start:viewing.start, status:viewingStatus(viewing,now),
      reminder:reminderDue(viewing,now), changing:viewing.state==="Confirmed" && viewing.start>now && (viewing.proposal?.start ?? 0)>now}] : [];
  }).sort((a,b)=>a.start-b.start);
  const professional = role==="agent" || role==="landlord";
  const calendar = (mode ?? (professional || bookings.length ? "Viewing" : "Message")) === "Viewing";
  const counts = {
    Pending: bookings.filter(item=>item.status==="Pending").length,
    Confirmed: bookings.filter(item=>item.status==="Confirmed").length,
    "Time changes": bookings.filter(item=>item.changing).length,
  };
  const filtered = bookings.filter(({status,changing})=>
    filter==="All" || filter===status || (filter==="Time changes" && changing) ||
    (filter==="Upcoming" && (status==="Pending" || status==="Confirmed")));
  const matches = filtered.filter(({start})=>!day || day===localDate(new Date(start)));
  function showQueue(value:Filter) {
    setFilter(value);
    setDay("");
    setSelected("");
  }
  const side = store.perspective ?? (role==="renter" ? "renter" : "professional");

  const next = bookings.find(item=>professional ? item.status==="Confirmed" : item.reminder);
  const term = query.trim().toLowerCase();
  const managing = professional && side==="professional" && !calendar;
  const example = managing && !homes.length ? catalog.find(home=>home.origin==="demo") : undefined;
  const searched = homes.filter(home=>
    !term || home.name.toLowerCase().includes(term) || home.area.toLowerCase().includes(term) ||
    store.threads[home.id].messages.some(message=>message.body.toLowerCase().includes(term)));
  const conversations = (value:EnquiryFilter)=>searched.filter(home=>
    matchesEnquiry(store.threads[home.id],value,store.unread(home.id,side),now));
  const rows = calendar ? matches.map(item=>item.home) : managing ? conversations(enquiry) : searched;
  // Reading or replying can remove the open conversation from its queue.
  const pinned = managing && enquiry!=="All" ? searched.find(home=>home.id===opened) : undefined;
  const active = pinned ?? rows.find(home=>home.id===selected) ?? rows[0];
  return <InboxFrame>
    <header className="view-banner">
      <p>Example workspace · Clears on refresh</p>
      <h1>{professional ? (role==="agent" ? "Agent" : "Landlord")+" · "+(calendar ? "Viewings" : "Messages") : "Messages & viewings"}</h1>
      <Link href="/houses?sample=1">Browse example homes →</Link>
    </header>
    {next && <button className="view-next" onClick={()=>{
      if (professional) setJump(n=>n+1);
      setDay(professional ? localDate(new Date(next.start)) : ""); setFilter("All"); setSelected(next.home.id); setMode("Viewing");
      requestAnimationFrame(()=>document.getElementById("view-detail")?.focus());
    }}>
      <span>Next viewing · {next.home.name}</span>
      <time dateTime={new Date(next.start).toISOString()}>
        {new Date(next.start).toLocaleString("en-GB",professional ? {dateStyle:"medium",timeStyle:"short"} : {weekday:"short",hour:"2-digit",minute:"2-digit"})} →
      </time>
    </button>}
    <div className="view-switch" role="tablist" aria-label="Inbox">
      {(["Message", "Viewing"] as const).map(tab=>{
        const viewing = tab==="Viewing";
        const chosen = calendar===viewing;
        return <button key={tab} id={"tab-"+tab} role="tab" aria-selected={chosen}
          aria-controls="inbox-panel" tabIndex={chosen ? 0 : -1} onClick={()=>setMode(tab)}
          onKeyDown={event=>{
            const next = event.key==="Home" ? "Message" : event.key==="End" ? "Viewing"
              : ["ArrowLeft","ArrowRight"].includes(event.key) ? (viewing ? "Message" : "Viewing") : null;
            if (!next) return;
            event.preventDefault();
            setMode(next);
            document.getElementById("tab-"+next)?.focus();
          }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
            <path d={viewing ? "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 15l3 3 5-5" : "M3 4h18v13H9l-6 4zM7 9h10M7 13h6"}/>
          </svg>
          {viewing ? "Viewings" : "Messages"}
          <span>{viewing ? bookings.length : homes.length}</span>
        </button>;
      })}
    </div>
    <div id="inbox-panel" role="tabpanel" tabIndex={0} aria-labelledby={calendar ? "tab-Viewing" : "tab-Message"}>
      {professional && calendar && <div className="view-queues" role="group" aria-label="Viewing queues">
        {queues.map(value=><button key={value} type="button" aria-pressed={filter===value}
          onClick={()=>showQueue(filter===value ? "All" : value)}>
          <strong>{counts[value]}</strong>{value}
        </button>)}
      </div>}
      {!(calendar ? bookings.length : homes.length) ?
        <div className="view-empty" role="status">
          <strong>{calendar ? "No viewing requests yet." : "No conversations yet."}</strong>
          <p>{professional
            ? calendar ? "Open an example home to offer viewing times." : "Example property conversations will appear here."
            : calendar ? "Choose a home and request a time to visit." : "Message a landlord or agent from a property page."}</p>
          {example && <button type="button" className="cw-pill blue" onClick={()=>{
            store.update(example.id,"renter",{type:"message",body:"Example enquiry · Could I arrange a viewing at "+example.name+"?"});
          }}>Try an example enquiry</button>}
        </div> :
      <div className="view-columns">
        <div className="view-list">
          {!calendar && <>
            <input type="search" className="view-search" aria-label="Search conversations"
              placeholder={managing ? "Search enquiries" : "Search homes, areas or messages"} value={query} onChange={e=>{setQuery(e.target.value);setOpened("");}}/>
            {managing && <div className="enquiry-filters" role="group" aria-label="Conversation filters">
              {enquiryFilters.map(value=><button key={value} type="button" aria-pressed={value===enquiry}
                onClick={()=>{setEnquiry(value);setOpened("");}}>
                {value} <strong>{conversations(value).length}</strong>
              </button>)}
            </div>}
            {unread>0 && <small>{unread} unread {unread===1 ? "message" : "messages"}</small>}
          </>}
          {calendar && <>
            <Calendar key={(professional ? filter : "calendar")+":"+jump}
              initialStart={filtered.find(item=>item.home.id===selected)?.start}
              starts={(professional ? filtered : bookings).map(item=>item.start)} day={day} select={setDay}/>
            <label>Viewings <select value={filter} onChange={e=>professional ? showQueue(e.target.value as Filter) : setFilter(e.target.value as Filter)}>
              {professional && <option>Time changes</option>}
              {filters.map(value=><option key={value}>{value}</option>)}
            </select></label>
          </>}
          {professional && calendar && (day || filter!=="All") &&
            <button className="view-clear" onClick={()=>showQueue("All")}>Show all viewings</button>}
          {!rows.length && <p role="status">{calendar ? "No viewings match these filters." : pinned ? "No more matches. Conversation still open." : "No matching conversations."}</p>}
          {managing && (query || enquiry!=="All") && <button type="button" className="view-clear"
            onClick={()=>{setEnquiry("All");setOpened("");setQuery("");}}>Clear filters</button>}
          {rows.map(home=>{
            const count = calendar ? 0 : store.unread(home.id,side);
            const booking = bookings.find(item=>item.home===home);
            return <button key={home.id} className="view-row" aria-pressed={active===home}
              onClick={()=>{
                if (managing) setOpened(home.id);
                if (!calendar) store.markRead(home.id,side);
                setSelected(home.id);
                requestAnimationFrame(()=>document.getElementById("view-detail")?.focus());
              }}>
              <Image src={listingPhoto(home.image)} width={54} height={54} alt=""/>
              <span><strong>{home.name}</strong>
                <span>{calendar && booking ? booking.status+" · "+new Date(booking.start).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}) : latest(store.threads[home.id])}</span>
                {managing && <small>{home.area}</small>}
                {booking?.changing && <small>New time proposed</small>}
                {booking?.reminder && <small>Within 24 hours</small>}
              </span>
              {count>0 && <small className="view-unread">{count} unread</small>}
            </button>;
          })}
        </div>
        {active && <div id="view-detail" tabIndex={-1}
          onFocusCapture={()=>{if (managing) setOpened(active.id);}}>
          <PropertyContact key={active.id} home={active} inbox={calendar ? "Viewing" : "Message"}/>
        </div>}
      </div>}
    </div>
  </InboxFrame>;
}
