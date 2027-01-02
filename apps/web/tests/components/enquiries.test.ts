import { expect, test } from "vitest";
import { matchesEnquiry } from "@/app/viewings/enquiries";
import type { Conversation } from "@/app/viewings/model";

test("reading a property enquiry does not count as replying",()=>{
  const thread:Conversation = {messages:[{sender:"renter",body:"When can I visit?"}]};
  expect(matchesEnquiry(thread,"Unread",1,10)).toBe(true);
  expect(matchesEnquiry(thread,"Unread",0,10)).toBe(false);
  expect(matchesEnquiry(thread,"Needs reply",0,10)).toBe(true);
  thread.messages.push({sender:"professional",body:"Which day?"});
  expect(matchesEnquiry(thread,"Needs reply",0,10)).toBe(false);
  expect(matchesEnquiry({messages:[]},"Needs reply",0,10)).toBe(false);
});

test("only active future requests and confirmations appear under upcoming viewings",()=>{
  for (const state of ["Requested","Confirmed","Cancelled","Declined"] as const) {
    const thread = {messages:[],viewing:{state,start:20}};
    expect(matchesEnquiry(thread,"Upcoming viewing",0,10)).toBe(state==="Requested" || state==="Confirmed");
    expect(matchesEnquiry(thread,"Upcoming viewing",0,20)).toBe(false);
  }
});
