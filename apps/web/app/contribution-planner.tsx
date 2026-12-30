"use client";

import { FinancialPlanner } from "./financial-planner";
import { useState } from "react";
import {
  calculateHouseholdContributions,
  moneyFromDecimal,
  moneyFromMinor,
  sumMoney,
  type ContributionRule,
  type HouseholdPlan,
  type Money,
} from "@evolvaer/contracts";
import "./contribution-planner.css";

type Home = { name: string; rent?: number | null; bills?: number; perPerson?: boolean };
type Props = { plannerId?: string; homes: Home[]; weeklyLimit?: number; size?: number; guided?: boolean };
const identifier = (index: number) => "00000000-0000-4000-8000-" + String(index).padStart(12, "0");
const pounds = (money: Money) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(money.minorUnits / 100);
function parse(text: string) {
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)) throw Error("Enter amounts with up to two decimal places.");
  return moneyFromDecimal(text, "GBP", 2);
}
const methods = {
  equal: "Equal shares",
  percentage: "Percentages",
  fixed: "Fixed contributions",
  income: "Income proportions",
  room: "Individual room rents",
} as const;
type Method = keyof typeof methods;
type Entry = { value: string; fixed: boolean; personal: string; bill: string };
const blank = (): Entry => ({ value: "", fixed: false, personal: "", bill: "" });

function Scenario({ home, size = 2, weeklyLimit, guided }: Omit<Props, "homes"> & { home: Home }) {
  const [basis, setBasis] = useState(home.perPerson ? "person" : "");
  const [rent, setRent] = useState(String(home.rent ?? ""));
  const [bills, setBills] = useState(String(home.bills ?? ""));
  const [rows, setRows] = useState(() => Array.from({ length: Math.max(1, size) }, blank));
  const [method, setMethod] = useState<Method>("equal");
  const [billRule, setBillRule] = useState("equal");
  const [member, setMember] = useState<number | null>(null);
  const maxPeople = Math.max(20, size);
  function resizeHousehold(n: number) {
    if (member !== null && member >= n) setMember(null);
    setRows(Array.from({ length: n }, (_, i) => rows[i] ?? blank()));
    setBillRule("equal");
  }
  function update(i: number, patch: Partial<Entry>) {
    setRows(rows.map((row, j) => (i === j ? { ...row, ...patch } : row)));
  }
  function estimate() {
    if (!basis) return { error: "Choose whether these prices are for one person or the whole home." };
    if (!rent || !bills)
      return { error: "Enter rent and extra bills. Use 0 only if there is no additional charge." };
    try {
      const members = rows.map((_, i) => identifier(i + 1));
      const household = (value: string) =>
        moneyFromMinor(
          "GBP",
          BigInt(parse(value).minorUnits) * BigInt(basis === "person" ? members.length : 1),
        );
      const ratio = (field: "value" | "bill"): ContributionRule => ({
        kind: "percentage",
        shares: rows.map((row, i) => ({
          memberId: members[i],
          basisPoints: parse(row[field]).minorUnits,
        })),
      });
      const amounts = rows.map((row, i) => ({
        memberId: members[i],
        amount: method === "equal" || method === "percentage" ? parse("0") : parse(row.value),
      }));
      let rule: ContributionRule = { kind: "equal" };
      if (method === "percentage") rule = ratio("value");
      if (method === "fixed") rule = { kind: "fixed", shares: amounts };
      if (method === "income")
        rule = {
          kind: "income",
          fixed: amounts.filter((_, i) => rows[i].fixed),
          shares: amounts.flatMap((x, i) =>
            rows[i].fixed ? [] : [{ memberId: x.memberId, income: x.amount }],
          ),
        };
      const expenses: HouseholdPlan["expenses"] = [
        {
          id: identifier(101),
          category: "rent",
          amount: household(rent),
          ...(method === "room" ? { roomRents: amounts } : { rule }),
        },
        {
          id: identifier(102),
          category: "bills",
          amount: household(bills),
          rule:
            billRule === "percentage"
              ? ratio("bill")
              : billRule === "equal"
                ? { kind: "equal" }
                : { kind: "personal", memberId: billRule },
        },
      ];
      const personal = rows.map((row) => parse(row.personal || "0"));
      personal.forEach((amount, i) => {
        if (amount.minorUnits)
          expenses.push({
            id: identifier(i + 200),
            category: "personal",
            amount,
            rule: { kind: "personal", memberId: members[i] },
          });
      });
      const total = sumMoney(
        "GBP",
        expenses.map((e) => e.amount),
      )!;
      const result = calculateHouseholdContributions({ members, period: "week", total, expenses });
      const mine = result.contributions[0].amount.minorUnits - personal[0].minorUnits;
      const gap =
        weeklyLimit === undefined
          ? null
          : moneyFromDecimal(String(weeklyLimit), "GBP", 2).minorUnits - mine;
      return { result, gap, personal };
    } catch {
      return {
        error:
          "Check each amount. Percentages must total 100%, income needs a positive combined value, and fixed or room rents must add up to the household rent.",
      };
    }
  }
  const { result, error, gap, personal } = estimate();
  const scale = result ? Math.max(1, ...result.contributions.map(c => c.amount.minorUnits)) : 1;
  const who = (i: number) => (i === 0 ? "You" : "Person " + (i + 1));
  const valueLabel = (row: Entry) =>
    method === "percentage"
      ? "Rent share (%)"
      : method === "income" && !row.fixed
        ? "Monthly income (£)"
        : method === "room"
          ? "Weekly room rent (£)"
          : "Weekly rent contribution (£)";
  const paired = method === "percentage" && rows.length === 2;
  function splitRent(points: number) {
    setRows(rows.map((row, i) => ({
      ...row, value: String((i === 0 ? points : 10000 - points) / 100),
    })));
  }
  const percentages = paired ? rows.map(row =>
    /^\d{1,3}(?:\.\d{1,2})?$/.test(row.value) ? parse(row.value).minorUnits : NaN
  ) : [];
  const balanced = paired && percentages[0] + percentages[1] === 10000;
  const options = (
    <>
      <div className="kw-grid">
        <label>
          Share rent by
          <select
            value={method}
            onChange={(e) => {
              setMethod(e.target.value as Method);
              const value = e.target.value === "percentage" && rows.length === 2 ? "50" : "";
              setRows(rows.map((row) => ({ ...row, value, fixed: false })));
            }}
          >
            {Object.entries(methods).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label>
          Share bills by
          <select value={billRule} onChange={(e) => setBillRule(e.target.value)}>
            <option value="equal">Equal shares</option>
            <option value="percentage">Percentages</option>
            {rows.map((_, i) => (
              <option key={i} value={identifier(i + 1)}>
                {who(i)} only
              </option>
            ))}
          </select>
        </label>
      </div>
      {paired && <div className="rent-slider">
        {balanced && <>
          <div><b>You · {percentages[0] / 100}%</b><b>Person 2 · {percentages[1] / 100}%</b></div>
          <input type="range" min="0" max="100" step="0.01" aria-label="Your percentage of rent"
            aria-valuetext={percentages[0] / 100 + "%"} value={percentages[0] / 100}
            onChange={event => splitRent(Math.round(event.target.valueAsNumber * 100))} />
        </>}
        <div>{[40, 50, 60].map(value => (
          <button type="button" key={value} aria-pressed={balanced && percentages[0] === value * 100}
            onClick={() => splitRent(value * 100)}>{value} / {100 - value}</button>
        ))}</div>
      </div>}
      {method === "income" && (
        <p>
          Use the same monthly income basis for everyone who opts in. Anyone else can agree a fixed rent
          amount. The remaining rent is shared in proportion to income.
        </p>
      )}
      <div className="kw-grid">
        {rows.map((row, i) => (
          <fieldset key={i}>
            <legend>{who(i)}</legend>
            {method === "income" && (
              <label>
                Rent method
                <select
                  value={row.fixed ? "fixed" : "income"}
                  onChange={(e) => update(i, { fixed: e.target.value === "fixed", value: "" })}
                >
                  <option value="income">Income proportion</option>
                  <option value="fixed">Fixed without income</option>
                </select>
              </label>
            )}
            {method !== "equal" && (
              <label>
                {valueLabel(row)}
                <input
                  autoComplete="off"
                  inputMode="decimal"
                  value={row.value}
                  onChange={(e) => update(i, { value: e.target.value })}
                />
              </label>
            )}
            {billRule === "percentage" && (
              <label>
                Bill share (%)
                <input
                  inputMode="decimal"
                  autoComplete="off"
                  value={row.bill}
                  onChange={(e) => update(i, { bill: e.target.value })}
                />
              </label>
            )}
            <label>
              Personal weekly extra (£, optional)
              <input
                inputMode="decimal"
                autoComplete="off"
                value={row.personal}
                onChange={(e) => update(i, { personal: e.target.value })}
              />
            </label>
          </fieldset>
        ))}
      </div>
    </>
  );
  return (
    <>
      <div className="kw-grid">
        <label>
          Price basis
          <select value={basis} onChange={(e) => setBasis(e.target.value)}>
            <option value="">Choose a basis</option>
            <option value="person">Per person</option>
            <option value="household">Whole household</option>
          </select>
        </label>
        <div className="split-size">
          <span>People</span>
          <div>
            <button type="button" aria-label="Remove one person" disabled={rows.length === 1}
              onClick={() => resizeHousehold(rows.length - 1)}>−</button>
            <select aria-label="People" value={rows.length} onChange={e => resizeHousehold(Number(e.target.value))}>
              {Array.from({ length: maxPeople }, (_, i) => <option key={i}>{i + 1}</option>)}
            </select>
            <button type="button" aria-label="Add one person" disabled={rows.length >= maxPeople}
              onClick={() => resizeHousehold(rows.length + 1)}>+</button>
          </div>
        </div>
        <label>
          Weekly rent (£)
          <input
            inputMode="decimal"
            autoComplete="off"
            value={rent}
            onChange={(e) => setRent(e.target.value)}
          />
        </label>
        <label>
          Extra weekly bills (£)
          <input
            inputMode="decimal"
            autoComplete="off"
            value={bills}
            onChange={(e) => setBills(e.target.value)}
          />
        </label>
      </div>
      {guided ? (
        <details className="split-options">
          <summary>{method === "equal" && billRule === "equal" && !rows.some(row => row.personal)
            ? "Split equally · Customise shares or add extras"
            : "Custom split · Edit shares and extras"}</summary>
          <div className="kw-stack">{options}</div>
        </details>
      ) : options}
      <div className="split-view" role="group" aria-label="Weekly breakdown view">
        <button type="button" aria-pressed={member === null} onClick={() => setMember(null)}>Everyone</button>
        <button type="button" aria-pressed={member === 0} onClick={() => setMember(0)}>My share</button>
      </div>
      {rows.length > 1 && <label className="split-picker">
        View breakdown for
        <select value={member ?? ""} onChange={event => setMember(event.target.value === "" ? null : Number(event.target.value))}>
          <option value="">Everyone</option>
          {rows.map((_, i) => <option key={i} value={i}>{who(i)}</option>)}
        </select>
      </label>}
      <div role="status" className="kw-stack">
        {result ? (
          <>
            <div className="split-overview">
              <strong className="split-total">Household total · {pounds(result.total)} per week</strong>
              {result.total.minorUnits > 0 && <>
                <div className="split-distribution" aria-hidden="true">
                  {result.contributions.map(c => <span key={c.memberId}
                    style={{ width: (100 * c.amount.minorUnits / result.total.minorUnits) + "%" }} />)}
                </div>
                <span>Your share · {(100 * result.contributions[0].amount.minorUnits / result.total.minorUnits).toFixed(1)}%</span>
              </>}
            </div>
            <div className="split-cards">
              {result.contributions.map((c, i) => {
                if (member !== null && member !== i) return null;
                const percent = result.total.minorUnits > 0 ? 100 * c.amount.minorUnits / result.total.minorUnits : null;
                const share = (expense: number) =>
                  result.lines.find(line => line.expenseId === identifier(expense))
                    ?.shares.find(item => item.memberId === c.memberId)?.amount ?? moneyFromMinor("GBP", BigInt(0));
                const parts = [
                  { label: "Rent", amount: share(101) },
                  { label: "Bills", amount: share(102) },
                  ...(personal[i].minorUnits ? [{ label: "Extras", amount: personal[i] }] : []),
                ];
                return (
                  <div className="split-card" key={c.memberId} role="group" aria-label={who(i) + " weekly breakdown"}>
                    <div className="member-share">
                      {percent !== null && <div className="member-ring">
                        <svg aria-hidden="true" viewBox="0 0 64 64">
                          <circle cx="32" cy="32" r="28" />
                          <circle cx="32" cy="32" r="28" pathLength="100" strokeDasharray={`${percent} 100`} />
                        </svg>
                        <span>{Number(percent.toFixed(1))}%<span className="sr-only"> of household total</span></span>
                      </div>}
                      <strong>{who(i)} · {pounds(c.amount)} per week</strong>
                    </div>
                    <div className="split-meter" aria-hidden="true">
                      {parts.map(({ label, amount }) => (
                        <span key={label} style={{ width: (100 * amount.minorUnits / scale) + "%" }} />
                      ))}
                    </div>
                    <div className="split-key">
                      {parts.map(({ label, amount }) => (
                        <span key={label}>{label} {pounds(amount)}</span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {gap != null && (
              <p>
                Your housing share is{" "}
                {gap === 0
                  ? "on budget"
                  : pounds(moneyFromMinor("GBP", BigInt(Math.abs(gap)))) +
                    (gap > 0 ? " below" : " above") +
                    " your weekly limit"}
                . Personal extras are excluded from this check.
              </p>
            )}
          </>
        ) : (
          error
        )}
      </div>
    </>
  );
}

function PrivatePlan({ homes, weeklyLimit, size, guided }: Props) {
  const [index, setIndex] = useState(0);
  const home = homes[index] ?? homes[0];
  return (
    <div className="kw-stack">
      <p>
        Private estimate only. Closing or switching homes clears your entries. Changing the headcount resets bill sharing and drops removed entries.
      </p>
      <label>
        Home to split
        <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
          {homes.map((h, i) => (
            <option key={i} value={i}>
              {h.name}
            </option>
          ))}
        </select>
      </label>
      <Scenario guided={guided} key={index} home={home} weeklyLimit={weeklyLimit} size={size} />
    </div>
  );
}
export function ContributionPlanner(props: Props) {
  const [open, setOpen] = useState(false);
  if (!props.homes.length) return null;
  return (
    <>
    <FinancialPlanner homes={props.homes} />
    <details id={props.plannerId} className="kw-panel kw-contributions household-plan" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <rect width="40" height="40" rx="13" fill="#304ffe"/>
          <circle cx="26" cy="15" r="5" fill="#ffda51"/>
          <path d="M17 30a9 9 0 0 1 18 0Z" fill="#ffda51"/>
          <circle cx="15" cy="14" r="6" fill="white"/>
          <path d="M4 31a11 11 0 0 1 22 0Z" fill="white" stroke="#304ffe" strokeWidth="2"/>
        </svg>
        Plan household contributions
      </summary>
      {open && <PrivatePlan key={JSON.stringify(props.homes)} {...props} />}
    </details>
    </>
  );
}
