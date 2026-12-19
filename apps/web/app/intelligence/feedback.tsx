"use client";

import { useState, type FormEvent } from "react";
import { z } from "zod";
import { supabase } from "../../lib/supabase-browser";
import type { Answer } from "../../lib/explanation-response";

const labels = {
  incorrect: "Incorrect",
  unclear: "Unclear",
  outdated: "Outdated",
  useful: "Useful",
  not_useful: "Not useful",
};
const review = z.object({
  id: z.string(),
  reason: z.enum(Object.keys(labels) as (keyof typeof labels)[]),
  status: z.enum(["pending", "reviewed", "corrected", "dismissed"]),
  correction: z.string().nullable(),
  note: z.string().nullable(),
});
type Review = z.infer<typeof review>;
type Props = {
  area: string;
  topic: string;
  targetId?: string;
  mode: Answer["mode"] | "guide";
  regenerate: () => void;
};
const columns = "id,reason,status,correction,note";
export function ExplanationFeedback({ area, topic, targetId, mode, regenerate }: Props) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);

  async function sync(submit: boolean) {
    if (pending || (submit && !reason)) return;
    setPending(true);
    setStatus("");
    const row = {
      area,
      topic,
      target_id: targetId ?? null,
      mode,
      version: 1,
      reason,
      note: note.trim() || null,
    };
    try {
      const auth = await supabase?.auth.getSession();
      if (auth?.error) throw auth.error;
      if (!supabase || !auth?.data.session) {
        if (submit)
          setReviews((previous) => [
            review.parse({ ...row, id: crypto.randomUUID(), status: "pending", correction: null }),
            ...previous,
          ]);
        setStatus("Guest feedback stays on this page only. Sign in and submit again for staff review.");
      } else {
        const table = supabase.from("cribwise_explanation_feedback");
        if (submit) {
          const { data, error } = await table.insert(row).select(columns).single();
          if (error) throw error;
          const saved = review.parse(data);
          setReviews((previous) => [saved, ...previous]);
          setStatus("Feedback sent for review. Property records have not changed.");
        } else {
          const query = table
            .select(columns)
            .eq("area", area)
            .eq("topic", topic)
            .eq("mode", mode)
            .eq("version", 1);
          const result = await (targetId ? query.eq("target_id", targetId) : query.is("target_id", null))
            .order("created_at", { ascending: false })
            .limit(10);
          if (result.error) throw result.error;
          const history = review.array().parse(result.data);
          setReviews(history);
          setStatus(
            history.length ? "Showing your latest reports." : "No feedback for this explanation yet.",
          );
        }
      }
      if (submit) {
        setNote("");
        setReason("");
      }
    } catch {
      setStatus("Could not confirm feedback. Check your reports before retrying.");
    } finally {
      setPending(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void sync(true);
  }
  return (
    <details className="kw-help">
      <summary>Rate or report this explanation</summary>
      <form className="kw-stack" onSubmit={submit}>
        <p>Signed-in feedback goes to reviewers. A report does not verify or change any fact.</p>
        <label>
          Feedback{" "}
          <select required value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason</option>
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Comment (optional, no personal details)
          <textarea maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="kw-action" disabled={pending || !reason}>
          Submit feedback
        </button>
        <button className="kw-action" type="button" disabled={pending} onClick={() => sync(false)}>
          Check my reports
        </button>
        <p role="status">{status}</p>
      </form>
      {reviews.map((item) => (
        <div key={item.id}>
          <strong>
            {labels[item.reason]} · {item.status}
          </strong>
          {item.note && <p>Your comment · {item.note}</p>}
          {item.status === "corrected" && item.correction && (
            <p>Reviewer correction · {item.correction}</p>
          )}
        </div>
      ))}
      {reviews.length > 0 && (
        <button type="button" className="kw-action" disabled={pending} onClick={regenerate}>
          Regenerate from current details
        </button>
      )}
    </details>
  );
}
