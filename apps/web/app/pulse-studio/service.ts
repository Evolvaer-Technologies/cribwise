import { intentMinor, pulseCategories, pulseDraft, pulseLimits, pulseRecord,
  type PulseAudience, type PulseChange, type PulseDraft, type PulseEligibility,
  type PulseError, type PulseRecord, type PulseRequest, type PulseService, type PulseState,
  type PulseMedia, type PulseCategory, type PulseAction,
  pulseStates, pulseMediaUploadResponse } from "@evolvaer/contracts";
import { z } from "zod";
import { catalog, type Listing } from "../houses/catalog";
import { supabase } from "../../lib/supabase-browser";
import type { Files } from "./media";

export const studioEnabled = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_PULSE_STUDIO === "fixture";
export const realPublishingEnabled =
  process.env.NEXT_PUBLIC_PULSE_REAL_PUBLISH === "fixture";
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

export type RealPulseService = {
  list():PulseRecord[];
  save(draft:PulseDraft):Promise<PulseRecord[]>;
  publish(input:PulseRequest,scenario:"success"|"failure"|"report"|"restrict"):Promise<PulseRecord[]>;
  manage(id:string,action:PulseAction):Promise<PulseRecord[]>;
  refresh(): Promise<PulseRecord[]>;
};

export function realPulseService(
  account: string,
  role: Professional,
  storage: Pick<Storage, "getItem" | "setItem">,
  files: Files,
): RealPulseService {
  const key = ["kw.pulse.real.v1", process.env.NODE_ENV, account, role].join(".");
  const read = () => {
    try {
      return pulseRecord.array().parse(JSON.parse(storage.getItem(key) ?? "[]"));
    } catch {
      return [];
    }
  };
  const write = (rows: PulseRecord[]) => {
    storage.setItem(key, JSON.stringify(rows));
    return rows;
  };
  async function authorizedClient() {
    if (!supabase) throw Error("Publishing unavailable");
    const session = await supabase.auth.getSession();
    const token = session.data.session?.access_token;
    if (!token || session.data.session?.user.id !== account) throw Error("Sign in again");
    return { supabase, token };
  }
  async function refresh() {
    const { supabase: client } = await authorizedClient();
    const response = await client.rpc("list_cribwise_property_statuses", { p_filter: null });
    if (response.error) throw Error("Status list unavailable");
    const raw = z.array(z.unknown()).safeParse(response.data);
    if (!raw.success) throw Error("Status list unavailable");
    const rows: PulseRecord[] = raw.data.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      const media: PulseMedia[] = Array.isArray(row.media) ? row.media.flatMap((value): PulseMedia[] => {
        if (!value || typeof value !== "object") return [];
        const m = value as Record<string, unknown>;
        if (typeof m.id !== "string" || (m.kind !== "photo" && m.kind !== "video")) return [];
        if (m.kind === "photo") return [{ id: m.id, kind: "photo" as const, alt: String(m.alt ?? ""),
          overlay: String(m.overlay ?? ""), zoom: Number(m.zoom ?? 1), x: Number(m.x ?? 50), y: Number(m.y ?? 50) }];
        return [{ id: m.id, kind: "video" as const, alt: String(m.alt ?? ""), overlay: String(m.overlay ?? ""),
          duration: Number(m.duration ?? 1), start: Number(m.start ?? 0), end: Number(m.end ?? 1),
          poster: Number(m.poster ?? 0), muted: m.muted !== false }];
      }) : [];
      if (typeof row.id !== "string" || typeof row.listingId !== "string") return [];
      const state = pulseStates.includes(row.state as PulseState) ? row.state as PulseState : "draft";
      const now = Date.parse(typeof row.createdAt === "string" ? row.createdAt : String(Date.now()));
      const start = Date.parse(typeof row.scheduled === "string" ? row.scheduled : "");
      const expires = Date.parse(typeof row.expires === "string" ? row.expires : "");
      return [{
        id: row.id,
        listingId: row.listingId,
        category: typeof row.category === "string" && row.category in pulseCategories
          ? row.category as PulseCategory : "General update",
        detail: typeof row.detail === "string" ? row.detail : "",
        caption: typeof row.caption === "string" ? row.caption : "",
        tags: typeof row.tags === "string" ? row.tags : "",
        media,
        cover: typeof row.cover === "string" ? row.cover : "",
        schedule: typeof row.scheduled === "string" ? row.scheduled : "",
        until: typeof row.expires === "string" ? row.expires : "",
        copyOf: typeof row.copyOf === "string" ? row.copyOf : undefined,
        state,
        created: Number.isFinite(now) ? now : Date.now(),
        start: Number.isFinite(start) ? start : 0,
        expires: Number.isFinite(expires) ? expires : 0,
        moderation: row.moderation === "reported" || row.moderation === "restricted" || row.moderation === "appealed"
          ? row.moderation : "clear",
        reason: typeof row.reason === "string" ? row.reason : "",
        history: [],
      }];
    });
    return write(rows);
  }
  async function save(draft: PulseDraft) {
    const { supabase: client } = await authorizedClient();
    const response = await client.rpc("save_cribwise_property_status_draft", {
      p_status: {
        id: draft.id,
        listingId: draft.listingId,
        category: draft.category,
        detail: draft.detail,
        caption: draft.caption,
        tags: draft.tags,
        schedule: draft.schedule,
        until: draft.until,
        changeKind: "temporary",
      },
      p_idempotency_key: crypto.randomUUID(),
    });
    if (response.error) throw Error("Could not save the Pulse draft");
    const record: PulseRecord = {
      ...draft,
      state: "draft",
      created: Date.now(),
      start: 0,
      expires: 0,
      moderation: "clear",
      reason: "",
      history: [{ state: "draft", at: Date.now() }],
    };
    return write([record, ...read().filter(row => row.id !== record.id)]);
  }
  async function publish(input: PulseRequest, _scenario: "success"|"failure"|"report"|"restrict") {
    const { supabase: client, token } = await authorizedClient();
    const draft = await save(input.draft).then(() => input.draft);
    for (const media of draft.media) {
      if (media.id === "sample") throw Error("Upload a real media file before publishing");
      const file = files.get(media.id);
      if (!file) throw Error("Reselect missing local media");
      const kind = media.kind;
      const uploadRequest = await fetch("/api/pulse-media/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({
          statusId: draft.id,
          mediaId: media.id,
          kind,
          mime: file.type,
          size: file.size,
          alt: media.alt,
          overlay: media.overlay,
          zoom: media.kind === "photo" ? media.zoom : undefined,
          x: media.kind === "photo" ? media.x : undefined,
          y: media.kind === "photo" ? media.y : undefined,
          duration: media.kind === "video" ? media.duration : undefined,
          start: media.kind === "video" ? media.start : undefined,
          end: media.kind === "video" ? media.end : undefined,
          poster: media.kind === "video" ? media.poster : undefined,
          muted: media.kind === "video" ? media.muted : undefined,
          isCover: draft.cover === media.id,
        }),
      });
      if (!uploadRequest.ok) throw Error("Could not initiate media upload");
      const upload = pulseMediaUploadResponse.parse(await uploadRequest.json());
      const uploaded = await client.storage.from(upload.bucket).uploadToSignedUrl(upload.path, upload.token, file, {
        contentType: file.type,
        upsert: false,
      });
      if (uploaded.error) throw Error("Could not upload media");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
      const sha256 = Array.from(new Uint8Array(hashBuffer)).map(value => value.toString(16).padStart(2, "0")).join("");
      const confirmed = await fetch("/api/pulse-media/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({
          statusId: draft.id,
          mediaId: media.id,
          objectKey: upload.objectKey,
          sha256,
          mime: file.type,
          size: file.size,
          duration: media.kind === "video" ? media.duration : undefined,
        }),
      });
      if (!confirmed.ok) throw Error("Could not verify uploaded media");
    }
    const response = await client.rpc("cribwise_publish_property_status", {
      p_status: {
        id: draft.id,
        listingId: draft.listingId,
        category: draft.category,
        detail: draft.detail,
        caption: draft.caption,
        tags: draft.tags,
        schedule: draft.schedule,
        until: draft.until,
        changeKind: input.change.kind,
        changeConfirmed: input.change.kind !== "temporary" && "confirmed" in input.change
          ? input.change.confirmed : false,
        proposedPriceMinor: input.change.kind === "price" ? input.change.weeklyMinor : null,
        proposedAvailabilityDate: input.change.kind === "availability" ? input.change.date : null,
      },
      p_idempotency_key: crypto.randomUUID(),
    });
    if (response.error) throw Error(response.error.message || "Could not publish Pulse");
    const published = read().map(row => row.id === draft.id
      ? { ...row, state: "processing" as PulseState,
          start: draft.schedule ? Date.parse(draft.schedule) : Date.now() }
      : row);
    const next = published.some(row => row.id === draft.id)
      ? published
      : [{ ...draft, state: "processing" as PulseState, created: Date.now(), start: draft.schedule ? Date.parse(draft.schedule) : Date.now(),
          expires: 0, moderation: "clear" as const, reason: "", history: [{ state: "processing" as PulseState, at: Date.now() }] }, ...published];
    return write(next);
  }
  async function manage(id: string, action: PulseAction) {
    const { supabase: client } = await authorizedClient();
    const row = read().find(item => item.id === id);
    if (!row) throw Error("Status unavailable");
    const response = await client.rpc("manage_cribwise_property_status", {
      p_status_id: id,
      p_action: action,
      p_expected_version: 1,
    });
    if (response.error) throw Error(response.error.message || "Action unavailable");
    const next = action === "delete"
      ? read().filter(item => item.id !== id)
      : read().map(item => item.id === id
        ? { ...item, state: action === "withdraw" ? "withdrawn" as PulseState
          : action === "archive" ? "archived" as PulseState
          : item.state }
        : item);
    return write(next);
  }
  return { list: read, refresh, save, publish, manage };
}
