import {expect, test} from "vitest";
import {viewingStatus, transition, type Conversation, previewEnabled} from "@/app/viewings/model";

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
