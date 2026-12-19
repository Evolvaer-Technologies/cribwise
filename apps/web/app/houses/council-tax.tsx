"use client";
import { useState } from "react";
import {
  councilTaxEstimate,
  councilTaxRules,
  councilTaxScenarios,
  decodeCouncilTax,
  type PassportFact,
  type TaxScenario,
} from "@evolvaer/contracts";

export function taxRecord(fact: PassportFact) {
  return fact.attribute === "council_tax" && fact.source === "official"
    ? decodeCouncilTax(fact.value)
    : null;
}
export function CouncilLinks() {
  return (
    <p className="pp-tax-links">
      <a href="https://www.gov.uk/council-tax-bands">Check the official band</a>
      {" · "}
      <a href="https://www.gov.uk/find-local-council">Confirm with your council</a>
    </p>
  );
}
const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const display = (value: number) => pounds.format(value / 100);
export function CouncilTax({ fact }: { fact: PassportFact }) {
  const [scenario, setScenario] = useState<TaxScenario>("unconfirmed");
  const data = taxRecord(fact);
  if (!data) return null;
  const estimate = councilTaxEstimate(data, { scenario });
  const blocked = fact.freshness !== "current" || ["disputed", "superseded"].includes(fact.verification);
  return (
    <div className="pp-tax">
      <strong>
        Band {data.band} · {data.authority}
      </strong>
      <p>
        {data.jurisdiction} · {data.year}–{data.year + 1} ·{" "}
        {data.precept === null
          ? "Local area unknown"
          : data.precept === "none"
            ? "No local precept"
            : data.precept}
      </p>
      {estimate.standard ? (
        <p>Standard annual charge {display(estimate.standard.minorUnits)}</p>
      ) : (
        <p>Applicable annual charge unavailable. Check the local area and effective dates.</p>
      )}
      {blocked ? (
        <p>Refresh or resolve this record before estimating household costs.</p>
      ) : (
        <>
          <label>
            Explore a household scenario
            <select
              value={scenario}
              onChange={(event) => setScenario(event.currentTarget.value as TaxScenario)}
            >
              {Object.entries(councilTaxScenarios).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div aria-live="polite">
            {estimate.annual && estimate.monthly ? (
              <strong>
                Separate cost {display(estimate.annual.minorUnits)} a year ·{" "}
                {display(estimate.monthly.minorUnits)} monthly equivalent
              </strong>
            ) : (
              <p>Separate cost unknown · {estimate.missing.join(" · ")}</p>
            )}
            {estimate.assumptions.slice(1).map((a) => (
              <p key={a}>{a}</p>
            ))}
          </div>
          <p className="kw-caption">
            Monthly figures divide the year by 12. Your council bill gives the actual instalments.
            Sharing a home alone does not determine who pays.
          </p>
        </>
      )}
      <details>
        <summary>Sources and effective dates</summary>
        {[data.bandRecord, data.charge].map(
          (r, i) =>
            r && (
              <p key={i}>
                {i ? "Charge" : "Band"} · {r.source} · {r.reference} ·{" "}
                {r.verification.replaceAll("_", " ")} · {r.from} until {r.until} (exclusive)
              </p>
            ),
        )}
      </details>
      <a href={councilTaxRules[data.jurisdiction].guidance}>Discount and disregard guidance</a>
      <CouncilLinks />
    </div>
  );
}
