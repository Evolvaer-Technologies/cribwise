"use client";

import { useState } from "react";
import {
  convertPeriod,
  formatExplanationPounds,
  moneyFromDecimal,
  moneyFromMinor,
} from "@evolvaer/contracts";

type Inputs = {
  priority: string;
  household: string;
  days: string;
  fare: string;
  limit: string;
};
const blank: Inputs = { priority: "", household: "", days: "", fare: "", limit: "" };
const money = (value: string) =>
  /^\d{1,6}(\.\d{1,2})?$/.test(value) ? moneyFromDecimal(value, "GBP", 2) : null;

export function personalAdvice(input: Inputs, weekly: number[]) {
  const advice: string[] = [];
  if (input.priority === "stable")
    advice.push("For predictable costs, check which bills are capped and how extra usage is charged.");
  if (input.priority === "flexible")
    advice.push("For flexibility, ask what happens if you move before the end of the contract.");
  if (input.household === "shared")
    advice.push(
      "Check whether the figure is per room, per person or for everyone before splitting costs.",
    );
  if (input.household === "alone")
    advice.push("If you live alone, allow for the full standing charges on your bills.");
  if (input.household === "family")
    advice.push(
      "Check bedroom space and whether the daily journeys work for everyone in your household.",
    );
  if (input.limit) {
    const limit = money(input.limit);
    if (!limit)
      advice.push("Enter a non-negative housing limit with up to six digits and two decimal places.");
    else {
      const fits = weekly.filter(
        (value) => moneyFromDecimal(String(value), "GBP", 2).minorUnits <= limit.minorUnits,
      );
      advice.push(
        weekly.length
          ? `${fits.length} of ${weekly.length} weekly rent and bills totals fit your ${formatExplanationPounds(limit)} limit. Travel is separate.`
          : `Compare rent and bills with your ${formatExplanationPounds(limit)} weekly housing limit (about ${formatExplanationPounds(convertPeriod(limit, "week", "month"))} per month). Travel is separate.`,
      );
    }
  }
  if (input.days || input.fare) {
    const fare = money(input.fare);
    if (!/^[0-7]$/.test(input.days)) advice.push("Enter a number of commuting days from 0 to 7.");
    else if (input.days === "0")
      advice.push("You have no regular commuting days. Check occasional trips separately.");
    else if (!fare)
      advice.push("Enter a return fare to estimate weekly travel. Missing fares are unknown.");
    else {
      const travel = moneyFromMinor("GBP", BigInt(input.days) * BigInt(fare.minorUnits));
      advice.push(
        `At ${formatExplanationPounds(fare)} per return trip on ${input.days} days, travel would cost ${formatExplanationPounds(travel)} per week. Check whether a pass costs less.`,
      );
    }
  }
  return advice;
}

export function Personalise({ weekly = [] }: { weekly?: number[] }) {
  const [input, set] = useState(blank);
  function field(key: keyof Inputs) {
    return {
      value: input[key],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        set({ ...input, [key]: event.target.value }),
    };
  }
  const advice = personalAdvice(input, weekly);
  return (
    <details className="kw-help">
      <summary>Personalise this explanation (optional)</summary>
      <div className="kw-stack">
        <p>These details stay on this page. Leave any field blank for general guidance.</p>
        <label>
          Priority{" "}
          <select {...field("priority")}>
            <option value="">No preference</option>
            <option value="stable">Predictable costs</option>
            <option value="flexible">Flexibility</option>
          </select>
        </label>
        <label>
          Household{" "}
          <select {...field("household")}>
            <option value="">Skip</option>
            <option value="shared">Sharing</option>
            <option value="alone">Living alone</option>
            <option value="family">Family</option>
          </select>
        </label>
        <label>
          Weekly housing limit (£){" "}
          <input autoComplete="off" inputMode="decimal" maxLength={9} {...field("limit")} />
        </label>
        <label>
          Commuting days per week{" "}
          <input autoComplete="off" inputMode="numeric" maxLength={2} {...field("days")} />
        </label>
        <label>
          Cost per return trip (£){" "}
          <input autoComplete="off" inputMode="decimal" maxLength={9} {...field("fare")} />
        </label>
        <div aria-live="polite">
          {advice.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <button className="kw-action" type="button" onClick={() => set(blank)}>
          Clear personal details
        </button>
      </div>
    </details>
  );
}
