export const previewEnabled = process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_VIEWINGS_PREVIEW === "fixture";

export type Side = "renter" | "professional";
export type Viewing = { start: number; state: "Requested" | "Confirmed" | "Declined" | "Cancelled" };
export type Conversation = {
  messages: { sender: Side; body: string }[];
  viewing?: Viewing;
};
export type Action =
  | { type: "message"; body: string }
  | { type: "request"; start: number }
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
  if (action.type === "request") {
    if (side !== "renter" || active || !Number.isFinite(new Date(action.start).getTime()) || action.start <= now) return thread;
    return { ...thread, viewing: { start: action.start, state: "Requested" } };
  }
  if (!active) return thread;
  if (action.type === "cancel") return { ...thread, viewing: { ...current, state: "Cancelled" } };
  if (side !== "professional" || current.state !== "Requested") return thread;
  return { ...thread, viewing: { ...current, state: action.type === "confirm" ? "Confirmed" : "Declined" } };
}

export function viewingStatus(viewing: Viewing, now: number) {
  if (viewing.state === "Cancelled" || viewing.state === "Declined") return viewing.state;
  if (viewing.start <= now) return "Past";
  return viewing.state === "Requested" ? "Pending" : "Confirmed";
}
