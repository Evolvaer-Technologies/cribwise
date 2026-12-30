"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  householdTypes,
  emptyFinancialPreferences,
  preferenceFields,
  validateHousingPreferences,
  type DestinationPreference,
  type FinancialPreferences,
  type HardConstraint,
  type HousingProfile,
  type HouseholdType,
  type PreferenceField,
  type PreferenceValue,
  type WeightedPreference,
} from "../../lib/housing-preferences";
import { useHousingProfiles, type HousingProfileInput } from "../housing-profiles";
import { supabase } from "../../lib/supabase-browser";
import { suggestHousingPreferences, type HousingFeedbackEvent } from "../../lib/housing-intelligence";
import { recordHousingFeedback } from "../../lib/housing-feedback";
import { useAccount } from "../account-session";
import { ContextualAssistant } from "../intelligence/contextual-assistant";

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
  destinationPreferences: [],
  financialPreferences: emptyFinancialPreferences,
  recommendationsEnabled: true,
  feedbackProcessingAllowed: false,
  onboardingCompleted: false,
});

function moneyInput(minor: number | null) {
  return minor === null ? "" : (minor / 100).toFixed(2);
}

function moneyMinor(raw: FormDataEntryValue | null): number | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return Number.NaN;
  return Math.round(Number(value) * 100);
}

type LocationOption = {
  id: string;
  label: string;
  precision: string;
};

function feedbackRows(value: unknown): HousingFeedbackEvent[] {
  if (!Array.isArray(value)) throw new Error("Saved preference activity is invalid.");
  return value.flatMap(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    if (!["shortlist_add", "recommendation_rejection", "recommendation_usefulness",
      "suggestion_accept", "suggestion_dismiss"].includes(String(row.event_type))) return [];
    return [{
      eventType: row.event_type as HousingFeedbackEvent["eventType"],
      listingId: typeof row.subject_listing_id === "string" ? row.subject_listing_id : null,
      reason: typeof row.reason === "string" ? row.reason as HousingFeedbackEvent["reason"] : null,
      observedWeeklyRentMinor: typeof row.observed_weekly_rent_minor === "number"
        ? row.observed_weekly_rent_minor : null,
      observedArea: typeof row.observed_area === "string" ? row.observed_area : null,
      useful: typeof row.useful === "boolean" ? row.useful : null,
      suggestionKey: typeof row.suggestion_key === "string" ? row.suggestion_key : null,
    }];
  });
}

function parseLocationOptions(value: unknown): LocationOption[] {
  if (!Array.isArray(value)) throw new Error("Location search returned an invalid response.");
  return value.flatMap(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.label !== "string" ||
        typeof row.precision !== "string" || !/^[0-9a-f-]{36}$/i.test(row.id)) return [];
    return [{ id: row.id, label: row.label, precision: row.precision }];
  });
}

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
  const { profile: accountProfile } = useAccount();
  const { profiles, activeProfile, loading, error: storedError, selectProfile, createProfile, updateProfile, resetProfile, deleteProfile, setDefaultProfile } = useHousingProfiles();
  const [editing, setEditing] = useState<HousingProfile | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<HousingProfileInput>(emptyDraft);
  const [locationQuery, setLocationQuery] = useState("");
  const [locationOptions, setLocationOptions] = useState<LocationOption[]>([]);
  const [locationBusy, setLocationBusy] = useState(false);
  const [destinationKind, setDestinationKind] = useState<DestinationPreference["kind"]>("work");
  const [destinationDays, setDestinationDays] = useState([1, 2, 3, 4, 5]);
  const [arrivalBy, setArrivalBy] = useState("09:00");
  const [departureAfter, setDepartureAfter] = useState("17:00");
  const [weeksPerYear, setWeeksPerYear] = useState("52");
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
  const [feedbackEvents, setFeedbackEvents] = useState<HousingFeedbackEvent[]>([]);

  useEffect(() => {
    let current = true;
    async function loadFeedback() {
      if (!activeProfile?.feedbackProcessingAllowed || !accountProfile?.userId || !supabase) {
        setFeedbackEvents([]);
        return;
      }
      const { data, error: loadError } = await supabase.from("cribwise_housing_feedback_events")
        .select("event_type,subject_listing_id,reason,observed_weekly_rent_minor,observed_area,useful,suggestion_key")
        .eq("profile_id", activeProfile.id).order("created_at", { ascending: false }).limit(200);
      if (loadError) {
        if (current) setError("Could not load private preference activity.");
        return;
      }
      try {
        const parsed = feedbackRows(data);
        if (current) setFeedbackEvents(parsed);
      } catch {
        if (current) setError("Saved preference activity could not be read.");
      }
    }
    void loadFeedback();
    return () => { current = false; };
  }, [activeProfile, accountProfile?.userId]);

  async function searchLocations() {
    const search = locationQuery.trim();
    if (!search || locationBusy) return;
    if (!supabase) {
      setError("Canonical location search is unavailable in this preview.");
      return;
    }
    setLocationBusy(true);
    setError("");
    try {
      const { data, error: searchError } = await supabase.rpc("cribwise_community_read", {
        p_query: { tab: "AreaDiscovery", search },
      });
      if (searchError) throw searchError;
      const options = parseLocationOptions(data);
      setLocationOptions(options);
      if (!options.length) setNotice("No canonical locations matched. Try a broader area name.");
    } catch {
      setError("Could not search canonical locations. Try again.");
    } finally {
      setLocationBusy(false);
    }
  }

  function addDestination(location: LocationOption) {
    const weeks = Number(weeksPerYear);
    if (!destinationDays.length || destinationDays.length > 7 || !Number.isInteger(weeks) ||
        weeks < 1 || weeks > 52 || arrivalBy === departureAfter) {
      setError("Check destination days, times and weeks per year.");
      return;
    }
    const overnight = departureAfter < arrivalBy;
    const next: DestinationPreference = {
      id: crypto.randomUUID(),
      locationId: location.id,
      locationLabel: location.label,
      locationPrecision: location.precision,
      kind: destinationKind,
      daysOfWeek: [...destinationDays].sort((a, b) => a - b),
      weeksPerYear: weeks,
      arrivalBy,
      departureAfter,
      overnight,
    };
    if (draft.destinationPreferences.length >= 8) {
      setError("Add no more than eight regular destinations.");
      return;
    }
    setDraft({ ...draft, destinationPreferences: [...draft.destinationPreferences, next] });
    setLocationOptions([]);
    setLocationQuery("");
    setError("");
  }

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
      destinationPreferences: profile.destinationPreferences,
      financialPreferences: profile.financialPreferences,
      recommendationsEnabled: profile.recommendationsEnabled,
      feedbackProcessingAllowed: profile.feedbackProcessingAllowed,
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
    const financialPreferences: FinancialPreferences = {
      maximumMonthlyExpenditureMinor: moneyMinor(form.get("maximumMonthlyExpenditure")),
      upfrontAffordabilityMinor: moneyMinor(form.get("upfrontAffordability")),
      monthlyContributionMinor: moneyMinor(form.get("monthlyContribution")),
      monthlyBufferMinor: moneyMinor(form.get("monthlyBuffer")),
    };
    const validated = validateHousingPreferences(draft.hardConstraints, draft.weightedPreferences);
    if (!name || name.length > 80) return setError("Give this profile a name of 1–80 characters.");
    if (weeklyBudget !== null && (!Number.isInteger(weeklyBudget) || weeklyBudget < 80 || weeklyBudget > 500))
      return setError("Weekly budget must be a whole amount from £80 to £500, or left blank.");
    if (areas.length > 5 || areas.some(area => area.length > 80))
      return setError("Add up to five areas, each no longer than 80 characters.");
    if (Object.values(financialPreferences).some(value => value !== null &&
        (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000_000)) ||
        (financialPreferences.maximumMonthlyExpenditureMinor !== null &&
          financialPreferences.monthlyBufferMinor !== null &&
          financialPreferences.monthlyBufferMinor > financialPreferences.maximumMonthlyExpenditureMinor))
      return setError("Check monthly expenditure, upfront affordability, contribution and buffer amounts.");
    if (!validated.ok) return setError(validated.errors.join(" "));

    const input: HousingProfileInput = {
      ...draft,
      name,
      weeklyBudget,
      preferredAreas: [...new Set(areas)],
      hardConstraints: validated.hardConstraints,
      weightedPreferences: validated.weightedPreferences,
      financialPreferences,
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

  async function resetPreferences(profile: HousingProfile) {
    if (!window.confirm(`Reset preferences and private feedback for ${profile.name}?`)) return;
    setBusy(true);
    setError("");
    try {
      await resetProfile(profile);
      setFeedbackEvents([]);
      setNotice("Preferences and private feedback reset.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset this profile.");
    } finally {
      setBusy(false);
    }
  }

  async function exportProfile(profile: HousingProfile) {
    setError("");
    try {
      const bundle: Record<string, unknown> = { profile };
      if (accountProfile?.userId && supabase) {
        const [events, versions] = await Promise.all([
          supabase.from("cribwise_housing_feedback_events").select("*").eq("profile_id", profile.id),
          supabase.from("cribwise_housing_profile_versions").select("version,configuration,created_at")
            .eq("profile_id", profile.id).order("version", { ascending: true }),
        ]);
        if (events.error) throw events.error;
        if (versions.error) throw versions.error;
        bundle.feedbackEvents = events.data;
        bundle.versions = versions.data;
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `housing-profile-${profile.id}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setNotice("A private copy of this profile was downloaded.");
    } catch {
      setError("Could not export this profile and its private history.");
    }
  }

  async function applySuggestion(suggestion: ReturnType<typeof suggestHousingPreferences>[number]) {
    if (!activeProfile || busy) return;
    if (!window.confirm(`${suggestion.explanation} Add this as an optional preference? It will not become a requirement.`))
      return;
    setBusy(true);
    setError("");
    try {
      const updated = await updateProfile(activeProfile, {
        name: activeProfile.name,
        householdType: activeProfile.householdType,
        weeklyBudget: activeProfile.weeklyBudget,
        preferredAreas: activeProfile.preferredAreas,
        hardConstraints: activeProfile.hardConstraints,
        weightedPreferences: [...activeProfile.weightedPreferences, suggestion.preference],
        destinationPreferences: activeProfile.destinationPreferences,
        financialPreferences: activeProfile.financialPreferences,
        recommendationsEnabled: activeProfile.recommendationsEnabled,
        feedbackProcessingAllowed: activeProfile.feedbackProcessingAllowed,
        onboardingCompleted: activeProfile.onboardingCompleted,
      });
      await recordHousingFeedback(accountProfile?.userId ?? null, updated, {
        eventType: "suggestion_accept",
        listingId: null,
        reason: null,
        observedWeeklyRentMinor: null,
        observedArea: null,
        useful: null,
        suggestionKey: suggestion.key,
      });
      setFeedbackEvents(previous => [{
        eventType: "suggestion_accept",
        listingId: null,
        reason: null,
        observedWeeklyRentMinor: null,
        observedArea: null,
        useful: null,
        suggestionKey: suggestion.key,
      }, ...previous]);
      setNotice("Preference suggestion added. Review it in your profile.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not apply this preference suggestion.");
    } finally {
      setBusy(false);
    }
  }

  async function dismissSuggestion(key: string) {
    if (!activeProfile || busy) return;
    setBusy(true);
    try {
      await recordHousingFeedback(accountProfile?.userId ?? null, activeProfile, {
        eventType: "suggestion_dismiss",
        listingId: null,
        reason: null,
        observedWeeklyRentMinor: null,
        observedArea: null,
        useful: null,
        suggestionKey: key,
      });
      setFeedbackEvents(previous => [{
        eventType: "suggestion_dismiss",
        listingId: null,
        reason: null,
        observedWeeklyRentMinor: null,
        observedArea: null,
        useful: null,
        suggestionKey: key,
      }, ...previous]);
    } catch {
      setError("Could not dismiss this suggestion.");
    } finally {
      setBusy(false);
    }
  }

  async function changeActiveProfile(
    patch: Partial<Pick<HousingProfileInput, "recommendationsEnabled" | "feedbackProcessingAllowed">>,
  ) {
    if (!activeProfile || busy) return;
    setBusy(true);
    setError("");
    try {
      await updateProfile(activeProfile, {
        name: activeProfile.name,
        householdType: activeProfile.householdType,
        weeklyBudget: activeProfile.weeklyBudget,
        preferredAreas: activeProfile.preferredAreas,
        hardConstraints: activeProfile.hardConstraints,
        weightedPreferences: activeProfile.weightedPreferences,
        destinationPreferences: activeProfile.destinationPreferences,
        financialPreferences: activeProfile.financialPreferences,
        recommendationsEnabled: patch.recommendationsEnabled ?? activeProfile.recommendationsEnabled,
        feedbackProcessingAllowed: patch.feedbackProcessingAllowed ?? activeProfile.feedbackProcessingAllowed,
        onboardingCompleted: activeProfile.onboardingCompleted,
      });
      if (patch.feedbackProcessingAllowed === false) setFeedbackEvents([]);
      setNotice("Profile privacy settings saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update profile controls.");
    } finally {
      setBusy(false);
    }
  }

  const formOpen = creating || editing !== null;
  const editorTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (formOpen) editorTitle.current?.focus();
  }, [formOpen, editing]);
  const chosenField = preferenceFields[constraintField];
  const chosenWeightField = preferenceFields[weightField];
  const suggestions = activeProfile?.feedbackProcessingAllowed
    ? suggestHousingPreferences(feedbackEvents, activeProfile.weightedPreferences)
      .filter(suggestion => !feedbackEvents.some(event =>
        event.suggestionKey === suggestion.key && ["suggestion_accept", "suggestion_dismiss"].includes(event.eventType)))
    : [];

  return <><section className="housing-profiles" aria-labelledby="housing-profiles-title">
    <div className="housing-profiles-heading">
      <div>
        <p className="cw-kicker">{accountProfile?.userId ? "Private to your account" : "This visit only"}</p>
        <h2 id="housing-profiles-title">Housing profiles</h2>
        <p>Private plans for different households. Never shared with groups.</p>
      </div>
      <button className="cw-pill blue" disabled={loading || busy} onClick={beginCreate}>+ Add profile</button>
    </div>
    {loading && <p role="status">Loading housing profiles…</p>}
    {!formOpen && (storedError || error) && <p role="alert">{error || storedError}</p>}
    {notice && <p role="status">{notice}</p>}
    {activeProfile && <section className="housing-preference-dashboard" aria-labelledby="preference-dashboard-title">
      <h3 id="preference-dashboard-title" tabIndex={-1}>{activeProfile.name} · version {activeProfile.version}</h3>
      <div className="housing-stats">
        <span><b>{activeProfile.hardConstraints.length}</b>Must-haves</span>
        <span><b>{activeProfile.weightedPreferences.length}</b>Preferences</span>
        <span><b>{activeProfile.destinationPreferences.length}</b>Destinations</span>
      </div>
      <details>
        <summary>How matching works</summary>
        <p>Only confirmed conflicts rule homes out. Missing facts stay unknown. Preferences affect match scores. Schedules feed the private commute planner. Financial limits need complete True Cost inputs.</p>
      </details>
      <div className="housing-profile-actions">
        <button type="button" disabled={busy} onClick={() => void changeActiveProfile({
          recommendationsEnabled: !activeProfile.recommendationsEnabled,
        })}>{activeProfile.recommendationsEnabled ? "Pause recommendations" : "Enable recommendations"}</button>
        <button type="button" disabled={busy} onClick={() => void changeActiveProfile({
          feedbackProcessingAllowed: !activeProfile.feedbackProcessingAllowed,
        })}>{activeProfile.feedbackProcessingAllowed ? "Turn off activity suggestions" : "Allow private activity suggestions"}</button>
      </div>
      <p>{activeProfile.feedbackProcessingAllowed
        ? "Opt-in is on. Only shortlist additions and explicit feedback are used; repeated patterns are suggestions requiring your confirmation."
        : "Activity suggestions are off."}</p>
      {activeProfile.feedbackProcessingAllowed && !accountProfile?.userId &&
        <p>Guest activity is not saved or used for suggestions. Sign in to enable private, versioned feedback.</p>}
      {suggestions.length > 0 && <div>
        <h4>Optional preference suggestions</h4>
        {suggestions.map(suggestion => <article key={suggestion.key}>
          <strong>{preferenceFields[suggestion.preference.field].label}</strong>
          <p>{suggestion.explanation} · Based on {suggestion.sampleSize} separate homes. This is not applied unless you confirm.</p>
          <button type="button" disabled={busy} onClick={() => void applySuggestion(suggestion)}>Review and add</button>
          <button type="button" disabled={busy} onClick={() => void dismissSuggestion(suggestion.key)}>Not now</button>
        </article>)}
      </div>}
    </section>}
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
            {preferenceFields[item.field].label} · {item.source}
            <span className="housing-meter" aria-label={`Importance ${item.weight} of 5`} role="img">
              {[1, 2, 3, 4, 5].map(n => <i key={n} data-filled={n <= item.weight} />)}
              {item.weight}/5
            </span>
          </li>)}
        </ul>
        <div className="housing-profile-actions">
          <button type="button" onClick={() => beginEdit(profile)}>Edit</button>
          <details className="housing-more">
            <summary>Manage</summary>
            <button type="button" disabled={busy} onClick={() => void exportProfile(profile)}>Download data</button>
            <button type="button" disabled={busy} onClick={() => void resetPreferences(profile)}>Reset preferences</button>
            {!profile.isDefault && <button type="button" disabled={busy} onClick={() => void makeDefault(profile)}>Make default</button>}
            {pendingDelete === profile.id
              ? <><span>Delete this profile?</span>
                <button type="button" disabled={busy} onClick={() => void removeProfile(profile)}>Confirm delete</button>
                <button type="button" onClick={() => setPendingDelete("")}>Keep profile</button></>
              : <button type="button" disabled={busy} onClick={() => setPendingDelete(profile.id)}>Delete</button>}
          </details>
        </div>
      </article>)}
    </div>
    {formOpen && <form key={editing?.id ?? "new"} className="housing-profile-editor" onSubmit={save} aria-busy={busy}
      onInvalidCapture={event => {
        if (!(event.target instanceof Element)) return;
        const panel = event.target.closest("details");
        if (panel) panel.open = true;
      }}>
      <h3 ref={editorTitle} tabIndex={-1}>{editing ? "Edit housing profile" : "Create housing profile"}</h3>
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

      <details className="housing-panel">
        <summary>Destinations {draft.destinationPreferences.length || ""}</summary>
        <p>Your routine stays private from groups and listing providers.</p>
        <div className="housing-preference-builder">
          <label>Search a destination area
            <input value={locationQuery} maxLength={200} onChange={event => setLocationQuery(event.target.value)} placeholder="Town, neighbourhood or address" />
          </label>
          <button type="button" disabled={locationBusy || !locationQuery.trim()} onClick={() => void searchLocations()}>
            {locationBusy ? "Searching…" : "Search locations"}
          </button>
        </div>
        {locationOptions.length > 0 && <ul aria-label="Canonical location matches">
          {locationOptions.map(location => <li key={location.id}>
            {location.label} · {location.precision}
            <button type="button" onClick={() => addDestination(location)}>Use location</button>
          </li>)}
        </ul>}
        {locationOptions.length > 0 && <div className="housing-preference-builder">
          <label>Destination type
            <select value={destinationKind} onChange={event => setDestinationKind(event.target.value as DestinationPreference["kind"])}>
              <option value="work">Work</option><option value="school">School</option>
              <option value="university">University</option><option value="other">Other regular destination</option>
            </select>
          </label>
          <label>Weeks per year<input type="number" min="1" max="52" value={weeksPerYear} onChange={event => setWeeksPerYear(event.target.value)} /></label>
          <label>Arrive by<input type="time" value={arrivalBy} onChange={event => setArrivalBy(event.target.value)} /></label>
          <label>Leave after<input type="time" value={departureAfter} onChange={event => setDepartureAfter(event.target.value)} /></label>
        </div>}
        {locationOptions.length > 0 && <div className="housing-profile-actions">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, index) =>
            <label key={day}><input type="checkbox" checked={destinationDays.includes(index + 1)}
              onChange={event => setDestinationDays(current => event.target.checked
                ? [...current, index + 1].sort()
                : current.filter(value => value !== index + 1))} />{day}</label>)}
        </div>}
        <ul>{draft.destinationPreferences.map(destination => <li key={destination.id}>
          {destination.kind} · {destination.locationLabel} · {destination.daysOfWeek.length} days/week · {destination.weeksPerYear} weeks/year ·
          {destination.arrivalBy}–{destination.departureAfter}{destination.overnight ? " · overnight" : ""}
          <button type="button" aria-label={`Remove destination ${destination.locationLabel}`}
            onClick={() => setDraft({ ...draft, destinationPreferences: draft.destinationPreferences.filter(item => item.id !== destination.id) })}>Remove</button>
        </li>)}</ul>
        <p>Journey times and costs are not inferred from straight-line distance. The Compare commute planner uses these schedules with per-home route details you provide.</p>
      </details>

      <details className="housing-panel">
        <summary>Financial limits</summary>
        <p>Private to you. Monthly comparisons need complete True Cost data.</p>
        <label>Maximum monthly expenditure (£)
          <input name="maximumMonthlyExpenditure" inputMode="decimal" defaultValue={moneyInput(draft.financialPreferences.maximumMonthlyExpenditureMinor)} placeholder="Optional" />
        </label>
        <label>Upfront affordability (£)
          <input name="upfrontAffordability" inputMode="decimal" defaultValue={moneyInput(draft.financialPreferences.upfrontAffordabilityMinor)} placeholder="Optional" />
        </label>
        <label>My monthly contribution (£)
          <input name="monthlyContribution" inputMode="decimal" defaultValue={moneyInput(draft.financialPreferences.monthlyContributionMinor)} placeholder="Optional" />
        </label>
        <label>Monthly buffer to keep aside (£)
          <input name="monthlyBuffer" inputMode="decimal" defaultValue={moneyInput(draft.financialPreferences.monthlyBufferMinor)} placeholder="Optional" />
        </label>
      </details>

      <details className="housing-panel">
        <summary>Must-haves {draft.hardConstraints.length || ""}</summary>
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
      </details>

      <details className="housing-panel">
        <summary>Preferences {draft.weightedPreferences.length || ""}</summary>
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
          <fieldset className="housing-weight">
            <legend>Importance</legend>
            <div>{[1, 2, 3, 4, 5].map(value => (
              <label key={value}>
                <input type="radio" name="importance" value={value} checked={weight === String(value)}
                  onChange={event => setWeight(event.target.value)} />
                <span>{value}</span>
              </label>
            ))}</div>
            <small>1 · Nice to have → 5 · Very important</small>
          </fieldset>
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
      </details>

      <label className="housing-onboarding-complete">
        <input type="checkbox" checked={draft.onboardingCompleted}
          onChange={event => setDraft({ ...draft, onboardingCompleted: event.target.checked })} />
        Mark optional preference setup complete
      </label>
      <details className="housing-panel">
        <summary>Recommendations & privacy</summary>
        <label><input type="checkbox" checked={draft.recommendationsEnabled}
          onChange={event => setDraft({ ...draft, recommendationsEnabled: event.target.checked })} />
          Use this profile to evaluate recommendations
        </label>
        <label><input type="checkbox" checked={draft.feedbackProcessingAllowed}
          onChange={event => setDraft({ ...draft, feedbackProcessingAllowed: event.target.checked })} />
          Allow my shortlist actions and explicit feedback to inform private preference suggestions
        </label>
        <p>Off by default. Ordinary clicks are weak signals and will not change your preferences. Turning permission off stops new events and suggestions; use Reset preferences to clear saved activity.</p>
      </details>
      {(storedError || error) && <p role="alert">{error || storedError}</p>}
      <div className="housing-profile-actions">
        <button className="cw-pill blue" disabled={busy}>Save profile</button>
        <button type="button" disabled={busy} onClick={() => void skipOnboarding()}>Skip setup for now</button>
        <button type="button" disabled={busy} onClick={() => { setEditing(null); setCreating(false); }}>Cancel</button>
      </div>
    </form>}
  </section>
  {activeProfile && <ContextualAssistant
    context={{
      housingProfileId: activeProfile.id,
      housingProfileVersion: activeProfile.version,
      topic: "checks",
    }}
    heading={`Ask about ${activeProfile.name}`}
  />}</>;
}
