// @vitest-environment jsdom
import { studioStats } from "@/app/pulse-studio/management";
import { beforeEach, expect, test } from "vitest";
import { pulseCategories, pulseLimits, type PulseCategory, type PulseRequest } from "@evolvaer/contracts";
import { audience, blocked, createDraft, examples, proposal, simulator, validate } from "@/app/pulse-studio/service";
import { mediaKind, photo, reorder } from "@/app/pulse-studio/media";

const day=86400000;
const start=Date.UTC(2027,0,4,12);
const iso=(at:number)=>new Date(at).toISOString();
function setup(){
  let now=start;
  const homes=examples("agent");
  const service=simulator("A","agent",sessionStorage,homes,()=>now);
  const draft=createDraft(homes[0].home.id);
  draft.media=[{...photo("sample"),alt:"Kitchen"}];
  draft.cover="sample";
  draft.caption="Kitchen walkthrough";
  draft.detail="Kitchen";
  const input:PulseRequest={draft,rights:true,reviewed:true,change:{kind:"temporary"}};
  return {service,homes,draft,input,tick:(ms:number)=>{now+=ms;return service.list()[0];}};
}
beforeEach(()=>sessionStorage.clear());

test("authority, claims and availability are independent",()=>{
  const {homes,service,input}=setup();
  expect(homes[0].home.rent).toBe(142);
  expect(blocked(homes[0],"landlord")).toMatch(/Ownership/);
  expect(blocked(homes[0],"agent")).toBe("");
  for(const p of homes.slice(2)){
    expect(blocked(p,"agent")).toBeTruthy();
    expect(()=>service.publish({...input,draft:{...input.draft,listingId:p.home.id}},"success")).toThrow();
  }
});

test("draft recovery, editing, deletion and account isolation",()=>{
  const {service,draft}=setup();
  service.save(draft);
  expect(simulator("B","agent",sessionStorage).list()).toEqual([]);
  expect(simulator("A","landlord",sessionStorage).list()).toEqual([]);
  const restored=simulator("A","agent",sessionStorage);
  expect(restored.list()[0].caption).toBe(draft.caption);
  const edited=restored.save({...draft,caption:"Updated"})[0];
  const copy=createDraft(draft.listingId,edited);
  expect(copy.caption).toBe("Updated");
  expect(copy.id).not.toBe(edited.id);
  restored.save(copy);
  expect(restored.manage(copy.id,"delete")).toHaveLength(1);
});

test.each(Object.keys(pulseCategories) as PulseCategory[])("%s requires structured content",category=>{
  const {draft,input,homes}=setup();
  draft.category=category;draft.detail="";
  expect(()=>validate(input,homes[0],start)).toThrow();
  const type=pulseCategories[category][1];
  draft.detail=type==="number"?"125":type==="date"?"2027-02-01":type==="datetime-local"?iso(start+day):"Lounge";
  input.change=proposal(draft,true);
  expect(validate(input,homes[0],start).expires).toBeGreaterThan(start);
});

test("price proposal must be confirmed and strictly lower, leaving listing intact",()=>{
  const {service,homes,input,draft}=setup();
  draft.category="Price reduction";
  draft.detail="140.99";
  expect(()=>service.publish(input,"success")).toThrow(/Confirm/);
  input.change=proposal(draft,true);
  draft.detail="150";
  expect(()=>service.publish(input,"success")).toThrow(/below/);
  draft.detail="140.99";
  service.publish(input,"success");
  expect(homes[0].home.rent).toBe(142);
});

test("publication advances on read and drops media at exactly seven days",()=>{
  const {service,input,tick}=setup();
  expect(service.publish(input,"success")[0].state).toBe("processing");
  expect(tick(1000).state).toBe("published");
  const expired=tick(day*7-1000);
  expect(expired.state).toBe("expired");
  expect(expired.media).toEqual([]);
  expect(expired.history.map(h=>h.state)).toEqual(["processing","published","expired"]);
});

test("scheduled viewings close at the earliest deadline",()=>{
  const {service,input,draft,tick}=setup();
  draft.schedule=iso(start+day);draft.category="Viewing opportunity";
  draft.detail=draft.schedule;
  expect(()=>service.publish(input,"success")).toThrow(/deadline/);
  draft.detail=iso(start+day*2);
  draft.until=iso(start+day*3);
  service.publish(input,"success");
  expect(tick(1000).state).toBe("scheduled");
  expect(tick(day).state).toBe("published");
  expect(tick(day).state).toBe("expired");
});

test("custom expiry, withdrawal, cooldown and archive",()=>{
  const {service,input,draft}=setup();
  draft.until=iso(start+10000);
  expect(service.publish(input,"success")[0].expires).toBe(start+10000);
  const old=service.manage(draft.id,"withdraw")[0];
  expect(old.state).toBe("withdrawn");
  expect(()=>service.publish({...input,draft:{...draft,id:crypto.randomUUID(),copyOf:old.id}},"success")).toThrow(/cooldown/);
  expect(service.manage(draft.id,"archive")[0].state).toBe("archived");
});

test("processing failure, retry, revocation and appeals",()=>{
  const {service,input,draft,homes,tick}=setup();
  service.publish(input,"failure");
  expect(tick(900).state).toBe("failed");
  service.publish(input,"success");
  homes[0].authority="revoked";
  expect(tick(1000).state).toBe("restricted");
  expect(service.manage(draft.id,"appeal")[0].moderation).toBe("appealed");
});

test("media type, size, order, descriptions, video bounds and audience fixtures",()=>{
  expect(mediaKind({type:"video/mp4",size:10})).toBe("video");
  expect(()=>mediaKind({type:"image/svg+xml",size:10})).toThrow();
  expect(()=>mediaKind({type:"image/png",size:pulseLimits.bytes+1})).toThrow();
  expect(reorder([photo("a"),photo("b")],1,-1)[0].id).toBe("b");
  const {draft,input,service}=setup();
  draft.media[0].alt="";
  expect(()=>service.publish(input,"success")).toThrow(/describe/);
  draft.media=[{kind:"video",duration:61,start:0,end:60,poster:10,id:"sample",overlay:"",alt:"Front",muted:true}];
  expect(()=>service.publish(input,"success")).toThrow(/video/);
  expect(audience.map(a=>a.state)).toEqual(["example","insufficient","none","unavailable"]);
});

test("limits concurrent releases and stops distribution when an example becomes occupied",()=>{
  const {service,homes,input,tick}=setup();
  for (let i=0;i<pulseLimits.active;i++) service.publish({...input,draft:{
    ...input.draft,id:crypto.randomUUID(),caption:"Update "+i,
  }},"success");
  expect(()=>service.publish(input,"success")).toThrow(/limit/);
  homes[0].availability="occupied";
  expect(tick(900).state).toBe("restricted");
  expect(service.list().every(row=>!row.media.length)).toBe(true);
});

test("duplicates on the same listing retain draft edits but require fresh review",()=>{
  const {service,draft,input}=setup();
  const copy=createDraft(draft.listingId,service.save(draft)[0]);
  expect(copy.media[0].alt).toBe("Kitchen");
  expect(copy.schedule).toBe("");
  expect(()=>service.publish({...input,draft:copy,reviewed:false},"success")).toThrow(/Confirm/);
  expect(()=>service.publish({...input,draft:copy,rights:false},"success")).toThrow(/Confirm/);
});

test("moderation holds cannot be published by editing the held record",()=>{
  const {service,draft,input}=setup();
  expect(service.publish(input,"restrict")[0].state).toBe("restricted");
  expect(()=>service.save(draft)).toThrow();
  expect(service.manage(draft.id,"appeal")[0].state).toBe("restricted");
});

test("Studio separates upcoming starts and active expiry from ended or moderated statuses",()=>{
  const {service,input,tick}=setup();
  input.draft.schedule=iso(start+day);
  service.publish(input,"success");
  const scheduled=tick(1000);
  const before=studioStats([scheduled],start+1000,true);
  expect(before.nextStart?.start).toBe(start+day);
  expect(before.engagement).toBeNull();
  const active=tick(day);
  const earlier={...active,id:"earlier",expires:start+2*day};
  const rows=[active,earlier,{...active,moderation:"reported" as const},{...active,state:"withdrawn" as const}];
  expect(studioStats(rows,start+day,true).nextExpiry?.id).toBe("earlier");
  expect(studioStats(rows,start+day,true).engagement).toEqual({views:64,saves:8});
  expect(studioStats(rows,start+day,false).engagement).toBeNull();
  expect(studioStats(rows,start+9*day,true).nextExpiry).toBeUndefined();
});
