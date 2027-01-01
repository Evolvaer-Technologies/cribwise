import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { livingExpense, livingPence, type LivingExpense, type PrivateResidence } from "@evolvaer/contracts";
import { ContextualHelp } from "../intelligence/explanations";
import { supabase } from "@/lib/supabase-browser";

const money = (pence: number) => "£" + (pence / 100).toFixed(2);
type Share = LivingExpense["shares"][number];
const recorded = (s: Share) => s.contributions.reduce((n, entry) => n + entry.amountMinor, 0);

const categories = [
  { key: "rent", label: "Rent", colour: "#304ffe" },
  { key: "utility", label: "Utilities", colour: "#219c70" },
  { key: "household", label: "Household", colour: "#ff79a8" },
] as const;

function MonthDates({ home, items, month }: { home: PrivateResidence; items: LivingExpense[]; month: string }) {
  const dates: { date: string; label: string; target?: string; remaining?: number }[] = [];
  for (const item of items) {
    const share = item.shares.find(s => s.memberId === home.memberId && s.accepted);
    if (!share) continue;
    const remaining = share.amountMinor - recorded(share);
    if (remaining > 0) dates.push({ date: item.due, label: item.label, target: "expense-" + item.id, remaining });
  }
  if (home.role === "owner" && home.tenancy) {
    const { start, renewal, end } = home.tenancy;
    for (const [label, date] of [["Tenancy starts", start], ["Renewal", renewal], ["Tenancy ends", end]] as const) {
      if (date?.startsWith(month + "-")) dates.push({ date, label });
    }
  }
  dates.sort((a, b) => a.date.localeCompare(b.date));
  return <section className="living-panel living-dates" aria-label="Dates this month">
    <h3>Dates this month</h3>
    {dates.length === 0 ? <p>No outstanding shares or tenancy dates.</p> :
      <ul>{dates.map(({ date, label, target, remaining }) => (
        <li key={target || label}>
          <time dateTime={date}>{new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", {
            day: "numeric", month: "short", timeZone: "UTC",
          })}</time>
          {target && remaining !== undefined ? <a href={"#" + target}>
            {label} <small>{money(remaining)} left →</small>
          </a> : label}
        </li>
      ))}</ul>}
  </section>;
}

export function Expenses({ home, revision, headingRef }: { headingRef: React.Ref<HTMLHeadingElement>; home: PrivateResidence; revision: number }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [items, setItems] = useState<LivingExpense[]>();
  const [notice, setNotice] = useState("");
  const [changes, setChanges] = useState(0);
  const [busy, setBusy] = useState(false);
  const [repeat, setRepeat] = useState("once");
  const [split, setSplit] = useState(false);
  const owner = home.role === "owner";
  useEffect(() => {
    if (!month || !supabase) return;
    let active = true;
    void supabase.rpc("list_cribwise_home_expenses", { p_home: home.id, p_month: month + "-01" })
      .then(({ data, error }) => {
        if (!active) return;
        const result = livingExpense.array().safeParse(data);
        if (error || !result.success) {
          setItems(undefined);
          setNotice("Expense records unavailable.");
        } else setItems(result.data);
      });
    return () => { active = false; };
  }, [month, home.id, changes, revision]);
  async function save(task: (db: NonNullable<typeof supabase>) => PromiseLike<{ error: unknown }>, form?: HTMLFormElement) {
    if (!supabase || busy) return false;
    setBusy(true);
    setNotice("");
    try {
      const result = await task(supabase);
      if (result.error) throw Error();
      form?.reset();
      setChanges(n => n + 1);
      setNotice("Home records updated.");
      return true;
    } catch { setNotice("Could not save. Check dates, amounts, permissions and existing contributions."); return false; }
    finally { setBusy(false); }
  }
  const shares = items?.flatMap(x => x.shares) ?? [];
  let paid = 0;
  const totals = { rent: 0, utility: 0, household: 0 };
  for (const item of items ?? []) {
    for (const share of item.shares) {
      if (share.memberId !== home.memberId || !share.accepted) continue;
      totals[item.category] += share.amountMinor;
      paid += recorded(share);
    }
  }
  const due = totals.rent + totals.utility + totals.household;
  const splitting = split && home.members.length > 1;
  return <section>
    <div className="living-month"><h2 ref={headingRef} tabIndex={-1}>My expenses</h2>
    <label>Expense month <input type="month" value={month} onChange={e => {
      setItems(undefined); setMonth(e.target.value); setNotice("");
    }} /></label></div>
    {items && <div className="living-overview">
      <div className="living-panel living-summary">
      {due > 0 && <div className="living-progress" role="img"
        aria-label={money(paid) + " recorded of " + money(due)}
        style={{ background: `conic-gradient(var(--yellow) ${Math.min(100, paid / due * 100)}%, #ffffff40 0)` }}>
        <b>{Math.round(paid / due * 100)}%</b>
      </div>}
      <span>My agreed shares<strong>{money(due)}</strong></span>
      <span>Recorded<strong>{money(paid)}</strong></span>
      <span>Remaining<strong>{money(due - paid)}</strong></span>
      <span>Awaiting agreement<strong>{shares.filter(s => !s.accepted).length}</strong></span>
      </div>
      {!home.closedAt && <MonthDates home={home} items={items} month={month} />}
    </div>}
    {due > 0 && <section className="living-panel expense-mix" aria-label="My agreed shares by category">
      <h3>My agreed shares by category</h3>
      <div className="expense-bar" aria-hidden="true">
        {categories.map(({ key, colour }) => totals[key] > 0 &&
          <span key={key} style={{ flexGrow: totals[key], background: colour }} />)}
      </div>
      <dl>
        {categories.map(({ key, colour, label }) => totals[key] > 0 && <div key={key}>
          <dt><span style={{ background: colour }} />{label}</dt>
          <dd>{money(totals[key])}</dd>
        </div>)}
      </dl>
    </section>}
    <p>Records only. Kribwise does not hold or move money. In-app reminders use the <Link href="/notifications#cost-changes">Cost changes setting</Link>.</p>
    <ContextualHelp label="How are my totals calculated?">
      <p>These totals include only your agreed shares due in the selected month. The remaining amount subtracts the contributions you recorded. Proposals stay separate until you agree.</p>
      <p>Monthly repeats keep the original day or use the last day of a shorter month. Record the billed amount as a utility expense and add usage separately to avoid counting it twice.</p>
    </ContextualHelp>
    <fieldset disabled={busy || !!home.closedAt} style={{ border: 0, padding: 0, minWidth: 0 }}>
      {owner && !home.closedAt && <details className="living-panel">
        <summary>Add expense</summary>
        <form onSubmit={async e => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          const first = String(data.get("first"));
          try {
            const amount = livingPence(String(data.get("amount")));
            const allocations = home.members.filter(m => data.get(m.id)).map(m =>
              ({ memberId: m.id, amountMinor: livingPence(String(data.get(m.id))) }));
            if (!allocations.length && !splitting) allocations.push({ memberId: home.memberId, amountMinor: amount });
            if (allocations.reduce((n,a) => n + a.amountMinor, 0) !== amount)
              return setNotice("The shares must add up to the expense amount.");
            const ok = await save(db => db.rpc("add_cribwise_home_expense", {
              p_home: home.id, p_label: data.get("label"), p_category: data.get("category"), p_amount: amount,
              p_first: first, p_frequency: data.get("frequency"),
              p_until: data.get("frequency") === "once" ? first : data.get("until") || null,
              p_allocations: allocations,
            }), form);
            if (ok) {
              setSplit(false);
              setRepeat("once");
              if (first.slice(0,7) !== month) {
                setItems(undefined);
                setMonth(first.slice(0,7));
              }
            }
          } catch { setNotice("Enter positive amounts in pounds with up to two decimal places."); }
        }}>
          <label>Item <input required name="label" maxLength={100} /></label>
          <fieldset className="expense-categories">
            <legend>Category</legend>
            {categories.map(({ key, label, colour }) => <label key={key}>
              <input type="radio" name="category" value={key} defaultChecked={key === "rent"} />
              <span style={{ borderBottomColor: colour }}>{label}</span>
            </label>)}
          </fieldset>
          <label>Amount per occurrence (£) <Pounds name="amount" required /></label>
          <label>First due date <input type="date" name="first" required /></label>
          <label>Repeat <select name="frequency" value={repeat} onChange={e => setRepeat(e.target.value)}>
            {["once","weekly","monthly","yearly"].map(f => <option key={f} value={f}>{f === "once" ? "Just once" : f}</option>)}
          </select></label>
          {repeat !== "once" && <label>Repeat through (required for repeats, up to five years) <input type="date" name="until" required /></label>}
          {home.members.length > 1 && <label>
            <input type="checkbox" checked={split} onChange={e => setSplit(e.target.checked)} /> Split with household
          </label>}
          {splitting ? <>
            <p>Each person you include sees the item total and their own share.</p>
            {home.members.map(m => <label key={m.id}>{m.name} · {m.id.slice(0,6)} (£) <Pounds name={m.id} /></label>)}
          </> : <p>Assigned to you.</p>}
          <button>Add to household records</button>
        </form>
      </details>}
      <p role="status">{notice}</p>
      {items?.length === 0 && <p>No expenses this month.</p>}
      {items?.map(item => <article key={item.id} id={"expense-" + item.id} tabIndex={-1}>
        <div className="bill-heading">
          <h3>{item.label} · {money(item.amountMinor)}</h3>
          <span>{item.frequency === "once" ? "One-off" : "↻ " + item.frequency}</span>
        </div>
        <p>{categories.find(c => c.key === item.category)?.label} · Due <BillDate day={item.due} />
          {item.frequency !== "once" && <> · Repeats through <BillDate day={item.until} /></>}</p>
        {item.shares.map(share => <ShareBalance key={share.id} share={share}
          mine={share.memberId === home.memberId} archived={!!home.closedAt} save={save} />)}
        {owner && item.category === "utility" && <Utility item={item} save={save} />}
        {owner && <button onClick={() => {
          if (window.confirm("Remove this and all later occurrences? Entries with recorded contributions are protected."))
            void save(db => db.rpc("stop_cribwise_home_expense", { p_series: item.series, p_from: item.due }));
        }}>Remove from this date</button>}
      </article>)}
    </fieldset>
  </section>;
}

function Pounds({ name, required }: { name: string; required?: boolean }) {
  return <input name={name} inputMode="decimal" required={required} pattern="[0-9]{1,9}([.][0-9]{1,2})?" />;
}
type Save = (task: (db: NonNullable<typeof supabase>) => PromiseLike<{ error: unknown }>, form?: HTMLFormElement) => Promise<boolean>;
function BillDate({ day }: { day: string }) {
  return <time dateTime={day}>{new Date(day).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  })}</time>;
}

function ShareBalance({ share, mine, archived, save }: {
  share: Share; mine: boolean; archived: boolean; save: Save;
}) {
  const total = recorded(share);
  const left = share.amountMinor - total;
  const editable = mine && !archived;
  const label = mine ? "Your share" : share.name;
  return <div className="bill-share">
    <div className="bill-heading">
      <strong>{label} · {money(share.amountMinor)}</strong>
      <b>{!share.accepted ? "Proposed" : left === 0 ? "Fully recorded" : money(left) + " left"}</b>
    </div>
    {share.accepted ? <>
      <progress value={total} max={share.amountMinor} aria-label={label + " recorded"}
        aria-valuetext={money(total) + " of " + money(share.amountMinor)} />
      <small>{money(total)} recorded</small>
      {share.contributions.length > 0 && <details>
        <summary>Contribution history ({share.contributions.length})</summary>
        {share.contributions.map(c => <div key={c.id}>
          <strong>{money(c.amountMinor)}</strong> · {new Date(c.recordedAt).toLocaleDateString("en-GB")}
          {editable && <Correction entry={c} maximum={left + c.amountMinor} save={save} />}
        </div>)}
      </details>}
      {editable && left > 0 && <Contribution share={share} save={save} />}
    </> : editable && <button onClick={() => save(db => db.rpc("confirm_cribwise_home_share", {
      p_allocation: share.id,
    }))}>Agree to share</button>}
  </div>;
}

function Correction({ entry, maximum, save }: {
  entry: Share["contributions"][number]; maximum: number; save: Save;
}) {
  const [error, setError] = useState("");
  const panel = useRef<HTMLDetailsElement>(null);
  async function update(amount: number) {
    setError("");
    const ok = await save(db => db.rpc("correct_cribwise_contribution", { p_id: entry.id, p_amount: amount }));
    if (ok && panel.current) panel.current.open = false;
    if (!ok) setError("Could not update this contribution.");
  }
  return <details ref={panel}>
    <summary>Correct or delete</summary>
    <form onSubmit={e => {
      e.preventDefault();
      try {
        const amount = livingPence(String(new FormData(e.currentTarget).get("amount")));
        if (amount > maximum) return setError("Maximum correction is " + money(maximum) + ".");
        void update(amount);
      } catch { setError("Enter a positive amount with up to two decimal places."); }
    }}>
      <label>Corrected amount (£)
        <input key={entry.amountMinor} name="amount" inputMode="decimal" required defaultValue={(entry.amountMinor / 100).toFixed(2)} />
      </label>
      <button>Save correction</button>
      <button type="button" className="bill-delete" onClick={() => {
        if (window.confirm("Delete this contribution record?")) void update(0);
      }}>Delete record</button>
      <span role="status">{error}</span>
    </form>
  </details>;
}

function Contribution({ share, save }: { share: Share; save: Save }) {
  const request = useRef("");
  const [notice, setNotice] = useState("");
  return <form onSubmit={async e => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      const amount = livingPence(String(new FormData(form).get("amount")));
      if (amount > share.amountMinor - recorded(share)) return setNotice("Amount exceeds remaining share.");
      request.current ||= crypto.randomUUID();
      setNotice("");
      if (await save(db => db.rpc("record_cribwise_home_contribution", {
        p_allocation: share.id, p_amount: amount, p_request: request.current,
      }), form)) request.current = "";
    } catch { setNotice("Check the amount."); }
  }}>
    <label>My contribution (£) <Pounds name="amount" required /></label>
    <button>Record contribution</button><span role="status">{notice}</span>
  </form>;
}

function Utility({ item, save }: { item: LivingExpense; save: Save }) {
  const [kind, setKind] = useState("electricity");
  const o = item.observation;
  if (o) return <p>{o.utility} · {o.start} to {o.end} · {o.quantity} {o.unit} · {o.source} ·
    recorded {new Date(o.recordedAt).toLocaleDateString()}
    <button onClick={() => {
      if (window.confirm("Delete this observation? You can then enter a correction."))
        void save(db => db.rpc("remove_cribwise_utility", { p_expense: item.id }));
    }}>Delete observation</button></p>;
  return <details><summary>Record private utility consumption</summary>
    <form onSubmit={e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      void save(db => db.rpc("record_cribwise_home_utility", {
        p_expense: item.id, p_utility: kind, p_quantity: data.get("quantity"), p_unit: data.get("unit"),
        p_start: data.get("start"), p_end: data.get("end"), p_source: data.get("source"),
      }));
    }}>
      <label>Utility <select value={kind} onChange={e => setKind(e.target.value)}>
        <option>electricity</option><option>gas</option><option>water</option>
      </select></label>
      <label>Period start <input type="date" required name="start" /></label>
      <label>Period end (inclusive) <input type="date" required name="end" /></label>
      <label>Consumption <input required inputMode="decimal" name="quantity" pattern="[0-9]{1,9}([.][0-9]{1,6})?" /></label>
      <label>Unit <select key={kind} name="unit">
        {kind !== "water" && <option>kWh</option>}{kind !== "electricity" && <option value="m3">m³</option>}
        {kind === "water" && <option>litres</option>}
      </select></label>
      <label>Source <select name="source"><option>bill</option><option>meter</option><option>estimate</option></select></label>
      <button>Save observation</button>
    </form>
  </details>;
}
