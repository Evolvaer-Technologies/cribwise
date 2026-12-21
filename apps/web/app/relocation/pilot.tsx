import { useState } from "react";
import { supabase } from "@/lib/supabase-browser";

export function PilotFeedback({ programme }: { programme: string }) {
  const [notice, setNotice] = useState("");
  async function send(data?: FormData) {
    const result = await supabase?.rpc("cribwise_pilot_feedback", {
      p_programme: programme, p_moved: data?.get("moved") === "yes",
      p_rating: data ? Number(data.get("rating")) : null, p_hours: Number(data?.get("hours")),
      p_feasible: !data?.get("journey") ? null : data.get("journey") === "yes",
    });
    setNotice(!result || result.error ? "Feedback unavailable." : data ? "Response saved." : "Response removed.");
  }
  return <details>
    <summary>Optional pilot feedback</summary>
    <p>One programme per person. Your response is linked to your account. Employers see only grouped results.
      Update or remove your response before the programme closes.</p>
    <form onSubmit={e => { e.preventDefault(); void send(new FormData(e.currentTarget)); }}>
      <label>Have you moved? <select required name="moved" defaultValue="">
        <option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option>
      </select></label>
      <label>Satisfaction (1 low to 5 high) <input name="rating" type="number" min="1" max="5" required /></label>
      <label>Hours spent searching <input name="hours" type="number" min="0" max="1000" required /></label>
      <label>Can you get to and from work? <select name="journey">
        <option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option>
      </select></label>
      <button>Submit feedback</button>
      <button type="button" onClick={() => send()}>Remove response</button>
    </form>
    <p role="status">{notice}</p>
  </details>;
}
