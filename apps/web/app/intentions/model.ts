import { z } from "zod";
import { housingIntent, intentTransitions, interpretHousingSearch, convertPeriod,
  type HousingIntent, type HousingIntentService } from "@evolvaer/contracts";
import { validateHousingPreferences, type HardConstraint, type HousingProfile } from "../../lib/housing-preferences";
import { supabase } from "../../lib/supabase-browser";

export function housingIntentKey(account: string) {
  return "kw.intents.v1." + process.env.NODE_ENV + "." + account;
}

export function blankIntent(): HousingIntent {
  return {
    id: crypto.randomUUID(), name: "", state: "draft", step: 0, groupId: null, profileId: null,
    goal: "Rent", urgency: "Exploring", moveIn: "", reviewDate: "", notifications: "Off",
    location: { primary: "", alternatives: [], radiusMiles: null, destination: "", mode: "",
      commuteMinutes: null, arrivalBy: "", departureAfter: "", overnight: false },
    budget: { currency: "GBP", limit: "Strict", rentMinor: null, maximumMonthlyExpenditureMinor: null,
      utilitiesMinor: null, transportMinor: null, depositMinor: null, upfrontAffordabilityMinor: null },
    requirements: {},
  };
}
export function fromProfile(profile: HousingProfile) {
  const draft = blankIntent();
  draft.name = profile.name;
  draft.profileId = profile.id;
  draft.location.primary = profile.preferredAreas[0] ?? "";
  draft.location.alternatives = profile.preferredAreas.slice(1);
  const destination = profile.destinationPreferences[0];
  if (destination) Object.assign(draft.location, { destination: destination.locationLabel,
    arrivalBy: destination.arrivalBy ?? "", departureAfter: destination.departureAfter ?? "", overnight: destination.overnight });
  const { maximumMonthlyExpenditureMinor, upfrontAffordabilityMinor } = profile.financialPreferences;
  Object.assign(draft.budget, { maximumMonthlyExpenditureMinor, upfrontAffordabilityMinor });
  return draft;
}
export function duplicate(intent: HousingIntent): HousingIntent {
  return { ...intent, id: crypto.randomUUID(), name: intent.name.slice(0, 90) + " copy", step: 0, state: "draft", notifications: "Off" };
}
export function propose(text: string) {
  const { filters, clarification } = interpretHousingSearch(text);
  const weekly = filters.maxWeeklyRentMinor;
  return { area: filters.location ?? "", beds: String(filters.minBedrooms ?? ""),
    rent: weekly === null ? null : convertPeriod({ currency: "GBP", minorUnits: weekly }, "week", "month").minorUnits,
    clarification };
}
export function conflicts(rows: HardConstraint[]) {
  return [...new Set(rows.filter(a => rows.some(b => {
    if (a.field !== b.field) return false;
    if (a.operator === "equals" && b.operator === "equals") return a.value !== b.value;
    return a.operator !== "at_most" && b.operator !== "at_least" && Number(a.value) > Number(b.value);
  })).map(row => row.field))];
}
// Compare the proposal only with explicitly shared constraints. Never fetch member inputs.
export function proposalConflicts(rows: HardConstraint[], draft: HousingIntent) {
  const combined = [...rows];
  for (const field of ["pets_allowed", "step_free_access", "bills_included", "furnished", "bedrooms", "bathrooms"] as const) {
    const item = draft.requirements[field];
    if (!item || item.priority !== "Required") continue;
    const count = field === "bedrooms" || field === "bathrooms";
    if (field === "furnished" && item.value === "Part furnished") continue;
    combined.push({ id: field, field, operator: count ? "at_least" : "equals",
      value: count ? Number(item.value) : item.value === "Yes" || item.value === "Furnished" });
  }
  return conflicts(combined);
}
export type Household = { id: string; name: string; owner: boolean; shared: HardConstraint[] };
export async function households(account: string): Promise<Household[]> {
  if (!supabase) throw Error();
  const client = supabase;
  const { data, error } = await client.from("cribwise_groups").select("id,name,owner_id").abortSignal(AbortSignal.timeout(8000));
  if (error || !data) throw Error();
  if (!data.length) return [];
  const response = await client.from("cribwise_group_requirements").select("group_id,id,requirement").order("id")
    .in("group_id", data.map(g => g.id)).abortSignal(AbortSignal.timeout(8000));
  if (response.error || !response.data) throw Error();
  const rows = response.data;
  return data.map(g => {
    const shared = validateHousingPreferences(rows.filter(row => row.group_id === g.id)
      .map(row => ({ ...row.requirement, id: row.id })), []);
    if (!shared.ok) throw Error();
    return { id: g.id, name: g.name, owner: g.owner_id === account, shared: shared.hardConstraints };
  });
}

// Preview storage is never a substitute for a server-side membership decision.
export function previewService(account: string, groups: Household[], storage: Pick<Storage, "getItem" | "setItem">): HousingIntentService {
  const key = housingIntentKey(account);
  const read = () => z.array(housingIntent).parse(JSON.parse(storage.getItem(key) ?? "[]"));
  const allowed = (row: HousingIntent) => !row.groupId || groups.some(g => g.owner && g.id === row.groupId);
  return {
    async list() { return read().filter(allowed); },
    async save(input) {
      const intent = housingIntent.parse(input);
      const rows = read();
      const old = rows.find(row => row.id === intent.id);
      if (!allowed(intent) || (old && (old.groupId !== intent.groupId || !allowed(old)))) throw Error();
      if (old && old.state !== intent.state && !intentTransitions[old.state].includes(intent.state)) throw Error();
      if (!old && !["draft", "active"].includes(intent.state)) throw Error();
      if (intent.state === "active") {
        const shared = groups.find(group => group.id === intent.groupId)?.shared ?? [];
        if (!intent.name || !intent.location.primary || proposalConflicts(shared, intent).length) throw Error();
      }
      const next = [intent, ...rows.filter(row => row.id !== intent.id)];
      storage.setItem(key, JSON.stringify(next));
      return next.filter(allowed);
    },
  };
}

export function realHousingIntentService(): HousingIntentService {
  if (!supabase) throw Error("Housing intent service unavailable");
  const client = supabase;
  return {
    async list() {
      const { data, error } = await client.rpc("list_cribwise_housing_intents");
      if (error) throw error;
      return z.array(housingIntent).parse(data ?? []);
    },
    async save(input) {
      const intent = housingIntent.parse(input);
      const idem = crypto.randomUUID();
      const { data, error } = await client.rpc("save_cribwise_housing_intent", {
        p_id: intent.id,
        p_expected_version: (input as HousingIntent & { version?: number }).version ?? null,
        p_idempotency_key: idem,
        p_intent: {
          name: intent.name,
          state: intent.state,
          step: intent.step,
          groupId: intent.groupId,
          profileId: intent.profileId,
          goal: intent.goal,
          urgency: intent.urgency,
          moveIn: intent.moveIn,
          reviewDate: intent.reviewDate,
          notifications: intent.notifications,
          location: intent.location,
          budget: intent.budget,
          requirements: intent.requirements,
        },
      });
      if (error) throw error;
      const saved = housingIntent.parse(data);
      const listed = await this.list();
      return listed.map(row => row.id === saved.id ? saved : row);
    },
  };
}
