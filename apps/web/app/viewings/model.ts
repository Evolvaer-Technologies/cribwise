export const previewEnabled = process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_VIEWINGS_PREVIEW === "fixture";

export type Side = "renter" | "professional";
export type Viewing = { proposal?: {start: number; by: Side}; start: number; state: "Requested" | "Confirmed" | "Declined" | "Cancelled" };
export type Conversation = {
  messages: { sender: Side; body: string }[];
  viewing?: Viewing;
  slots?: number[];
};
export type Action =
  | { type: "message"; body: string }
  | { type: "request" | "offer" | "remove" | "propose"; start: number }
  | { type: "acceptChange" | "rejectChange" | "withdrawChange" }
  | { type: "confirm" | "decline" | "cancel" };

// Only used for the in-memory walkthrough. Real permissions must come from the server.
export function transition(thread: Conversation, side: Side, action: Action, now: number): Conversation {
  const current = thread.viewing;
  if (action.type === "message") {
    const body = action.body.trim();
    if (!body || body.length > 600) return thread;
    return { ...thread, messages: [...thread.messages, { sender: side, body }] };
  }
  const active = current && current.start > now &&
    (current.state === "Requested" || current.state === "Confirmed");
  if ("start" in action && (!Number.isFinite(new Date(action.start).getTime()) || action.start <= now)) return thread;
  if (action.type === "offer" || action.type === "remove") {
    if (side !== "professional") return thread;
    const slots = (thread.slots ?? []).filter(time => time > now);
    if (action.type === "remove") return { ...thread, slots: slots.filter(time => time !== action.start) };
    if (slots.includes(action.start) || (active && action.start === current.start)) return thread;
    return { ...thread, slots: [...slots, action.start].sort((a,b)=>a-b) };
  }
  if (action.type === "request") {
    if (side !== "renter" || active) return thread;
    return { ...thread, viewing: { start: action.start, state: "Requested" } };
  }
  if (!active) return thread;
  if (action.type === "cancel") return { ...thread, viewing: { start: current.start, state: "Cancelled" } };
  if (current.state === "Confirmed") {
    const pending = current.proposal;
    if (action.type === "propose") {
      if (action.start === current.start || (pending && pending.start > now)) return thread;
      return { ...thread, viewing: { ...current, proposal: { by: side, start: action.start } } };
    }
    if (!pending || pending.start <= now) return thread;
    if (action.type === "acceptChange" && pending.by !== side)
      return { ...thread, viewing: { start: pending.start, state: "Confirmed" } };
    if ((action.type === "rejectChange" && pending.by !== side) ||
        (action.type === "withdrawChange" && pending.by === side))
      return { ...thread, viewing: { start: current.start, state: "Confirmed" } };
    return thread;
  }
  if (action.type !== "confirm" && action.type !== "decline") return thread;
  if (side !== "professional" || current.state !== "Requested") return thread;
  return { ...thread, viewing: { ...current, state: action.type === "confirm" ? "Confirmed" : "Declined" } };
}

export function viewingStatus(viewing: Viewing, now: number) {
  if (viewing.state === "Cancelled" || viewing.state === "Declined") return viewing.state;
  if (viewing.start <= now) return "Past";
  return viewing.state === "Requested" ? "Pending" : "Confirmed";
}

export function reminderDue(viewing: Viewing, now: number) {
  return viewing.state === "Confirmed" && viewing.start > now && viewing.start - now <= 24 * 60 * 60 * 1000;
}
