"use client";
import { useRef, useState } from "react";
import {
  financialInsights,
  sumMoney,
  personalAffordability,
  moneyFromDecimal,
  type FinancialOption,
  type Money,
} from "@evolvaer/contracts";
import "./contribution-planner.css";
import "./financial-planner.css";

type Home = { name: string; rent?: number | null; bills?: number; perPerson?: boolean };
const fields = {
  rent: "Weekly rent",
  bills: "Weekly extra bills",
  other: "Other monthly housing costs",
  share: "Your monthly share (optional override)",
  income: "Monthly take-home income",
  commitments: "Monthly commitments",
  goal: "Monthly savings goal",
  advance: "Rent due by move-in",
  deposit: "Refundable deposit due",
  upfront: "Other upfront bills and one-off costs",
};
type Field = keyof typeof fields;
const format = (minor: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(minor / 100);
function parse(value: string) {
  if (!value) return undefined;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) throw Error("Invalid amount");
  return moneyFromDecimal(value, "GBP", 2);
}
const amount = (value?: Money) =>
  value ? { status: "known" as const, value } : { status: "unknown" as const };
function option(index: number, rent?: Money, bills?: Money, other?: Money): FinancialOption {
  return {
    id: String(index),
    input: {
      currency: "GBP",
      inventoryComplete: true,
      rent: {
        amount: amount(rent),
        source: "user_reported",
        period: "week",
        basis: "property",
        bills: { status: "excluded" },
      },
      expenses: (
        [
          ["bills", bills, "week"],
          ["other", other, "month"],
        ] as const
      ).map(([category, value, period], i) => ({
        category,
        expense: {
          id: "00000000-0000-4000-8000-00000000000" + i,
          label: category,
          amount: amount(value),
          period,
          source: "estimated",
          basis: "property",
        },
      })),
    },
  };
}
function initial(h: Home) {
  return {
    rent: String(h.rent ?? ""),
    bills: String(h.bills ?? ""),
    other: "",
    share: "",
    income: "",
    commitments: "",
    goal: "",
    advance: "",
    deposit: "",
    upfront: "",
    basis: h.perPerson ? "person" : "",
  };
}
function SavingsProjection({ covered, target }: { covered: number; target: number }) {
  const [months, setMonths] = useState(6);
  return <section className="savings-preview" aria-label="Savings projection">
    <div className="savings-heading">
      <strong>Savings projection</strong>
      <div role="group" aria-label="Projection period">
        {[3, 6, 12].map(period => <button key={period} type="button"
          aria-pressed={months === period} onClick={() => setMonths(period)}>
          {period} months
        </button>)}
      </div>
    </div>
    <div className="savings-figures">
      <span>Within budget <b>{format(covered * months)}</b></span>
      <span>Goal <b>{format(target * months)}</b></span>
    </div>
    <div className="savings-bars" aria-hidden="true">
      {Array.from({ length: months }, (_, i) => <div key={i}>
        <div style={{ height: (i + 1) * 100 / months + "%" }}>
          <span style={{ height: covered * 100 / target + "%" }} />
        </div>
      </div>)}
    </div>
    <div className="savings-axis"><span>Month 1</span><span>Month {months}</span></div>
    <small>Assumes the same budget each month, with no interest.</small>
  </section>;
}

function Calculator({ homes }: { homes: Home[] }) {
  const [index, select] = useState(0);
  const [period, setPeriod] = useState<"monthly" | "annual">("monthly");
  const entries = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const [rows, set] = useState(() => homes.map(initial));
  const row = rows[index];
  function update(field: Field | "basis", value: string) {
    set(rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  }
  function slider(field: Field) {
    const controls = {
      income: ["Adjust take-home pay", 6000],
      commitments: ["Adjust commitments", 3000],
      goal: ["Adjust savings goal", 2000],
    } as const;
    if (field !== "income" && field !== "commitments" && field !== "goal") return null;
    const [label, max] = controls[field];
    const value = row[field];
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(value) || Number(value) > max) return null;
    return <input type="range" aria-label={label} min="0" max={max} step="any"
      value={value} aria-valuetext={format(Math.round(Number(value) * 100))}
      onChange={event => update(field, String(Math.round(event.target.valueAsNumber)))} />;
  }
  const zeroLabels: Partial<Record<Field, string>> = {
    other: "No other housing costs",
    commitments: "No commitments",
    goal: "No savings goal",
    advance: "£0 due for rent",
    deposit: "£0 due for deposit",
    upfront: "£0 due for other costs",
  };
  function inputs(keys: Field[]) {
    return <div className="finance-fields">{keys.map(field => (
      <div key={field} className="finance-entry">
        <label>
          {fields[field]} (£)
          <input ref={node => { entries.current[field] = node; }} autoComplete="off" inputMode="decimal" value={row[field]}
            onChange={e => update(field, e.target.value)} />
        </label>
        {zeroLabels[field] && row[field] === "" && (
          <button className="move-zero" type="button" aria-label={zeroLabels[field]}
            onClick={event => {
              event.currentTarget.parentElement?.querySelector("input")?.focus();
              update(field, "0");
            }}>{field === "other" || field === "commitments" || field === "goal" ? "Set £0" : "£0 due"}</button>
        )}
        {slider(field)}
      </div>
    ))}</div>;
  }
  function moveIn() {
    try {
      const parts = [
        { label: "Rent", field: "advance", value: parse(row.advance) },
        { label: "Refundable deposit", field: "deposit", value: parse(row.deposit) },
        { label: "Other upfront costs", field: "upfront", value: parse(row.upfront) },
      ] as const;
      const total = sumMoney("GBP", parts.map(part => part.value ?? null));
      if (!total) {
        const missing = parts.filter(part => !part.value);
        return <div className="move-progress">
          <progress aria-label="Amounts entered" max={parts.length} value={parts.length - missing.length} />
          {missing.length === 1 ? `Still needed · ${missing[0].label}` : `${missing.length} amounts left to enter`}
        </div>;
      }
      const deposit = parts[1].value!.minorUnits;
      const rent = parts[0].value!.minorUnits;
      const cash = total.minorUnits;
      return (
        <div className="move-breakdown">
          <strong>Cash needed by move-in · {format(total.minorUnits)}</strong>
          <div className="move-visual">
            {cash > 0 && <div className="move-ring" style={{
              background: `conic-gradient(#304ffe 0 ${100 * rent / cash}%, #219c70 0 ${100 * (rent + deposit) / cash}%, #ff79a8 0)`,
            }}>
              <span>Deposit<b>{(100 * deposit / cash).toFixed(1)}%</b></span>
            </div>}
            <dl>
              {parts.map(({ label, field, value }) => (
                <div key={field}>
                  <dt>{label}</dt>
                  <dd>
                    <button type="button" aria-label={`Edit ${label.toLowerCase()}, ${format(value!.minorUnits)}`}
                      onClick={() => entries.current[field]?.select()}>
                      {format(value!.minorUnits)}
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none"
                        stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                        <path d="M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4" />
                      </svg>
                    </button>
                  </dd>
                </div>
              ))}
              <div><dt>Excluding deposit</dt><dd>{format(cash - deposit)}</dd></div>
            </dl>
          </div>
          {deposit > 0 && <small>Includes a refundable deposit of {format(deposit)} in the cash due.</small>}
        </div>
      );
    } catch {
      return "Check upfront amounts. Use zero or positive numbers with up to two decimal places.";
    }
  }
  function result() {
    if (!row.basis) return "Confirm the price basis to see costs.";
    try {
      const ids = rows.flatMap((r, i) =>
        r.basis === row.basis && i !== index && r.other !== "" ? [i] : [],
      );
      const comparison = financialInsights(
        [index, ...ids].map((i) => {
          const r = rows[i];
          return option(i, parse(r.rent), parse(r.bills), parse(r.other));
        }),
      );
      const fact = comparison.facts[0];
      const estimates = new Map(comparison.facts.map(item => [item.id, item.total?.[period].minorUnits]));
      const gaps = new Map(comparison.differences.map(item => [
        item.id, period === "monthly" ? item.monthlyMinor : item.annualMinor,
      ]));
      const scale = Math.max(0, ...Array.from(estimates.values()).filter(value => value !== undefined));
      const goal = parse(row.goal);
      const a = personalAffordability({
        currency: "GBP",
        housing: fact.total?.monthly,
        contribution: parse(row.share),
        takeHome: parse(row.income),
        commitments: parse(row.commitments),
        savingsGoal: goal,
      });
      const target = goal?.minorUnits;
      const covered = target && a.remaining
        ? Math.min(target, Math.max(0, target + a.remaining.minorUnits))
        : null;
      return (
        <>
          {fact.total && homes.length > 1 ? (
            <section className="cost-insights" aria-label="Estimated housing comparison">
              <div className="savings-heading">
                <strong>Estimated housing · {row.basis === "person" ? "Per person" : "Whole home"}</strong>
                <div role="group" aria-label="Cost period">
                  {(["monthly", "annual"] as const).map(unit => (
                    <button type="button" key={unit} aria-pressed={unit === period}
                      onClick={() => setPeriod(unit)}>{unit === "monthly" ? "Monthly" : "Annual"}</button>
                  ))}
                </div>
              </div>
              <small>Compared with {homes[index].name}</small>
              <div className="cost-insight-cards">
                {homes.map((home, i) => {
                  const amount = estimates.get(String(i));
                  const gap = gaps.get(String(i));
                  return <div key={i} className="cost-insight" data-base={i === index}>
                    <strong>{home.name}</strong>
                    {amount === undefined ? (
                      <span>{!rows[i].basis ? "Choose a price basis" : rows[i].basis !== row.basis
                        ? "Different price basis" : "Incomplete costs"}</span>
                    ) : <>
                      <b>{format(amount)}</b>
                      {scale > 0 && <div className="cost-insight-track" aria-hidden="true">
                        <span style={{ width: 100 * amount / scale + "%" }} />
                      </div>}
                      {i === index ? <span>Selected home</span> : gap != null &&
                        <span className="cost-delta" data-lower={gap < 0}>
                          {gap === 0 ? "Same cost" : gap < 0 ? format(gap) + " · Lower" : "+" + format(gap) + " · Higher"}
                        </span>}
                    </>}
                  </div>;
                })}
              </div>
            </section>
          ) : <p>{fact.total
            ? `Estimated housing ${format(fact.total.monthly.minorUnits)} monthly · ${format(fact.total.annual.minorUnits)} annually`
            : "Housing estimate incomplete. Check rent, bills and other housing costs."}</p>}
          <div className="finance-balance" data-shortfall={a.remaining && a.remaining.minorUnits < 0}>
            <span>{a.remaining && a.remaining.minorUnits < 0 ? "Monthly shortfall after savings" : "Monthly remaining after savings"}</span>
            <strong>{a.remaining ? format(Math.abs(a.remaining.minorUnits)) : "Incomplete"}</strong>
          </div>
          <div className="finance-charts">
            {a.housingBasisPoints !== null ? (
              <div>
                <span className="finance-ring" aria-hidden="true" style={{
                  background: `conic-gradient(#304ffe ${Math.min(100, a.housingBasisPoints / 100)}%, var(--kw-line) 0)`,
                }}>⌂</span>
                <div>Housing share of take-home pay
                  <strong>{(a.housingBasisPoints / 100).toFixed(2)}%</strong>
                </div>
              </div>
            ) : <p>Housing share of take-home pay · Unavailable</p>}
            {target !== undefined && target > 0 && covered !== null && (
              <div>
                <span className="finance-ring" aria-hidden="true" style={{
                  background: `conic-gradient(#219c70 ${100 * covered / target}%, var(--kw-line) 0)`,
                }}>£</span>
                <div>{covered === target ? "Savings goal fits" : "Available for savings"}
                  <strong>{format(covered)} of {format(target)}</strong>
                </div>
              </div>
            )}
          </div>
          {target !== undefined && target > 0 && covered !== null &&
            <SavingsProjection covered={covered} target={target} />}
        </>
      );
    } catch {
      return "Check amounts for each home. Use positive amounts or zero with up to two decimal places.";
    }
  }
  return (
    <div className="kw-stack">
      <p>Private to this tab. Closing clears your entries. Use 0 only for confirmed zero amounts.</p>
      <div className="finance-fields">
      <label>
        Housing estimate for
        <select value={index} onChange={(e) => select(Number(e.target.value))}>
          {homes.map((h, i) => (
            <option value={i} key={i}>
              {h.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Housing price basis
        <select value={row.basis} onChange={(e) => update("basis", e.target.value)}>
          <option value="">Choose basis</option>
          <option value="person">Per person</option>
          <option value="property">Whole home</option>
        </select>
      </label>
      </div>
      <fieldset>
        <legend>Housing costs</legend>
        <p>Use the same price basis across homes to compare them.</p>
        {inputs(["rent", "bills", "other"])}
      </fieldset>
      <fieldset>
        <legend>Your monthly budget</legend>
        <p>Leave your share blank to use the full housing estimate.</p>
        {inputs(["share", "income", "commitments", "goal"])}
      </fieldset>
      <div role="status" className="finance-results kw-stack">{result()}</div>
      <details className="finance-move">
        <summary>
          <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="10" fill="#ffda51"/>
            <path d="M6 13 16 6l10 7v12H6zM13 25v-8h6v8" stroke="#12121b" strokeWidth="2" strokeLinejoin="round"/>
          </svg>
          Plan move-in costs
        </summary>
        <p>Enter your share only. Use £0 if nothing is due.</p>
        {inputs(["advance", "deposit", "upfront"])}
        <div aria-live="polite">{moveIn()}</div>
      </details>
    </div>
  );
}
export function FinancialPlanner({ homes }: { homes: Home[] }) {
  const [open, toggle] = useState(false);
  if (!homes.length || process.env.NEXT_PUBLIC_TRUE_COST_ENABLED !== "true") return null;
  return (
    <details className="kw-panel kw-contributions finance-planner" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary><svg aria-hidden="true" viewBox="0 0 40 40" width="40" height="40">
        <rect width="40" height="40" rx="13" fill="#304ffe"/>
        <path stroke="white" strokeWidth="5" d="M11 29v-8m9 8V15"/>
        <path stroke="#ffda51" strokeWidth="5" d="M29 29V9"/>
      </svg>Explore housing costs and affordability</summary>
      {open && <Calculator key={JSON.stringify(homes)} homes={homes} />}
    </details>
  );
}
