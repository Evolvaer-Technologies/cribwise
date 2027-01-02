import type { PulseRecord } from "@evolvaer/contracts";

export function studioStats(rows:PulseRecord[], now:number, simulation:boolean) {
  const published = rows.filter(row=>row.state==="published" && row.moderation==="clear"
    && row.start>0 && row.start<=now && row.expires>now);
  const scheduled = rows.filter(row=>row.state==="scheduled" && row.moderation==="clear"
    && row.start>now && row.expires>row.start);
  return {
    published, scheduled,
    nextExpiry:published.sort((a,b)=>a.expires-b.expires)[0],
    nextStart:scheduled.sort((a,b)=>a.start-b.start)[0],
    // The local walkthrough has fixed example counts per eligible status.
    engagement:simulation && published.length ? {views:32*published.length,saves:4*published.length} : null,
  };
}

export function LocalTime({at}:{at:number}) {
  if (!Number.isFinite(at) || at<=0 || !Number.isFinite(new Date(at).getTime())) return <>Unavailable</>;
  const date=new Date(at);
  return <time dateTime={date.toISOString()}>{date.toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"})}</time>;
}

export function StudioOverview({rows,now,simulation,filter,choose,name}:{
  rows:PulseRecord[]; now:number; simulation:boolean; filter:string;
  choose:(value:string)=>void; name:(id:string)=>string;
}) {
  const {nextExpiry,nextStart,engagement}=studioStats(rows,now,simulation);
  return <div className="studio-overview">
    <div className="studio-queues" role="group" aria-label="Filter statuses">
      {["","published","scheduled","draft","expired"].map(state=>
        <button key={state} aria-pressed={filter===state} onClick={()=>choose(state)}>
          <b>{state ? rows.filter(row=>row.state===state).length : rows.length}</b>
          <span>{state ? state[0].toUpperCase()+state.slice(1) : "All"}</span>
        </button>)}
    </div>
    <div className="studio-timing">
      <div><strong>Next expiry</strong>
        {nextExpiry ? <><b>{name(nextExpiry.listingId)}</b><LocalTime at={nextExpiry.expires}/></> : "No active expiry"}
      </div>
      <div><strong>Next scheduled start</strong>
        {nextStart ? <><b>{name(nextStart.listingId)}</b><LocalTime at={nextStart.start}/></> : "Nothing scheduled"}
      </div>
      <div><strong>{simulation ? "Example engagement" : "Engagement"}</strong>
        {engagement ? <><b>{engagement.views} views · {engagement.saves} saves</b>Active statuses</> :
          simulation ? "No active examples" : "Unavailable"}
      </div>
    </div>
  </div>;
}
