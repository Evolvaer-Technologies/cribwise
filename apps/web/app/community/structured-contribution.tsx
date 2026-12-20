"use client";

import { useState } from "react";
import { structuredContribution, type StructuredContribution } from "../../lib/community";

type Props = {
  value?: StructuredContribution;
  onChange: (value?: StructuredContribution) => void;
};

export function StructuredContributionForm({ value, onChange }: Props) {
  const [category, setCategory] = useState<StructuredContribution["category"]>(
    value?.category ?? "Property viewing",
  );
  const [subject, setSubject] = useState(value?.subject ?? "");
  const [observationValue, setObservationValue] = useState(value?.value ?? "");
  const [unit, setUnit] = useState(value?.unit ?? "");
  const [relationship, setRelationship] = useState<NonNullable<StructuredContribution["sourceRelationship"]>>(
    value?.sourceRelationship ?? "unknown",
  );
  const [context, setContext] = useState(value?.context ?? "");
  const [billingPeriod, setBillingPeriod] = useState(value?.expense?.billingPeriod ?? "");
  const [householdSize, setHouseholdSize] = useState(value?.expense?.householdSize?.toString() ?? "");
  const [expenseScope, setExpenseScope] = useState<NonNullable<StructuredContribution["expense"]>["scope"]>(
    value?.expense?.scope ?? "unknown",
  );
  const [amountKind, setAmountKind] = useState<NonNullable<StructuredContribution["expense"]>["amountKind"]>(
    value?.expense?.amountKind ?? "actual",
  );
  const [viewingCondition, setViewingCondition] = useState<NonNullable<StructuredContribution["viewing"]>["condition"]>(
    value?.viewing?.condition ?? "observed",
  );
  const [correctionTarget, setCorrectionTarget] = useState(value?.correction?.target ?? "");
  const [correction, setCorrection] = useState(value?.correction?.correction ?? "");

  function confirm() {
    const payload: StructuredContribution = {
      category,
      subject: subject.trim() || null,
      value: observationValue.trim() || null,
      unit: unit.trim() || null,
      sourceRelationship: relationship,
      context: context.trim() || null,
    };
    if (category === "Household expense report") {
      payload.expense = {
        billingPeriod: billingPeriod.trim() || "Unknown",
        householdSize: householdSize ? Number(householdSize) : null,
        scope: expenseScope,
        amountKind,
      };
    }
    if (category === "Property viewing") payload.viewing = { condition: viewingCondition };
    if (category === "Property information correction") {
      payload.correction = {
        target: correctionTarget.trim() || "Unknown",
        correction: correction.trim() || "Unknown",
      };
    }
    onChange(structuredContribution.parse(payload));
  }

  return (
    <fieldset className="property-tagger structured-contribution">
      <legend>Structured observation <span>(optional)</span></legend>
      <label>
        Contribution type
        <select aria-label="Contribution type" value={category} onChange={(event) => setCategory(event.target.value as StructuredContribution["category"])}>
          <option>Property viewing</option>
          <option>Current resident experience</option>
          <option>Former resident experience</option>
          <option>Household expense report</option>
          <option>Neighbourhood experience</option>
          <option>Transport experience</option>
          <option>Property information correction</option>
        </select>
      </label>
      <label>Subject<input aria-label="Observation subject" value={subject} maxLength={200} onChange={(event) => setSubject(event.target.value)} /></label>
      <label>Value or result<input aria-label="Observation value" value={observationValue} maxLength={200} onChange={(event) => setObservationValue(event.target.value)} /></label>
      <label>Unit <span>(optional)</span><input aria-label="Observation unit" value={unit} maxLength={40} onChange={(event) => setUnit(event.target.value)} /></label>
      <label>
        Relationship
        <select aria-label="Source relationship" value={relationship} onChange={(event) => setRelationship(event.target.value as typeof relationship)}>
          <option value="current_resident">Current resident</option>
          <option value="former_resident">Former resident</option>
          <option value="recent_viewer">Recent viewer</option>
          <option value="agent_or_landlord">Agent or landlord</option>
          <option value="neighbour">Neighbour</option>
          <option value="other">Other</option>
          <option value="unknown">Unknown</option>
        </select>
      </label>
      {category === "Household expense report" && (
        <>
          <label>Billing period<input aria-label="Billing period" value={billingPeriod} maxLength={60} onChange={(event) => setBillingPeriod(event.target.value)} /></label>
          <label>Household size<input aria-label="Household size" type="number" min="1" max="20" value={householdSize} onChange={(event) => setHouseholdSize(event.target.value)} /></label>
          <label>Expense scope<select aria-label="Expense scope" value={expenseScope} onChange={(event) => setExpenseScope(event.target.value as typeof expenseScope)}>
            <option value="whole_household">Whole household</option><option value="individual">Individual</option><option value="room">Room</option><option value="unknown">Unknown</option>
          </select></label>
          <label>Amount type<select aria-label="Amount type" value={amountKind} onChange={(event) => setAmountKind(event.target.value as typeof amountKind)}>
            <option value="actual">Actual</option><option value="estimated">Estimated</option>
          </select></label>
        </>
      )}
      {category === "Property viewing" && (
        <label>Viewing evidence<select aria-label="Viewing evidence" value={viewingCondition} onChange={(event) => setViewingCondition(event.target.value as typeof viewingCondition)}>
          <option value="observed">Observed by me</option>
          <option value="landlord_supplied">Supplied by landlord</option>
          <option value="agent_supplied">Supplied by agent</option>
          <option value="unknown">Unknown</option>
        </select></label>
      )}
      {category === "Property information correction" && (
        <>
          <label>Information to correct<input aria-label="Correction target" value={correctionTarget} maxLength={200} onChange={(event) => setCorrectionTarget(event.target.value)} /></label>
          <label>Corrected information<textarea aria-label="Corrected information" value={correction} maxLength={600} onChange={(event) => setCorrection(event.target.value)} /></label>
        </>
      )}
      <label>Additional context<textarea aria-label="Additional contribution context" value={context} maxLength={600} onChange={(event) => setContext(event.target.value)} /></label>
      <p className="kw-caption">Eligible public observations may be reviewed and used to improve the Property Passport. Private and group submissions stay within applicable access controls. No identity document is required.</p>
      <div className="property-tag-actions">
        <button type="button" onClick={confirm}>{value ? "Update structured observation" : "Add structured observation"}</button>
        {value && <button type="button" onClick={() => onChange(undefined)}>Remove structured observation</button>}
      </div>
    </fieldset>
  );
}
