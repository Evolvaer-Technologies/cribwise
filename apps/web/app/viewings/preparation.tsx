import { ViewingChecklist } from "../groups/viewing-checklist";
import type { Listing } from "../houses/catalog";

function utc(time: number) {
  return new Date(time).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
}

function downloadExample(home: Listing, start: number) {
  const now = Date.now();
  if (start <= now) return;
  const text = [
    "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Kribwise//Viewing preview//EN",
    "BEGIN:VEVENT",`UID:preview-${home.id}-${start}@kribwise.invalid`,
    "DTSTAMP:"+utc(now),"DTSTART:"+utc(start),
    "SUMMARY:Kribwise example viewing",
    "DESCRIPTION:Preview only. No appointment has been booked.",
    "CLASS:PRIVATE","TRANSP:TRANSPARENT","END:VEVENT","END:VCALENDAR","",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([text], {type:"text/calendar;charset=utf-8"}));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "kribwise-example.ics";
  anchor.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function ViewingPreparation({home,start,done,onChange}: {
  home: Listing; start: number; done: string[]; onChange: (checks: string[])=>void;
}) {
  if (home.origin!=="demo") return null;
  return <section className="view-prep" aria-label="Prepare for your viewing">
    <strong>Plan your visit</strong>
    <div>
      <button type="button" onClick={()=>downloadExample(home,start)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>
        </svg>
        Example calendar (.ics)
      </button>
      {home.area?.trim() && <a href={"https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(home.area)}
        target="_blank" rel="noopener noreferrer">Directions to area ↗</a>}
    </div>
    <small>Calendar copies won’t update automatically. {home.area?.trim() && "Google Maps opens "+home.area+" only."}</small>
    <ViewingChecklist progress={{done,onChange}}/>
  </section>;
}
