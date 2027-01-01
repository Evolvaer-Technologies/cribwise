"use client";

import { useState } from "react";
import { reminderDue, viewingStatus, type Action, type Conversation, type Side } from "./model";

const format = (start: number) => new Date(start).toLocaleString("en-GB", {dateStyle:"medium",timeStyle:"short"});

function PickTime({type, send, current, slots}: {
  type: "offer" | "request" | "propose"; send: (action: Action) => void;
  current?: number; slots: number[];
}) {
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const label = type === "offer" ? "Offer time" : type === "request" ? "Request viewing" : "Suggest new time";
  return <form onSubmit={event=>{
    event.preventDefault();
    const start = new Date(date).getTime();
    if (!Number.isFinite(start) || start <= Date.now()) return setError("Choose a future date and time.");
    if (start === current) return setError("Choose a different time.");
    if (type === "offer" && slots.includes(start)) return setError("This time is already listed.");
    send({type,start});
    setDate(""); setError("");
  }}>
    <label>{type === "offer" ? "Available time" : "Preferred date and time"} (local)
      <input type="datetime-local" required value={date} onChange={e=>{setDate(e.target.value);setError("");}}/>
    </label>
    {error && <p role="alert">{error}</p>}
    <button>{label}</button>
  </form>;
}

export function Schedule({thread, side, now, send}: {
  thread?: Conversation; side: Side; now: number; send: (action: Action) => void;
}) {
  const viewing = thread?.viewing;
  const status = viewing && viewingStatus(viewing, now);
  const current = status === "Confirmed" || status === "Pending" ? viewing?.start : undefined;
  const proposal = status === "Confirmed" && viewing?.proposal && viewing.proposal.start > now ? viewing.proposal : null;
  const slots = (thread?.slots ?? []).filter(start=>start>now && start!==current);
  const professional = side === "professional";
  const type = current ? "propose" : "request";
  return <>
    {viewing && reminderDue(viewing, now) && <p className="view-reminder">Reminder · Your viewing starts within 24 hours.</p>}
    {status === "Pending" && professional && <div className="view-actions">
      <button onClick={()=>send({type:"confirm"})}>Confirm</button>
      <button onClick={()=>send({type:"decline"})}>Decline</button>
    </div>}
    {proposal && <div className="view-change">
      <strong>Proposed · {format(proposal.start)}</strong>
      <p>Your original time stays confirmed until both sides agree.</p>
      <div className="view-actions">
        {proposal.by === side ? <button onClick={()=>send({type:"withdrawChange"})}>Withdraw suggestion</button> : <>
          <button onClick={()=>send({type:"acceptChange"})}>Accept new time</button>
          <button onClick={()=>send({type:"rejectChange"})}>Keep original</button>
        </>}
      </div>
    </div>}
    {current && (!professional || status==="Confirmed") &&
      <button onClick={()=>send({type:"cancel"})}>Cancel viewing</button>}
    {!professional && !proposal && status!=="Pending" && slots.length>0 &&
      <div className="view-change"><strong>Suggested times · local</strong>
        {slots.map(start=><button key={start} onClick={()=>send({type,start})}>
          {current ? "Propose" : "Request"} {format(start)}
        </button>)}
      </div>}
    {!current && !professional && <PickTime type="request" slots={slots} send={send}/>}
    {status==="Confirmed" && !proposal && <details className="view-change">
      <summary>Reschedule</summary>
      <PickTime type="propose" current={current} slots={slots} send={send}/>
    </details>}
    {professional && <details className="view-change">
      <summary>Manage availability ({slots.length})</summary>
      <p>Suggest times for this example home. Removing a suggestion keeps existing requests.</p>
      {slots.map(start=><button key={start} onClick={()=>send({type:"remove",start})}>Remove {format(start)}</button>)}
      <PickTime type="offer" current={current} slots={slots} send={send}/>
    </details>}
  </>;
}
