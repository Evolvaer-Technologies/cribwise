"use client";

import { useState, type FormEvent } from "react";
import {
  householdTypes,
  preferenceFields,
  validateHousingPreferences,
  type HardConstraint,
  type HousingProfile,
  type HouseholdType,
  type PreferenceField,
  type PreferenceValue,
  type WeightedPreference,
} from "../../lib/housing-preferences";
import { useHousingProfiles, type HousingProfileInput } from "../housing-profiles";

const templates: Record<HouseholdType, string> = {
  individual: "A private shortlist for one renter.",
  couple: "A shared shortlist for two people.",
  family: "Room for household needs and changing routines.",
  student: "Flexible areas and contract lengths for study.",
  professional: "Commute and schedule preferences for work.",
  shared_household: "A profile for people comparing homes together.",
  custom: "Start blank and shape this profile yourself.",
};

const emptyDraft = (): HousingProfileInput => ({
  name: "My housing profile",
  householdType: "individual",
  weeklyBudget: null,
  preferredAreas: [],
  hardConstraints: [],
  weightedPreferences: [],
  onboardingCompleted: false,
});

function readValue(field: PreferenceField, raw: string): PreferenceValue {
  const kind = preferenceFields[field].kind;
  return kind === "number" ? Number(raw) : kind === "boolean" ? raw === "true" : raw.trim();
}

function starterValue(field: PreferenceField) {
  const kind = preferenceFields[field].kind;
  if (kind === "number") return field === "weekly_rent" ? "150" : field === "contract_weeks" ? "44" : "2";
  if (kind === "boolean") return "true";
  return field === "area" ? "Manchester" : "Flat";
}

export function HousingProfileManager() {
  const { profiles, activeProfile, loading, error: storedError, selectProfile, createProfile, updateProfile, deleteProfile, setDefaultProfile } = useHousingProfiles();
  const [editing, setEditing] = useState<HousingProfile | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<HousingProfileInput>(emptyDraft);
  const [constraintField, setConstraintField] = useState<PreferenceField>("weekly_rent");
  const [constraintOperator, setConstraintOperator] = useState<HardConstraint["operator"]>("at_most");
  const [constraintValue, setConstraintValue] = useState("150");
  const [weightField, setWeightField] = useState<PreferenceField>("weekly_rent");
  const [weightValue, setWeightValue] = useState("150");
  const [weight, setWeight] = useState("3");
  const [direction, setDirection] = useState<WeightedPreference["direction"]>("prefer_less");
  const [source, setSource] = useState<WeightedPreference["source"]>("explicit");
  const [rangeMin, setRangeMin] = useState("");
  const [rangeMax, setRangeMax] = useState("");
  const [pendingDelete, setPendingDelete] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  function beginCreate() {
    setEditing(null);
    setDraft(emptyDraft());
    setCreating(true);
    setError("");
    setNotice("");
  }

  function beginEdit(profile: HousingProfile) {
    setEditing(profile);
    setDraft({
      name: profile.name,
      householdType: profile.householdType,
      weeklyBudget: profile.weeklyBudget,
      preferredAreas: profile.preferredAreas,
      hardConstraints: profile.hardConstraints,
      weightedPreferences: profile.weightedPreferences,
      onboardingCompleted: profile.onboardingCompleted,
    });
    setCreating(false);
    setError("");
    setNotice("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const budgetText = String(form.get("weeklyBudget") ?? "").trim();
    const weeklyBudget = budgetText ? Number(budgetText) : null;
    const areas = String(form.get("preferredAreas") ?? "").split(",").map(area => area.trim()).filter(Boolean);
    const validated = validateHousingPreferences(draft.hardConstraints, draft.weightedPreferences);
    if (!name || name.length > 80) return setError("Give this profile a name of 1–80 characters.");
    if (weeklyBudget !== null && (!Number.isInteger(weeklyBudget) || weeklyBudget < 80 || weeklyBudget > 500))
      return setError("Weekly budget must be a whole amount from £80 to £500, or left blank.");
    if (areas.length > 5 || areas.some(area => area.length > 80))
      return setError("Add up to five areas, each no longer than 80 characters.");
    if (!validated.ok) return setError(validated.errors.join(" "));

    const input: HousingProfileInput = {
      ...draft,
      name,
      weeklyBudget,
      preferredAreas: [...new Set(areas)],
      hardConstraints: validated.hardConstraints,
      weightedPreferences: validated.weightedPreferences,
    };
    setBusy(true);
    setError("");
    try {
      if (editing) await updateProfile(editing, input);
      else await createProfile(input);
      setEditing(null);
      setCreating(false);
      setNotice("Housing profile saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this housing profile.");
    } finally {
      setBusy(false);
    }
  }

  async function skipOnboarding() {
    const input = { ...draft, onboardingCompleted: true };
    setBusy(true);
    setError("");
    try {
      if (editing) await updateProfile(editing, input);
      else await createProfile(input);
      setEditing(null);
      setCreating(false);
      setNotice("Saved. You can add preferences whenever you like.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this housing profile.");
    } finally {
      setBusy(false);
    }
  }

  function addConstraint() {
    const value = readValue(constraintField, constraintValue);
    const next = [...draft.hardConstraints, {
      id: crypto.randomUUID(),
      field: constraintField,
      operator: constraintOperator,
      value,
    }];
    const validated = validateHousingPreferences(next, draft.weightedPreferences);
    if (!validated.ok) return setError(validated.errors.join(" "));
    setDraft({ ...draft, hardConstraints: validated.hardConstraints });
    setError("");
  }

  function addWeightedPreference() {
    const desiredValue = readValue(weightField, weightValue);
    const preference: WeightedPreference = {
      id: crypto.randomUUID(),
      field: weightField,
      desiredValue,
      weight: Number(weight),
      direction,
      source,
      ...(rangeMin !== "" && rangeMax !== ""
        ? { acceptableRange: { min: Number(rangeMin), max: Number(rangeMax) } }
        : {}),
    };
    const next = [...draft.weightedPreferences, preference];
    const validated = validateHousingPreferences(draft.hardConstraints, next);
    if (!validated.ok) return setError(validated.errors.join(" "));
    setDraft({ ...draft, weightedPreferences: validated.weightedPreferences });
    setError("");
  }

  async function removeProfile(profile: HousingProfile) {
    setBusy(true);
    setError("");
    try {
      await deleteProfile(profile);
      setPendingDelete("");
      setNotice("Housing profile deleted.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete this housing profile.");
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault(profile: HousingProfile) {
    setBusy(true);
    setError("");
    try {
      await setDefaultProfile(profile);
      setNotice(`${profile.name} is now your default profile.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the default profile.");
    } finally {
      setBusy(false);
    }
  }

  const formOpen = creating || editing !== null;
  const chosenField = preferenceFields[constraintField];
  const chosenWeightField = preferenceFields[weightField];

  return <section className="housing-profiles" aria-labelledby="housing-profiles-title">
    <div className="housing-profiles-heading">
      <div>
        <p className="cw-kicker">Private to your account</p>
        <h2 id="housing-profiles-title">Housing profiles</h2>
        <p>Keep separate, optional preferences for different household plans. They are never shared with a group.</p>
      </div>
      <button className="cw-pill blue" disabled={loading || busy} onClick={beginCreate}>+ Add profile</button>
    </div>
    {loading && <p role="status">Loading housing profiles…</p>}
    {(storedError || error) && <p role="alert">{error || storedError}</p>}
    {notice && <p role="status">{notice}</p>}
    {!loading && profiles.length === 0 && <p>No housing profiles yet. Create one when you’re ready.</p>}
    <div className="housing-profile-list">
      {profiles.map(profile => <article key={profile.id} className="housing-profile-card" data-active={activeProfile?.id === profile.id}>
        <div className="housing-profile-card-title">
          <div>
            <h3>{profile.name}</h3>
            <p>{profile.householdType.replaceAll("_", " ")}{profile.isDefault ? " · Default" : ""}</p>
          </div>
          <button type="button" aria-pressed={activeProfile?.id === profile.id}
            onClick={() => selectProfile(profile.id)}>{activeProfile?.id === profile.id ? "Selected" : "Use profile"}</button>
        </div>
        {profile.weeklyBudget !== null && <p>Weekly budget: £{profile.weeklyBudget}</p>}
        {profile.preferredAreas.length > 0 && <p>Areas: {profile.preferredAreas.join(", ")}</p>}
        <ul className="housing-profile-facts">
          {profile.hardConstraints.map(item => <li key={item.id}>
            Must: {preferenceFields[item.field].label} {item.operator.replaceAll("_", " ")} {String(item.value)}
          </li>)}
          {profile.weightedPreferences.map(item => <li key={item.id}>
            Prefer: {preferenceFields[item.field].label} · weight {item.weight} · {item.source}
          </li>)}
        </ul>
        <div className="housing-profile-actions">
          <button type="button" onClick={() => beginEdit(profile)}>Edit</button>
          {!profile.isDefault && <button type="button" disabled={busy} onClick={() => void makeDefault(profile)}>Make default</button>}
          {pendingDelete === profile.id
            ? <><span>Delete this profile?</span>
              <button type="button" disabled={busy} onClick={() => void removeProfile(profile)}>Confirm delete</button>
              <button type="button" onClick={() => setPendingDelete("")}>Keep profile</button></>
            : <button type="button" disabled={busy} onClick={() => setPendingDelete(profile.id)}>Delete</button>}
        </div>
      </article>)}
    </div>
    {formOpen && <form className="housing-profile-editor" onSubmit={save} aria-busy={busy}>
      <h3>{editing ? "Edit housing profile" : "Create housing profile"}</h3>
      <label>Profile name
        <input name="name" required maxLength={80} defaultValue={draft.name} />
      </label>
      <label>Household type
        <select value={draft.householdType} onChange={event => setDraft({ ...draft, householdType: event.target.value as HouseholdType })}>
          {householdTypes.map(type => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}
        </select>
      </label>
      <p>{templates[draft.householdType]} Starter profiles are editable; adding preferences is optional.</p>
      <label>Weekly budget per person (£, optional)
        <input name="weeklyBudget" type="number" min={80} max={500} step={1} defaultValue={draft.weeklyBudget ?? ""} />
      </label>
      <label>Preferred areas (comma-separated, optional)
        <input name="preferredAreas" maxLength={420} defaultValue={draft.preferredAreas.join(", ")} />
      </label>

      <fieldset>
        <legend>Hard constraints · mandatory</legend>
        <p>A missing property fact stays unknown; it is not treated as a match.</p>
        <div className="housing-preference-builder">
          <label>Requirement
            <select value={constraintField} onChange={event => {
              const field = event.target.value as PreferenceField;
              setConstraintField(field);
              setConstraintValue(starterValue(field));
              if (preferenceFields[field].kind !== "number") setConstraintOperator("equals");
            }}>
              {Object.entries(preferenceFields).map(([field, item]) => <option key={field} value={field}>{item.label}</option>)}
            </select>
          </label>
          <label>Condition
            <select value={constraintOperator} onChange={event => setConstraintOperator(event.target.value as HardConstraint["operator"])}>
              <option value="equals">must equal</option>
              {chosenField.kind === "number" && <>
                <option value="at_least">at least</option>
                <option value="at_most">at most</option>
              </>}
            </select>
          </label>
          <label>Value
            {chosenField.kind === "boolean"
              ? <select value={constraintValue} onChange={event => setConstraintValue(event.target.value)}>
                  <option value="true">Yes</option><option value="false">No</option>
                </select>
              : <input type={chosenField.kind === "number" ? "number" : "text"} min={chosenField.kind === "number" ? 0 : undefined}
                  value={constraintValue} onChange={event => setConstraintValue(event.target.value)} />}
          </label>
          <button type="button" onClick={addConstraint}>Add requirement</button>
        </div>
        <ul>{draft.hardConstraints.map(item => <li key={item.id}>
          {preferenceFields[item.field].label} {item.operator.replaceAll("_", " ")} {String(item.value)}
          <button type="button" aria-label={`Remove ${preferenceFields[item.field].label} requirement`}
            onClick={() => setDraft({ ...draft, hardConstraints: draft.hardConstraints.filter(row => row.id !== item.id) })}>Remove</button>
        </li>)}</ul>
      </fieldset>

      <fieldset>
        <legend>Weighted preferences · optional</legend>
        <div className="housing-preference-builder">
          <label>Preference
            <select value={weightField} onChange={event => {
              const field = event.target.value as PreferenceField;
              setWeightField(field);
              setWeightValue(starterValue(field));
              setRangeMin("");
              setRangeMax("");
              if (preferenceFields[field].kind !== "number") setDirection("match");
            }}>
              {Object.entries(preferenceFields).map(([field, item]) => <option key={field} value={field}>{item.label}</option>)}
            </select>
          </label>
          <label>Desired value
            {chosenWeightField.kind === "boolean"
              ? <select value={weightValue} onChange={event => setWeightValue(event.target.value)}>
                  <option value="true">Yes</option><option value="false">No</option>
                </select>
              : <input type={chosenWeightField.kind === "number" ? "number" : "text"} min={chosenWeightField.kind === "number" ? 0 : undefined}
                  value={weightValue} onChange={event => setWeightValue(event.target.value)} />}
          </label>
          <label>Direction
            <select value={direction} onChange={event => setDirection(event.target.value as WeightedPreference["direction"])}>
              <option value="match">Match this value</option>
              {chosenWeightField.kind === "number" && <>
                <option value="prefer_more">More is better</option>
                <option value="prefer_less">Less is better</option>
              </>}
            </select>
          </label>
          <label>Importance (1–5)
            <select value={weight} onChange={event => setWeight(event.target.value)}>
              {[1, 2, 3, 4, 5].map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          {chosenWeightField.kind === "number" && <div className="housing-range-fields">
            <label>Acceptable minimum<input aria-label="Acceptable minimum" type="number" min={0} value={rangeMin} onChange={event => setRangeMin(event.target.value)} /></label>
            <label>Acceptable maximum<input aria-label="Acceptable maximum" type="number" min={0} value={rangeMax} onChange={event => setRangeMax(event.target.value)} /></label>
          </div>}
          <label>Source
            <select value={source} onChange={event => setSource(event.target.value as WeightedPreference["source"])}>
              <option value="explicit">I chose this</option>
              <option value="inferred">Inferred suggestion</option>
            </select>
          </label>
          <button type="button" onClick={addWeightedPreference}>Add preference</button>
        </div>
        <ul>{draft.weightedPreferences.map(item => <li key={item.id}>
          {preferenceFields[item.field].label}: {String(item.desiredValue)} · weight {item.weight} · {item.source}
          <button type="button" aria-label={`Remove ${preferenceFields[item.field].label} preference`}
            onClick={() => setDraft({ ...draft, weightedPreferences: draft.weightedPreferences.filter(row => row.id !== item.id) })}>Remove</button>
        </li>)}</ul>
      </fieldset>

      <label className="housing-onboarding-complete">
        <input type="checkbox" checked={draft.onboardingCompleted}
          onChange={event => setDraft({ ...draft, onboardingCompleted: event.target.checked })} />
        Mark optional preference setup complete
      </label>
      <div className="housing-profile-actions">
        <button className="cw-pill blue" disabled={busy}>Save profile</button>
        <button type="button" disabled={busy} onClick={() => void skipOnboarding()}>Skip setup for now</button>
        <button type="button" disabled={busy} onClick={() => { setEditing(null); setCreating(false); }}>Cancel</button>
      </div>
    </form>}
  </section>;
}
