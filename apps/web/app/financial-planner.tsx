"use client";
import { useState } from "react";
import {
  financialInsights,
  personalAffordability,
  moneyFromDecimal,
  type FinancialOption,
  type Money,
} from "@evolvaer/contracts";
import "./contribution-planner.css";

type Home = { name: string; rent?: number | null; bills?: number; perPerson?: boolean };
const fields = {
  rent: "Weekly rent",
  bills: "Weekly extra bills",
  other: "Other monthly housing costs",
  share: "Your monthly share (optional override)",
  income: "Monthly take-home income",
  commitments: "Monthly commitments",
  goal: "Monthly savings goal",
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
          <p>
            Remaining after savings · {a.remaining ? format(a.remaining.minorUnits) : "Incomplete"}
            <br />
            Housing share of take-home pay ·{" "}
            {a.housingBasisPoints === null
              ? "Unavailable"
              : (a.housingBasisPoints / 100).toFixed(2) + "%"}
          </p>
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
      <p>
        Private to this tab. Closing this panel clears your entries. Use the same basis for all housing
        costs. Enter 0 only for confirmed zero amounts.
      </p>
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
      <p>
        Enter your share if you split the whole cost. Otherwise the full amount is charged to you.
        Complete another home on the same basis to compare estimates.
      </p>
      {(Object.keys(fields) as Field[]).map((field) => (
        <label key={field}>
          {fields[field]} (£)
          <input
            autoComplete="off"
            inputMode="decimal"
            value={row[field]}
            onChange={(e) => update(field, e.target.value)}
          />
        </label>
      ))}
      <div role="status">{result()}</div>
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
