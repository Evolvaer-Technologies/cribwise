import { useEffect, useRef, useState } from "react";
import { commuteModes, housingIntent, intentGoals, intentMinor, intentPriority, requirementLabels,
  type HousingIntent } from "@evolvaer/contracts";
import { normalizeAreas } from "../../lib/areas";
import { shortcuts } from "../../lib/area-search";
import { preferenceFields } from "../../lib/housing-preferences";
import { proposalConflicts, propose, type Household } from "./model";

const stages = ["Goal", "Location", "Budget", "Home", "Lifestyle", "Review"];
const amounts = {
  rentMinor: "Maximum monthly rent", maximumMonthlyExpenditureMinor: "Total monthly budget",
  utilitiesMinor: "Monthly utilities estimate", transportMinor: "Monthly travel estimate",
  depositMinor: "Deposit limit", upfrontAffordabilityMinor: "Total move-in limit",
};
type Amount = keyof typeof amounts;
const keys = Object.keys(amounts) as Amount[];
type Field = keyof typeof requirementLabels;
const homeFields: Field[] = ["property_type", "bedrooms", "bathrooms", "furnished", "parking", "garden", "step_free_access", "pets_allowed"];
const lifestyleFields: Field[] = ["transport", "neighbourhood", "proximity", "amenities", "accessibility"];
const choices: Partial<Record<Field, string[]>> = {
  property_type: ["House", "Flat", "Studio", "Room"], furnished: ["Furnished", "Unfurnished", "Part furnished"],
  bedrooms: Array.from({length:12}, (_, i) => String(i + 1)), bathrooms: ["1","2","3","4","5","6"],
};
const pounds = (minor: number | null) => minor === null ? "" : (minor / 100).toFixed(2);
const money = (minor: number | null) => minor === null ? "Unknown" : "£" + pounds(minor);

function KribySuggestion({ apply }: { apply: (area: string, beds: string, rent: number | null) => void }) {
  const [text, setText] = useState("");
  const [suggestion, setSuggestion] = useState<ReturnType<typeof propose>>();
  const [rentText, setRent] = useState("");
  const [error, setError] = useState("");
  return <details><summary>✦ Describe your search to Kriby</summary>
    <p>Local suggestions only. Try “2 bedrooms in Leeds under £250 per week”.</p>
    <label>What are you looking for?<textarea maxLength={500} value={text} onChange={e => {
      setText(e.target.value); setSuggestion(undefined); setError("");
    }} /></label>
    <button type="button" disabled={!text.trim()} onClick={() => {
      try { const proposed = propose(text); setSuggestion(proposed); setRent(pounds(proposed.rent)); } catch { setError("Check the amount and bedroom count."); }
    }}>Suggest details</button>
    {error && <p role="alert">{error}</p>}
    {suggestion && <>
      <p role="status">{suggestion.clarification || "Check the estimate before using it."}</p>
      <label>Suggested area<input value={suggestion.area} maxLength={64} onChange={e => setSuggestion({...suggestion, area:e.target.value})}/></label>
      <label>Suggested bedrooms<input type="number" min="1" max="12" value={suggestion.beds} onChange={e => setSuggestion({...suggestion, beds:e.target.value})}/></label>
      <label>Approximate monthly rent (£)<input inputMode="decimal" value={rentText}
        onChange={e => setRent(e.target.value)}/></label>
      <button type="button" onClick={() => {
        try {
          if (suggestion.beds && !/^([1-9]|1[0-2])$/.test(suggestion.beds)) throw Error();
          const rent = intentMinor(rentText);
          if (rent === 0) throw Error();
          apply(suggestion.area, suggestion.beds, rent);
          setSuggestion(undefined); setError("");
        } catch { setError("Check bedrooms (1–12) and monthly rent."); }
      }}>Use these suggestions</button>
    </>}
  </details>;
}

export function Editor({ initial, group, close, save, busy }: {
  initial: HousingIntent; group?: Household; close: () => void; busy: boolean; save: (row: HousingIntent) => void;
}) {
  const [draft, set] = useState(initial);
  const [dirty, mark] = useState(false);
  const [error, warn] = useState("");
  const [confirmed, confirm] = useState(false);
  const [alternatives, areas] = useState(initial.location.alternatives.join(", "));
  const [cash, change] = useState(() => Object.fromEntries(keys.map(key => [key, pounds(initial.budget[key])])));
  const title = useRef<HTMLHeadingElement>(null);
  const { step, location: loc, requirements, budget } = draft;
  const issues = group ? proposalConflicts(group.shared, draft) : [];
  useEffect(() => { title.current?.focus(); }, [step]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    const link = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("a[href]") && !window.confirm("Discard unsaved changes?")) {
        e.preventDefault(); e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", link, true);
    return () => { window.removeEventListener("beforeunload", leave); document.removeEventListener("click", link, true); };
  }, [dirty]);
  function patch(values: Partial<HousingIntent>) {
    set({...draft, ...values}); mark(true); confirm(false); warn("");
  }
  function place(values: Partial<typeof loc>) { patch({location:{...loc,...values}}); }
  function go(next: number, persist = false) {
    const updated = {...budget};
    try { for (const key of keys) updated[key] = intentMinor(cash[key]); }
    catch { warn("Enter valid pounds, with at most two decimal places."); return; }
    if (updated.rentMinor === 0) { warn("Leave rent blank if unknown or enter a positive amount."); return; }
    const other = alternatives.split(",").map(a => a.trim()).filter(Boolean);
    if (next === 2 && step === 1 && !persist && ((!!loc.arrivalBy !== !!loc.departureAfter) ||
        (loc.arrivalBy && loc.arrivalBy === loc.departureAfter) ||
        loc.overnight !== Boolean(loc.arrivalBy && loc.departureAfter && loc.departureAfter < loc.arrivalBy))) {
      warn("Check both shift times and select overnight only when leaving the next day."); return;
    }
    if (other.length > 4) { warn("Choose up to four alternatives."); return; }
    const parsed = housingIntent.safeParse({...draft, step:next, budget:updated, location:{...loc, alternatives:normalizeAreas(other).filter(area => area.toLowerCase() !== loc.primary.trim().toLowerCase())}});
    if (!parsed.success) { warn("Check " + parsed.error.issues[0].path.join(" · ") + " before continuing."); return; }
    const row = parsed.data;
    if (persist && step === 5 && confirmed) {
      if (!row.name || !row.location.primary) { warn("Add a name in Goal and a primary location in Location."); return; }
      if (issues.length) { warn("Check your required choices or resolve conflicting requirements in Groups."); return; }
      row.state = row.state === "paused" ? "paused" : "active";
    }
    if (persist) save(row);
    else { set(row); confirm(false); warn(""); }
  }
  function requirement(field: Field) {
    const row = requirements[field];
    const label = requirementLabels[field];
    const options = choices[field] ?? ["Yes","No"];
    const edit = (value: string, priority = row?.priority ?? "Preferred") => {
      const next = {...requirements};
      if (!value) delete next[field]; else next[field] = { value, priority };
      patch({requirements:next});
    };
    return <div key={field} className="intent-pair"><label>{label}
      {["neighbourhood","amenities","accessibility"].includes(field)
        ? <input maxLength={100} value={row?.value ?? ""} onChange={e => edit(e.target.value)}/>
        : <select value={row?.value ?? ""} onChange={e => edit(e.target.value)}>
          <option value="">No preference</option>{options.map(o => <option key={o}>{o}</option>)}
        </select>}
    </label>{row && <label>Priority<select aria-label={label + " priority"} value={row.priority}
      onChange={e => edit(row.value, intentPriority.parse(e.target.value))}>
      {intentPriority.options.map(o => <option key={o}>{o}</option>)}</select></label>}</div>;
  }
  const details = (list: Field[]) => list.flatMap(key => {
    const row = requirements[key];
    return row ? [requirementLabels[key] + " · " + row.value + " (" + row.priority + ")"] : [];
  });
  const summary = [
    [draft.name || "Unnamed", draft.goal, draft.urgency, draft.moveIn || "Move date open", group?.name || "Individual"],
    [loc.primary || "Area open", ...loc.alternatives, loc.radiusMiles && loc.radiusMiles + " miles", loc.destination,
      commuteModes[loc.mode as keyof typeof commuteModes], loc.commuteMinutes && loc.commuteMinutes + " min",
      loc.arrivalBy && "Arrive by " + loc.arrivalBy, loc.departureAfter && "Leave after " + loc.departureAfter, loc.overnight && "Overnight"],
    [budget.limit, ...keys.map(key => amounts[key] + " · " + money(budget[key])), ...details(["bills_included"])],
    details(homeFields), details(lifestyleFields),
  ];
  return <form aria-busy={busy} onSubmit={e => { e.preventDefault(); if (step < 5) go(step+1); }} autoComplete="off">
    <div className="intent-progress" aria-hidden="true">{stages.map((label,i) => <span key={label} data-done={i<=step}/>)}</div>
    <h2 tabIndex={-1} ref={title}>{step+1} / 6 · {stages[step]}</h2>
    {group && <details open><summary>{group.name} · Shared requirements</summary>
      {group.shared.map(r => <p key={r.id}>{preferenceFields[r.field].label} · {r.operator.replaceAll("_"," ")} {String(r.value)}</p>)}
      {!group.shared.length && <p>No shared requirements yet.</p>}
      {!!issues.length && <p role="alert">Conflicting requirements · {issues.map(key => preferenceFields[key].label).join(", ")}</p>}
      <p>Owner proposal only. No private contributions imported or shared.</p>
    </details>}
    <fieldset disabled={busy}>
    {step === 0 && <>
      <label>Search name<input maxLength={100} placeholder="My next home" value={draft.name} onChange={e => patch({name:e.target.value})}/></label>
      <label>Housing goal<select value={draft.goal} onChange={e => patch({goal:e.target.value as HousingIntent["goal"]})}>
        {intentGoals.map(goal => <option key={goal}>{goal}</option>)}</select></label>
      <div className="intent-pair"><label>Urgency<select value={draft.urgency} onChange={e => patch({urgency:e.target.value as HousingIntent["urgency"]})}>
        <option>Exploring</option><option>Soon</option><option>Urgent</option></select></label>
        <label>Preferred move-in<input type="date" value={draft.moveIn} onChange={e => patch({moveIn:e.target.value})}/></label></div>
      <KribySuggestion apply={(area,beds,rent) => {
        if (rent !== null) change({...cash,rentMinor:pounds(rent)});
        patch({location:{...loc,primary:area || loc.primary},requirements:beds ? {...requirements,bedrooms:{value:beds,priority:"Preferred"}} : requirements});
      }}/>
    </>}
    {step === 1 && <>
      <label>Primary location<input maxLength={64} list="intent-places" value={loc.primary} onChange={e => place({primary:e.target.value})}/></label>
      <datalist id="intent-places">{shortcuts.map(p => <option key={p.name}>{p.name}</option>)}</datalist>
      <label>Alternative locations · separate with commas<input maxLength={400} value={alternatives} onChange={e => { areas(e.target.value); mark(true); }}/></label>
      <div className="intent-pair"><label>Radius (miles)<input type="number" min="1" max="500" value={loc.radiusMiles ?? ""} onChange={e => place({radiusMiles:e.target.value ? Number(e.target.value) : null})}/></label>
      <label>Work or education<input maxLength={100} value={loc.destination} onChange={e => place({destination:e.target.value})}/></label>
      <label>Travel by<select value={loc.mode} onChange={e => place({mode:e.target.value})}><option value="">Any mode</option>
        {Object.entries(commuteModes).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Max commute (min)<input type="number" min="1" max="1440" value={loc.commuteMinutes ?? ""} onChange={e => place({commuteMinutes:e.target.value ? Number(e.target.value) : null})}/></label>
      <label>Arrive by<input type="time" value={loc.arrivalBy} onChange={e => place({arrivalBy:e.target.value})}/></label>
      <label>Leave after<input type="time" value={loc.departureAfter} onChange={e => place({departureAfter:e.target.value})}/></label></div>
      <label><input type="checkbox" checked={loc.overnight} onChange={e => place({overnight:e.target.checked})}/> Overnight shift</label>
    </>}
    {step === 2 && <>
      <p>{group ? "Propose combined household amounts." : "Your own limits."} Leave unknown amounts blank.</p>
      <div className="intent-pair">{keys.map(key => <label key={key}>{amounts[key]} (£)
        <input inputMode="decimal" maxLength={11} value={cash[key]} onChange={e => { change({...cash,[key]:e.target.value}); mark(true); }}/></label>)}</div>
      <label>Budget limits<select value={budget.limit} onChange={e => patch({budget:{...budget,limit:e.target.value as typeof budget.limit}})}>
        <option>Strict</option><option>Flexible</option></select></label>
      {requirement("bills_included")}
    </>}
    {step === 3 && homeFields.map(requirement)}
    {step === 4 && lifestyleFields.map(requirement)}
    {step === 5 && <>
      {summary.map((items,i) => <section key={i}><button type="button" onClick={() => go(i)}>Edit {stages[i]}</button>
        <p>{items.filter(Boolean).join(" · ") || "No preferences"}</p></section>)}
      <label>Alert preference (preview only)<select value={draft.notifications} onChange={e => patch({notifications:e.target.value as HousingIntent["notifications"]})}>
        <option>Off</option><option>Daily</option><option>Weekly</option></select></label>
      <label>Review date<input type="date" value={draft.reviewDate} onChange={e => patch({reviewDate:e.target.value})}/></label>
      <p>Private to this tab. No alerts, group posts or landlord access. Unknown features stay unknown.</p>
      <label><input type="checkbox" checked={confirmed} onChange={e => confirm(e.target.checked)}/> I confirm {group ? "the shared requirements and proposed budget" : "these preferences"}</label>
    </>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <div className="intent-actions">
      {step > 0 && <button type="button" disabled={busy} onClick={() => go(step-1)}>Back</button>}
      {step < 5 ? <button type="submit" disabled={busy} className="primary">Continue</button> :
        <button type="button" className="primary" disabled={!confirmed || busy} onClick={() => go(step,true)}>
          {draft.state === "draft" ? "Activate intention" : "Save changes"}</button>}
      {draft.state === "draft" && !(confirmed && step === 5) && <button type="button" disabled={busy} onClick={() => go(step,true)}>Save draft</button>}
      <button type="button" disabled={busy} onClick={() => { if (!dirty || window.confirm("Discard unsaved changes?")) close(); }}>Cancel</button>
    </div>
  </form>;
}
