"use client";
import { useState } from "react";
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
function Calculator({ homes }: { homes: Home[] }) {
  const [index, select] = useState(0);
  const [rows, set] = useState(() => homes.map(initial));
  const row = rows[index];
  function update(field: Field | "basis", value: string) {
    set(rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  }
  function inputs(keys: Field[]) {
    return <div className="finance-fields">{keys.map(field => (
      <label key={field}>
        {fields[field]} (£)
        <input autoComplete="off" inputMode="decimal" value={row[field]}
          onChange={e => update(field, e.target.value)} />
      </label>
    ))}</div>;
  }
  function moveIn() {
    try {
      const parts = [
        { label: "Rent", value: parse(row.advance) },
        { label: "Deposit", value: parse(row.deposit) },
        { label: "Other", value: parse(row.upfront) },
      ];
      const total = sumMoney("GBP", parts.map(part => part.value ?? null));
      if (!total) return "Enter all three amounts to see your upfront total.";
      return (
        <>
          <strong>Cash needed by move-in · {format(total.minorUnits)}</strong>
          <div className="split-meter" aria-hidden="true">
            {parts.map(({ label, value }) => (
              <span key={label} style={{ width: (100 * value!.minorUnits / Math.max(1, total.minorUnits)) + "%" }} />
            ))}
          </div>
          <div className="split-key">
            {parts.map(({ label, value }) => <span key={label}>{label} {format(value!.minorUnits)}</span>)}
          </div>
        </>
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
      const a = personalAffordability({
        currency: "GBP",
        housing: fact.total?.monthly,
        contribution: parse(row.share),
        takeHome: parse(row.income),
        commitments: parse(row.commitments),
        savingsGoal: parse(row.goal),
      });
      return (
        <>
          <p>
            {fact.total ? (
              <>
                Estimated housing {format(fact.total.monthly.minorUnits)} monthly ·{" "}
                {format(fact.total.annual.minorUnits)} annually
              </>
            ) : (
              "Housing estimate incomplete. Check rent, bills and other housing costs."
            )}
          </p>
          <div className="finance-balance" data-shortfall={a.remaining && a.remaining.minorUnits < 0}>
            <span>{a.remaining && a.remaining.minorUnits < 0 ? "Monthly shortfall after savings" : "Monthly remaining after savings"}</span>
            <strong>{a.remaining ? format(Math.abs(a.remaining.minorUnits)) : "Incomplete"}</strong>
          </div>
          {a.housingBasisPoints !== null ? (
            <div>
              Housing share of take-home pay · {(a.housingBasisPoints / 100).toFixed(2)}%
              <div className="split-meter" aria-hidden="true">
                <span style={{ width: Math.min(100, a.housingBasisPoints / 100) + "%" }} />
              </div>
            </div>
          ) : <p>Housing share of take-home pay · Unavailable</p>}
          {comparison.differences.map((d) =>
            d.monthlyMinor === null || d.annualMinor === null ? null : (
              <p key={d.id}>
                {homes[Number(d.id)].name} minus this home · {format(d.monthlyMinor)} monthly ·{" "}
                {format(d.annualMinor)} annually
              </p>
            ),
          )}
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
        <summary>Plan move-in costs</summary>
        <p>Enter only your portion due by move-in. Count each payment once. This won’t change your monthly budget.</p>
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
    <details className="kw-panel kw-contributions" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Explore housing costs and affordability</summary>
      {open && <Calculator key={JSON.stringify(homes)} homes={homes} />}
    </details>
  );
}
