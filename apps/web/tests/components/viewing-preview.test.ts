import {expect, test} from "vitest";
import {reminderDue, viewingStatus, transition, type Conversation, previewEnabled} from "@/app/viewings/model";

const blank: Conversation = {messages:[]};
const request = {type:"request",start:100} as const;
const requested = transition(blank,"renter",request,10);
test("preview defaults off and request rejects invalid times or the wrong side",()=>{
  expect(previewEnabled).toBe(false);
  expect(transition(blank,"professional",request,10)).toBe(blank);
  for(const start of [NaN,Infinity,0,10]) expect(transition(blank,"renter",{...request,start},10)).toBe(blank);
});
test("one pending request, professional decision and no stale confirmation",()=>{
  expect(transition(requested,"renter",{...request,start:200},10)).toBe(requested);
  expect(transition(requested,"renter",{type:"confirm"},10)).toBe(requested);
  expect(transition(requested,"professional",{type:"confirm"},100)).toBe(requested);
  const declined=transition(requested,"professional",{type:"decline"},10);
  expect(declined.viewing?.state).toBe("Declined");
  expect(transition(declined,"professional",{type:"confirm"},10)).toBe(declined);
  expect(transition(declined,"renter",request,20)).toEqual(requested);
});
test("confirmed appointments can be cancelled by either side",()=>{
  const confirmed=transition(requested,"professional",{type:"confirm"},10);
  expect(confirmed.viewing?.state).toBe("Confirmed");
  for(const side of ["professional","renter"] as const) {
    const cancelled=transition(confirmed,side,{type:"cancel"},20);
    expect(cancelled.viewing?.state).toBe("Cancelled");
    expect(transition(cancelled,"professional",{type:"confirm"},30)).toBe(cancelled);
  }
});
test("messages preserve booking state and reject empty and oversized input",()=>{
  for(const body of ["   ","x".repeat(601)]) expect(transition(requested,"renter",{type:"message",body},10)).toBe(requested);
  expect(transition(requested,"professional",{type:"message",body:" Hi "},10)).toEqual({
    ...requested,messages:[{sender:"professional",body:"Hi"}]
  });
});

test("calendar separates pending and past appointments without relabelling cancellations",()=>{
  expect(viewingStatus({state:"Requested",start:100},99)).toBe("Pending");
  expect(viewingStatus({state:"Confirmed",start:100},99)).toBe("Confirmed");
  for (const state of ["Requested","Confirmed"] as const) {
    expect(viewingStatus({state,start:100},100)).toBe("Past");
  }
  for (const state of ["Cancelled","Declined"] as const) {
    expect(viewingStatus({state,start:100},101)).toBe(state);
  }
});

test("only professionals can offer and remove future times",()=>{
  const offer={type:"offer",start:50} as const;
  expect(transition(blank,"renter",offer,10)).toBe(blank);
  const offered=transition(blank,"professional",offer,10);
  expect(transition(offered,"professional",offer,10)).toBe(offered);
  expect(transition(offered,"renter",{type:"remove",start:50},10)).toBe(offered);
  const pending=transition(offered,"renter",{type:"request",start:50},10);
  expect(transition(pending,"professional",{type:"remove",start:50},10)).toEqual({
    messages:[], slots:[], viewing:{start:50,state:"Requested"}
  });
});

test.each(["renter","professional"] as const)("a %s proposal requires the other side's acceptance",side=>{
  const other=side==="renter"?"professional":"renter";
  const confirmed=transition(requested,"professional",{type:"confirm"},10);
  const change=transition(confirmed,side,{type:"propose",start:80},20);
  expect(change.viewing?.start).toBe(100);
  expect(transition(change,side,{type:"acceptChange"},30)).toBe(change);
  expect(transition(change,other,{type:"acceptChange"},80)).toBe(change);
  expect(transition(change,other,{type:"rejectChange"},30)).toEqual(confirmed);
  expect(transition(change,side,{type:"withdrawChange"},30)).toEqual(confirmed);
  const cancelled=transition(change,other,{type:"cancel"},30);
  expect(transition(cancelled,other,{type:"acceptChange"},31)).toBe(cancelled);
  expect(transition(change,other,{type:"acceptChange"},30).viewing).toEqual({start:80,state:"Confirmed"});
});

test("reminders only cover confirmed visits in the next 24 hours",()=>{
  const start=86400001;
  expect(reminderDue({start,state:"Confirmed"},0)).toBe(false);
  expect(reminderDue({start,state:"Confirmed"},1)).toBe(true);
  expect(reminderDue({start,state:"Confirmed"},start)).toBe(false);
  for(const state of ["Cancelled","Declined","Requested"] as const) expect(reminderDue({start,state},1)).toBe(false);
});
