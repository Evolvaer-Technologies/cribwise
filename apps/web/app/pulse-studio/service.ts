import { intentMinor, pulseCategories, pulseDraft, pulseLimits, pulseRecord,
  type PulseAudience, type PulseChange, type PulseDraft, type PulseEligibility,
  type PulseError, type PulseRecord, type PulseRequest, type PulseService, type PulseState } from "@evolvaer/contracts";
import { catalog, type Listing } from "../houses/catalog";

export const studioEnabled = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_PULSE_STUDIO === "fixture";
export type Professional = "landlord" | "agent";
export type Property = PulseEligibility & { home: Listing; bathrooms:number; furnishing:string; type:string };
export function examples(role:Professional): Property[] {
  return catalog.slice(0,9).map((home,i) => ({
    home, bathrooms:i%2+1, furnishing:i%2 ? "Unfurnished":"Furnished", type:i%2 ? "Flat":"House",
    claim: (["verified","verified","pending","rejected","revoked","verified","verified","verified","missing"] as const)[i],
    authority: i===6 ? "revoked" : i===7 ? "unknown" : role==="agent" ? "agent":"owner",
    availability:i===5 ? "occupied": i===8 ? "unknown":"available",
  }));
}
export function blocked(p:PulseEligibility | undefined, role:Professional) {
  if (!p || p.claim==="missing") return "Missing property";
  if (p.claim!=="verified") return "Claim " + p.claim;
  if (p.authority==="revoked") return "Permission revoked";
  if (p.authority!==(role==="agent"?"agent":"owner")) return role==="agent"?"Representation unconfirmed":"Ownership unconfirmed";
  if (p.availability!=="available") return p.availability==="occupied"?"Occupied":"Availability unknown";
  return "";
}
export const audience: PulseAudience[] = [
  {state:"example", goal:"Rent", counts:{strong:24, flexible:16, exploratory:12}},
  {state:"insufficient"}, {state:"none"}, {state:"unavailable"},
];
export function createDraft(listingId:string, original?:PulseRecord):PulseDraft {
  const reuse=original?.listingId===listingId && original.state==="draft";
  return {listingId, id:crypto.randomUUID(), category:original?.category ?? "General update",
    detail:original?.detail ?? "", caption:original?.caption ?? "", tags:original?.tags ?? "",
    schedule:"", until:"", media:reuse?original.media.map(m=>({...m})):[], cover:reuse?original.cover:"", copyOf:original?.id};
}
export function proposal(d:PulseDraft, confirmed:boolean):PulseChange {
  if (d.category==="Price reduction") {
    let weeklyMinor = 0;
    try { weeklyMinor = intentMinor(d.detail) ?? 0; } catch { /* Invalid input stays blocked. */ }
    return {kind:"price",weeklyMinor,confirmed};
  }
  if (pulseCategories[d.category][1]==="date") return {kind:"availability",date:d.detail,confirmed};
  return {kind:"temporary"};
}
export function windowFor(d:PulseDraft, now:number) {
  const start = d.schedule ? Date.parse(d.schedule) : now;
  const expires = Math.min(start + pulseLimits.days*86400000, d.until ? Date.parse(d.until) : Infinity,
    d.category==="Viewing opportunity" ? Date.parse(d.detail) : Infinity);
  return {start,expires};
}
function reject(code:PulseError["code"],message:string):never {
  throw Object.assign(new Error(message),{code});
}
export function validate(input:PulseRequest, p:Property, now:number) {
  const d = pulseDraft.parse(input.draft);
  const {start,expires} = windowFor(d,now);
  if (!Number.isFinite(start) || start<now) reject("invalid","Choose a future schedule or clear it.");
  if (!Number.isFinite(expires) || expires<=start) reject("invalid","Expiry and viewing deadline must follow publication.");
  if (!d.caption.trim() || !d.detail.trim()) reject("invalid","Complete the caption and category details.");
  if (pulseCategories[d.category][1]==="text" && d.detail.trim().length<3)
    reject("invalid","Describe the update in at least three characters.");
  const change = proposal(d,true);
  if (change.kind==="price" && (!change.weeklyMinor || change.weeklyMinor >= p.home.rent*100))
    reject("invalid","Enter a positive weekly rent below the advertised rent.");
  if (change.kind==="availability") {
    const date = new Date(d.detail+"T00:00");
    const day = new Date(start); day.setHours(0,0,0,0);
    if (!Number.isFinite(+date) || +date < +day || (d.category==="Future availability" && +date===+day))
      reject("invalid","Check the availability date against publication.");
  }
  if (JSON.stringify(change)!==JSON.stringify(input.change)) reject("invalid","Confirm the proposed change separately.");
  if (!input.rights || !input.reviewed) reject("invalid","Confirm media rights and the current listing details.");
  if (!d.media.some(m=>m.id===d.cover) || d.media.some(m=>!m.alt.trim()))
    reject("invalid","Choose a cover and describe every item.");
  if (d.media.some(m=>m.kind==="video" && (m.duration>pulseLimits.seconds || m.start>=m.end ||
      m.end>m.duration || m.poster<m.start || m.poster>m.end))) reject("invalid","Check video trims and cover times.");
  return {start,expires};
}
function transition(r:PulseRecord,state:PulseState,at:number,reason=""):PulseRecord {
  const purge = ["expired","withdrawn","restricted","archived"].includes(state);
  return {...r,state,reason,media:purge?[]:r.media,history:[...r.history,{state,at}]};
}
export function advance(row:PulseRecord,now:number,denied:string) {
  if (!["processing","scheduled","published"].includes(row.state)) return row;
  if (denied) return {...transition(row,"restricted",now,denied),moderation:"restricted" as const};
  if (row.expires<=now) return transition(row,"expired",now);
  if (row.state==="processing" && now-row.created<800) return row;
  if (row.state==="processing" && row.reason) return transition(row,"failed",now,row.reason);
  const next = row.start>now ? "scheduled":"published";
  return row.state===next ? row : transition(row,next,now);
}
export function simulator(account:string,role:Professional, storage:Pick<Storage,"getItem"|"setItem">,
  properties=examples(role), clock=Date.now): PulseService {
  const key = ["kw.pulse.v1",process.env.NODE_ENV,account,role].join(".");
  const property = (id:string) => properties.find(p=>p.home.id===id);
  const write = (rows:PulseRecord[]) => {
    try { storage.setItem(key,JSON.stringify(rows)); } catch { reject("storage","Storage full or blocked. Keep this tab open and retry."); }
    return rows;
  };
  function list() {
    const rows = pulseRecord.array().parse(JSON.parse(storage.getItem(key) ?? "[]"));
    const now = clock();
    const next = rows.map(r=>advance(r,now,blocked(property(r.listingId),role)));
    return next.some((r,i)=>r!==rows[i]) ? write(next):rows;
  }
  function put(draft:PulseDraft,input?:PulseRequest,scenario="success") {
    const d = pulseDraft.parse(draft);
    const p = property(d.listingId);
    if (!p || blocked(p,role)) reject("permission","Only eligible example listings can be used.");
    const all = list(), old = all.find(r=>r.id===d.id), now = clock();
    if (old && !["draft","failed"].includes(old.state)) reject("permission","Duplicate this status to make changes.");
    const rest = all.filter(r=>r.id!==d.id);
    const record:PulseRecord = {...d,state:"draft",created:now,start:0,expires:0,moderation:"clear",reason:"",history:old?.history ?? []};
    if (!input) return write([transition(record,"draft",now),...rest]);
    Object.assign(record,validate(input,p,now));
    if (rest.filter(r=>["processing","scheduled","published"].includes(r.state)).length>=pulseLimits.active ||
      rest.filter(r=>r.start && now-r.created<86400000).length>=pulseLimits.daily) reject("limit","Studio limit reached. Try again later.");
    if (rest.some(r=>r.start && now-r.created<pulseLimits.cooldownMinutes*60000 &&
      (r.id===d.copyOf || (r.listingId===d.listingId && r.caption.trim().toLowerCase()===d.caption.trim().toLowerCase()))))
      reject("limit","Republication cooldown applies. Try again later.");
    if (scenario==="restrict") return write([{...transition(record,"restricted",now,"Example moderation hold"),moderation:"restricted"},...rest]);
    if (scenario==="report") record.moderation="reported";
    return write([transition(record,"processing",now,scenario==="failure"?"Example processing failure":""),...rest]);
  }
  return {
    list, save:d=>put(d),publish:(input,scenario)=>put(input.draft,input,scenario),
    manage(id,action) {
      const rows = list(), row = rows.find(r=>r.id===id);
      if (!row) reject("invalid","Status unavailable.");
      if (action==="delete" && row.state==="draft") return write(rows.filter(r=>r!==row));
      let updated:PulseRecord;
      if (action==="withdraw" && ["scheduled","published","processing"].includes(row.state)) updated=transition(row,"withdrawn",clock());
      else if (action==="archive" && ["expired","withdrawn","failed","restricted"].includes(row.state)) updated=transition(row,"archived",clock());
      else if (action==="appeal" && ["reported","restricted"].includes(row.moderation)) updated={...row,moderation:"appealed"};
      else reject("permission","Action unavailable.");
      return write(rows.map(r=>r===row?updated:r));
    },
  };
}
