import { useState } from "react";
import { supabase } from "@/lib/supabase-browser";
import type { matchShift } from "@/lib/server/relocation";

type Shift = { id: string; name: string; site: string; days: number[]; start: string; end: string; zone: string };
export type Plan = { id: string; organizationId: string; name: string; status: string; shifts: Shift[] };
type Match = Awaited<ReturnType<typeof matchShift>>;
const weekdays = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ShiftPlanner({ plan }: { plan: Plan }) {
  const [results, setResults] = useState<Match[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [patterns, setPatterns] = useState([{ shift: plan.shifts[0]?.id, day: "" }]);
  if (!plan.shifts.length) return <p>No active shifts available.</p>;
  function change(index: number, patch: Partial<typeof patterns[number]>) {
    setPatterns(patterns.map((p, i) => i === index ? { ...p, ...patch } : p));
    setResults([]);
  }
  async function check(home: string) {
    setResults([]);
    setBusy(true);
    setNotice("Checking journeys…");
    try {
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      if (!token) throw Error();
      const response = await fetch("/api/relocation", {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ home, programme: plan.id, patterns }),
      });
      if (!response.ok) throw Error();
      setResults(await response.json());
      setNotice("");
    } catch { setNotice("Journey checks unavailable. Please try again later."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={e => {
    e.preventDefault();
    void check(String(new FormData(e.currentTarget).get("home")));
  }}>
    <h3>Can you get there and back?</h3>
    <p>Checking sends this location and your selected workplaces to the configured journey provider. Use dates within 90 days.</p>
    <fieldset disabled={busy}>
      <label>Home address or postcode <input required minLength={3} maxLength={200} name="home"
        autoComplete="off" onChange={() => setResults([])} /></label>
      {patterns.map((p, i) => {
        const s = plan.shifts.find(x => x.id === p.shift)!;
        const result = results[i];
        const local = (at: string) => new Date(at).toLocaleString("en-GB", { timeZone: s.zone });
        return <div key={i}>
          <label>Workplace and shift <select value={p.shift} onChange={e => change(i, { shift: e.target.value })}>
            {plan.shifts.map(x => <option key={x.id} value={x.id}>{x.site} · {x.name}</option>)}
          </select></label>
          <p>{s.days.map(d => weekdays[d]).join(", ")} · {s.start} – {s.end} {s.zone}</p>
          <label>Shift start date <input type="date" required value={p.day} onChange={e => change(i, { day: e.target.value })} /></label>
          {patterns.length > 1 && <button type="button" onClick={() => {
            setResults([]); setPatterns(patterns.filter((_, n) => n !== i));
          }}>Remove shift</button>}
          {results.length > 0 && <div role="status">
            <strong>{result?.status ?? "Unavailable · check date and provider coverage"}</strong>
            {result && [result.outward, result.returning].map((leg, n) => <p key={n}>
              {n ? "Return" : "To work"} · {leg ? [leg.fits ? "Fits" : "Misses shift requirement",
                local(leg.departure) + " – " + local(leg.arrival), leg.provider, leg.kind,
                "checked " + local(leg.observedAt)].join(" · ") : "Unknown"}
            </p>)}
          </div>}
        </div>;
      })}
      <button type="button" disabled={patterns.length >= 7} onClick={() => {
        setResults([]); setPatterns([...patterns, { shift: patterns[0].shift, day: "" }]);
      }}>Add another shift</button>
      <button>Check journeys</button>
    </fieldset>
    <p role="status">{notice}</p>
  </form>;
}
