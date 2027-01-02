import { viewingStatus, type Conversation } from "./model";

export const enquiryFilters = ["All", "Unread", "Needs reply", "Upcoming viewing"] as const;
export type EnquiryFilter = typeof enquiryFilters[number];

export function matchesEnquiry(thread: Conversation, filter: EnquiryFilter, unread: number, now: number) {
  switch (filter) {
    case "All": return true;
    case "Unread": return unread > 0;
    case "Needs reply": return thread.messages.at(-1)?.sender === "renter";
    case "Upcoming viewing": {
      const status = thread.viewing && viewingStatus(thread.viewing, now);
      return status === "Pending" || status === "Confirmed";
    }
  }
}

export const replies = [
  ["Acknowledge", "Thanks for your enquiry. I’ll check the details and get back to you."],
  ["Viewing times", "Which days and times would suit you for a viewing?"],
  ["Move-in date", "When are you hoping to move in?"],
] as const;
