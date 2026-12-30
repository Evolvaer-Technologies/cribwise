import { useId, useRef, useState } from "react";
import { reportCategories } from "@/lib/report-categories";
import type { Controls } from "./persistent-feed";

type Category = typeof reportCategories[number];
const labels: Record<Category, string> = {
  harassment: "Harassment or threats",
  personal_information: "Someone’s private information",
  discrimination: "Discrimination",
  fabricated_observation: "Made-up housing experience",
  spam: "Spam or unwanted promotion",
  defamatory_allegation: "Potentially defamatory claim",
  other: "Another concern",
};

export function ReportDialog({ id, reply, save, busy }: Pick<Controls, "save" | "busy"> & {
  id: string; reply: boolean;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState<"ready" | "sending" | "failed" | "sent">("ready");
  const label = reply ? "Report reply" : "Report post";
  return <>
    <button className="report-open" type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8">
        <path d="M5 22V4c5-5 9 4 15 0v10c-6 4-10-5-15 0"/>
      </svg>
      {label}
    </button>
    <dialog ref={dialog} className="report-sheet" aria-labelledby={title}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      onClose={() => { setCategory(""); setReason(""); }}>
      <div>
        <h2 id={title}>{label}</h2>
        {state === "sent" ? <p role="status">Report submitted for review.</p> :
          <form onSubmit={async event => {
            event.preventDefault();
            const selected = reportCategories.find(value => value === category);
            if (!selected || !reason.trim() || pending.current || busy) return;
            pending.current = true;
            setState("sending");
            try {
              const ok = await save({ op: "report", id, category: selected, reason: reason.trim() });
              setState(ok ? "sent" : "failed");
              if (ok) setReason("");
            } finally {
              pending.current = false;
            }
          }}>
            <label>Report category
              <select required value={category} disabled={busy || state !== "ready"} onChange={event => setCategory(event.target.value)}>
                <option value="">Choose a concern</option>
                {reportCategories.map(value => <option key={value} value={value}>{labels[value]}</option>)}
              </select>
            </label>
            <label>Reason for review
              <textarea required maxLength={600} rows={3} value={reason} disabled={busy || state !== "ready"}
                placeholder="What should the reviewer check?" onChange={event => setReason(event.target.value)} />
            </label>
            <small>Leave out private contact details · {reason.length}/600</small>
            {state === "failed" && <p role="alert">Report unconfirmed. Refresh before retrying.</p>}
            <button className="cw-pill blue" disabled={busy || !category || !reason.trim() || state !== "ready"}>
              {state === "sending" ? "Submitting…" : "Submit report"}
            </button>
          </form>}
        <button type="button" onClick={() => dialog.current?.close()}>{state === "ready" ? "Cancel" : "Close"}</button>
      </div>
    </dialog>
  </>;
}
