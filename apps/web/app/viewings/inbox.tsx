"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useExperience } from "../account/role";
import { catalog, listingPhoto } from "../houses/catalog";
import { PropertyContact, useViewingPreview } from "./preview";
import { reminderDue, viewingStatus, type Conversation } from "./model";
import "./inbox.css";

const filters = ["All", "Upcoming", "Pending", "Confirmed", "Cancelled", "Declined", "Past"] as const;
type Filter = typeof filters[number];
const localDate = (date: Date) => date.toDateString();

function Calendar({ starts, day, select }: {
  starts: number[]; day: string; select: (date: string) => void;
}) {
  const [month, setMonth] = useState(() => new Date(day || (starts[0] ?? Date.now())));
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

export function ViewingInbox() {
  const store = useViewingPreview();
  const role = useExperience();
  const [mode, setMode] = useState<"Message"|"Viewing">();
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [day, setDay] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(()=>{
    const timer = window.setInterval(()=>setNow(Date.now()),15000);
    return ()=>window.clearInterval(timer);
  },[]);
  if (!store || role==="pending") return <p role="status">Loading preview…</p>;
  if (role!=="renter" && role!=="agent" && role!=="landlord") return <p role="alert">Account unavailable.</p>;
  const homes = catalog.filter(home=>home.origin==="demo" && store.threads[home.id]);
  const bookings = homes.flatMap(home=>{
    const viewing = store.threads[home.id].viewing;
    return viewing ? [{home, start:viewing.start, status:viewingStatus(viewing,now),
      reminder:reminderDue(viewing,now), changing:viewing.state==="Confirmed" && viewing.start>now && (viewing.proposal?.start ?? 0)>now}] : [];
  }).sort((a,b)=>a.start-b.start);
  const calendar = (mode ?? (bookings.length ? "Viewing" : "Message")) === "Viewing";
  const matches = bookings.filter(({status,start})=>
    (!day || day===localDate(new Date(start))) &&
    (filter==="All" || filter===status || (filter==="Upcoming" && (status==="Pending" || status==="Confirmed"))));
  const rows = calendar ? matches.map(item=>item.home) : homes;
  const active = rows.find(home=>home.id===selected) ?? rows[0];
  return <div className="cw-wrap viewing-inbox">
    <header className="view-banner">
      <p>Example workspace · Clears on refresh</p>
      <h1>Messages &amp; viewings</h1>
      <Link href="/houses?sample=1">Browse example homes →</Link>
    </header>
    {!homes.length ? <p>No conversations or viewing requests yet.</p> : <>
      <div className="view-switch" role="group" aria-label="Workspace">
        <button aria-pressed={!calendar} onClick={()=>setMode("Message")}>Inbox ({homes.length})</button>
        <button aria-pressed={calendar} onClick={()=>setMode("Viewing")}>Calendar ({bookings.length})</button>
      </div>
      <div className="view-columns">
        <div className="view-list">
          {calendar && <>
            <Calendar starts={bookings.map(item=>item.start)} day={day} select={setDay}/>
            <label>Viewings <select value={filter} onChange={e=>setFilter(e.target.value as Filter)}>
              {filters.map(value=><option key={value}>{value}</option>)}
            </select></label>
          </>}
          {!rows.length && <p role="status">{bookings.length ? "No viewings match these filters." : "No viewing requests yet."}</p>}
          {rows.map(home=>{
            const booking = bookings.find(item=>item.home===home);
            return <button key={home.id} className="view-row" aria-pressed={active===home}
              onClick={()=>{setSelected(home.id);document.getElementById("view-detail")?.focus();}}>
              <Image src={listingPhoto(home.image)} width={54} height={54} alt=""/>
              <span><strong>{home.name}</strong>
                <span>{calendar && booking ? booking.status+" · "+new Date(booking.start).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}) : latest(store.threads[home.id])}</span>
                {booking?.changing && <small>New time proposed</small>}
                {booking?.reminder && <small>Within 24 hours</small>}
              </span>
            </button>;
          })}
        </div>
        {active && <div id="view-detail" tabIndex={-1}>
          <PropertyContact key={active.id} home={active} inbox={calendar ? "Viewing" : "Message"}/>
        </div>}
      </div>
    </>}
  </div>;
}
