"use client";

import { calculateHouseholdContributions } from "@evolvaer/contracts";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  allocationApprovalsComplete,
  calculateHouseholdAllocation,
  detectHouseholdConflicts,
  evaluateHouseholdCandidate,
  type AllocationMode,
  type HouseholdMemberPreferences,
  type SharedRequirement,
} from "../../lib/household-decision";
import { comparisonObservation, listingCandidate } from "../../lib/comparison-decision";
import {
  preferenceFields,
  validateHousingPreferences,
  type ConstraintOperator,
  type HardConstraint,
  type PreferenceField,
  type WeightedPreference,
} from "../../lib/housing-preferences";
import { supabase } from "../../lib/supabase-browser";
import { ContextualAssistant } from "../intelligence/contextual-assistant";

type Option = {
  displayName: string;
  rent?: number;
  area?: string;
  deposit?: number;
  contractWeeks?: number;
  commuteMinutes?: number;
};
type Comparison = {
  id: string;
  title: string;
  option_a: Option;
  option_b: Option;
};
type PreferenceRow = {
  group_id: string;
  user_id: string;
  share_preferences: boolean;
  hard_constraints: unknown;
  weighted_preferences: unknown;
  affordability_status: "within" | "over" | "unknown" | null;
};
type PersonalProfile = {
  id: string;
  name: string;
  hard_constraints: unknown;
  weighted_preferences: unknown;
};
type PrivateInputs = { weekly_limit_minor: number | null; destinations: unknown };
type RequirementRow = { id: string; created_by: string; requirement: unknown };
type RequirementVote = { requirement_id: string; user_id: string; agreed: boolean };
type ComparisonVote = { comparison_id: string; user_id: string; selected_option: "A" | "B" };
type AllocationRow = { id: string; plan: unknown };
type AllocationVote = { allocation_id: string; user_id: string; agreed: boolean };
type ShortlistRow = { comparison_id: string; user_id: string; selected_option: "A" | "B" };
type DiscussionRow = {
  id: string;
  comparison_id: string | null;
  created_by: string;
  body: string;
  created_at: string;
};
type ViewingRow = {
  id: string;
  comparison_id: string;
  created_by: string;
  starts_at: string;
  notes: string;
};
type ViewingResponse = {
  viewing_id: string;
  user_id: string;
  response: "attending" | "maybe" | "unable";
};
type AllocationPlan = {
  mode: AllocationMode;
  totalMinor: number;
  shares: { memberId: string; amountMinor: number }[];
};

const fields = Object.keys(preferenceFields) as PreferenceField[];
const operators: ConstraintOperator[] = ["equals", "at_least", "at_most"];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function rows<T extends Record<string, unknown>>(value: unknown, keys: (keyof T)[]): T[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Record<string, unknown> =>
    isRecord(item) && keys.every(key => Object.hasOwn(item, key)),
  ) as T[];
}

function poundsToMinor(value: string): number | null {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount <= 1_000_000_000 ? amount : null;
}

function fieldValue(field: PreferenceField, value: string): string | number | boolean {
  const kind = preferenceFields[field].kind;
  if (kind === "number") return value.trim() === "" ? Number.NaN : Number(value);
  if (kind === "boolean") return value === "true";
  return value.trim();
}

function parsePreferences(value: unknown): PreferenceRow[] {
  return rows<PreferenceRow>(value, [
    "group_id", "user_id", "share_preferences", "hard_constraints",
    "weighted_preferences", "affordability_status",
  ]).filter(item =>
    typeof item.group_id === "string" && typeof item.user_id === "string" &&
    typeof item.share_preferences === "boolean" &&
    (item.affordability_status === null || ["within", "over", "unknown"].includes(item.affordability_status)),
  );
}

function parsePersonalProfiles(value: unknown): PersonalProfile[] {
  return rows<PersonalProfile>(value, ["id", "name", "hard_constraints", "weighted_preferences"])
    .filter(item => typeof item.id === "string" && typeof item.name === "string" &&
      validateHousingPreferences(item.hard_constraints, item.weighted_preferences).ok);
}

function parsePrivateInputs(value: unknown): PrivateInputs | null {
  const item = rows<PrivateInputs>(value, ["weekly_limit_minor", "destinations"])[0];
  if (!item || (item.weekly_limit_minor !== null &&
      (!Number.isSafeInteger(item.weekly_limit_minor) || item.weekly_limit_minor < 0))) return null;
  return item;
}

function parseRequirement(value: RequirementRow): HardConstraint | null {
  if (!isRecord(value.requirement)) return null;
  const raw = value.requirement;
  const result = validateHousingPreferences([{
    ...raw,
    id: value.id,
  }], []);
  return result.ok ? result.hardConstraints[0] ?? null : null;
}

function parseAllocation(value: unknown): AllocationPlan | null {
  if (!isRecord(value) || !["equal", "custom", "room"].includes(String(value.mode)) ||
      !Number.isSafeInteger(value.totalMinor) || Number(value.totalMinor) < 0 ||
      !Array.isArray(value.shares)) return null;
  const shares = value.shares.flatMap(item => isRecord(item) &&
      typeof item.memberId === "string" && Number.isSafeInteger(item.amountMinor) &&
      Number(item.amountMinor) >= 0
    ? [{ memberId: item.memberId, amountMinor: Number(item.amountMinor) }] : []);
  if (shares.length !== value.shares.length ||
      shares.reduce((sum, item) => sum + item.amountMinor, 0) !== value.totalMinor) return null;
  return { mode: value.mode as AllocationMode, totalMinor: Number(value.totalMinor), shares };
}

export function HouseholdDecisionPanel({
  groupId,
  memberIds,
  comparisons,
  userId,
}: {
  groupId: string;
  memberIds: string[];
  comparisons: Comparison[];
  userId: string;
}) {
  const [preferenceRows, setPreferenceRows] = useState<PreferenceRow[]>([]);
  const [personalProfiles, setPersonalProfiles] = useState<PersonalProfile[]>([]);
  const [selectedHousingProfile, setSelectedHousingProfile] = useState("");
  const [privateInputs, setPrivateInputs] = useState<PrivateInputs | null>(null);
  const [requirementRows, setRequirementRows] = useState<RequirementRow[]>([]);
  const [requirementVotes, setRequirementVotes] = useState<RequirementVote[]>([]);
  const [comparisonVotes, setComparisonVotes] = useState<ComparisonVote[]>([]);
  const [allocationRows, setAllocationRows] = useState<AllocationRow[]>([]);
  const [allocationVotes, setAllocationVotes] = useState<AllocationVote[]>([]);
  const [shortlists, setShortlists] = useState<ShortlistRow[]>([]);
  const [discussions, setDiscussions] = useState<DiscussionRow[]>([]);
  const [viewings, setViewings] = useState<ViewingRow[]>([]);
  const [viewingResponses, setViewingResponses] = useState<ViewingResponse[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [field, setField] = useState<PreferenceField>("weekly_rent");
  const [operator, setOperator] = useState<ConstraintOperator>("at_most");
  const [value, setValue] = useState("");
  const [weightedValue, setWeightedValue] = useState("");
  const [weight, setWeight] = useState("3");
  const [direction, setDirection] = useState<WeightedPreference["direction"]>("match");
  const [sharePreferences, setSharePreferences] = useState(false);
  const [affordabilityStatus, setAffordabilityStatus] = useState<"within" | "over" | "unknown">("unknown");
  const [privateLimit, setPrivateLimit] = useState("");
  const [privateDestinations, setPrivateDestinations] = useState("");
  const [fairness, setFairness] = useState("0.5");
  const [requirementField, setRequirementField] = useState<PreferenceField>("weekly_rent");
  const [requirementOperator, setRequirementOperator] = useState<ConstraintOperator>("at_most");
  const [requirementValue, setRequirementValue] = useState("");
  const [allocationTotal, setAllocationTotal] = useState("");
  const [allocationMode, setAllocationMode] = useState<AllocationMode>("equal");
  const [requestedShares, setRequestedShares] = useState<Record<string, string>>({});
  const [discussionDrafts, setDiscussionDrafts] = useState<Record<string, string>>({});
  const [viewingComparisonId, setViewingComparisonId] = useState("");
  const [viewingStart, setViewingStart] = useState("");
  const [viewingNotes, setViewingNotes] = useState("");
  const membersKey = memberIds.join("|");

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let cancelled = false;
    const load = async () => {
      const [preferences, privateResult, requirements, requirementVoteRows, comparisonVoteRows, allocations,
        allocationVoteRows, profiles, shortlistRows, discussionRows, viewingRows, viewingResponseRows] =
        await Promise.all([
          client.from("cribwise_group_member_preferences").select(
            "group_id,user_id,share_preferences,hard_constraints,weighted_preferences,affordability_status",
          ).eq("group_id", groupId),
          client.from("cribwise_group_private_inputs").select("weekly_limit_minor,destinations")
            .eq("group_id", groupId).eq("user_id", userId),
          client.from("cribwise_group_requirements").select("id,created_by,requirement")
            .eq("group_id", groupId).order("created_at"),
          client.from("cribwise_group_requirement_votes").select("requirement_id,user_id,agreed")
            .eq("group_id", groupId),
          client.from("cribwise_group_votes").select("comparison_id,user_id,selected_option")
            .eq("group_id", groupId),
          client.from("cribwise_group_allocations").select("id,plan")
            .eq("group_id", groupId).order("created_at", { ascending: false }),
          client.from("cribwise_group_allocation_votes").select("allocation_id,user_id,agreed")
            .eq("group_id", groupId),
          client.from("cribwise_housing_profiles")
            .select("id,name,hard_constraints,weighted_preferences").eq("account_id", userId),
          client.from("cribwise_group_shortlists").select("comparison_id,user_id,selected_option")
            .eq("group_id", groupId),
          client.from("cribwise_group_discussions")
            .select("id,comparison_id,created_by,body,created_at").eq("group_id", groupId)
            .order("created_at"),
          client.from("cribwise_group_viewings")
            .select("id,comparison_id,created_by,starts_at,notes").eq("group_id", groupId)
            .order("starts_at"),
          client.from("cribwise_group_viewing_responses")
            .select("viewing_id,user_id,response").eq("group_id", groupId),
        ]);
      const error = [preferences, privateResult, requirements, requirementVoteRows,
        comparisonVoteRows, allocations, allocationVoteRows, profiles, shortlistRows, discussionRows,
        viewingRows, viewingResponseRows].find(result => result.error)?.error;
      if (cancelled) return;
      if (error) {
        setMessage(`Could not load household decisions: ${error.message}`);
        return;
      }
      setPreferenceRows(parsePreferences(preferences.data));
      setPersonalProfiles(parsePersonalProfiles(profiles.data));
      setPrivateInputs(parsePrivateInputs(privateResult.data));
      setRequirementRows(rows<RequirementRow>(requirements.data, ["id", "created_by", "requirement"]));
      setRequirementVotes(rows<RequirementVote>(requirementVoteRows.data, ["requirement_id", "user_id", "agreed"]));
      setComparisonVotes(rows<ComparisonVote>(comparisonVoteRows.data, ["comparison_id", "user_id", "selected_option"]));
      setAllocationRows(rows<AllocationRow>(allocations.data, ["id", "plan"]));
      setAllocationVotes(rows<AllocationVote>(allocationVoteRows.data, ["allocation_id", "user_id", "agreed"]));
      setShortlists(rows<ShortlistRow>(shortlistRows.data, ["comparison_id", "user_id", "selected_option"]));
      setDiscussions(rows<DiscussionRow>(discussionRows.data,
        ["id", "comparison_id", "created_by", "body", "created_at"]));
      setViewings(rows<ViewingRow>(viewingRows.data,
        ["id", "comparison_id", "created_by", "starts_at", "notes"]));
      setViewingResponses(rows<ViewingResponse>(viewingResponseRows.data,
        ["viewing_id", "user_id", "response"]));
      const own = parsePreferences(preferences.data).find(item => item.user_id === userId);
      setSharePreferences(own?.share_preferences ?? false);
      setAffordabilityStatus(own?.affordability_status ?? "unknown");
      const privateData = parsePrivateInputs(privateResult.data);
      setPrivateLimit(privateData?.weekly_limit_minor === null || !privateData
        ? "" : (privateData.weekly_limit_minor / 100).toFixed(2));
      setPrivateDestinations(Array.isArray(privateData?.destinations)
        ? privateData.destinations.flatMap(item => isRecord(item) && typeof item.label === "string" ? [item.label] : []).join("\n")
        : "");
    };
    void load();
    return () => { cancelled = true; };
  }, [groupId, userId, revision, membersKey]);

  const ownPreferences = preferenceRows.find(item => item.user_id === userId);
  const ownValidation = validateHousingPreferences(
    ownPreferences?.hard_constraints ?? [],
    ownPreferences?.weighted_preferences ?? [],
  );
  const invalidPreferenceMembers = preferenceRows.flatMap(row =>
    validateHousingPreferences(row.hard_constraints, row.weighted_preferences).ok ? [] : [row.user_id],
  );
  const invalidRequirements = requirementRows.filter(row => parseRequirement(row) === null);
  const householdPreferences = useMemo((): HouseholdMemberPreferences[] => memberIds.map(memberId => {
    const row = preferenceRows.find(item => item.user_id === memberId);
    if (!row?.share_preferences) return { memberId, hardConstraints: [], weightedPreferences: [] };
    const parsed = validateHousingPreferences(row.hard_constraints, row.weighted_preferences);
    return {
      memberId,
      hardConstraints: parsed.ok ? parsed.hardConstraints : [],
      weightedPreferences: parsed.ok ? parsed.weightedPreferences : [],
    };
  }), [memberIds, preferenceRows]);
  const conflicts = detectHouseholdConflicts(householdPreferences);
  const sharedRequirements = requirementRows.flatMap(row => {
    const constraint = parseRequirement(row);
    return constraint ? [{
      id: row.id,
      createdBy: row.created_by,
      constraint,
      approvals: requirementVotes.filter(vote => vote.requirement_id === row.id)
        .map(vote => ({ memberId: vote.user_id, agreed: vote.agreed })),
    }] satisfies SharedRequirement[] : [];
  });
  const fairnessValue = Number(fairness);
  const candidates = comparisons.flatMap(comparison => [
    { comparison, option: comparison.option_a, side: "A" as const },
    { comparison, option: comparison.option_b, side: "B" as const },
  ]);
  const evaluations = candidates.map(({ comparison, option, side }) => {
    const candidate = listingCandidate({
      id: `${comparison.id}-${side}`,
      label: option.displayName,
      area: option.area,
      weeklyRent: option.rent,
      deposit: option.deposit,
      contractWeeks: option.contractWeeks,
      observations: [comparisonObservation(
        "commute_minutes",
        option.commuteMinutes ?? null,
        option.commuteMinutes === undefined ? "unknown" : "known",
        "minutes",
      )],
    });
    return {
      comparison,
      option,
      side,
      result: evaluateHouseholdCandidate(candidate, householdPreferences, sharedRequirements, fairnessValue),
    };
  });
  const allocationPlans = allocationRows.flatMap(row => {
    const plan = parseAllocation(row.plan);
    return plan ? [{ id: row.id, plan }] : [];
  });

  async function savePreferences(
    nextHard: HardConstraint[],
    nextWeighted: WeightedPreference[],
    shared = sharePreferences,
    status = affordabilityStatus,
  ): Promise<boolean> {
    const validation = validateHousingPreferences(nextHard, nextWeighted);
    if (!validation.ok) {
      setMessage(validation.errors.join(" "));
      return false;
    }
    if (!supabase) return false;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_member_preferences").upsert({
      group_id: groupId,
      user_id: userId,
      share_preferences: shared,
      hard_constraints: validation.hardConstraints,
      weighted_preferences: validation.weightedPreferences,
      affordability_status: shared ? status : null,
    }, { onConflict: "group_id,user_id" });
    setBusy(false);
    if (error) {
      setMessage(`Could not save your group preferences: ${error.message}`);
      return false;
    }
    else {
      setMessage(shared ? "Your selected preferences are shared with this group." : "Your group preferences are private.");
      setRevision(value => value + 1);
      return true;
    }
  }

  async function copyHousingProfile() {
    const profile = personalProfiles.find(item => item.id === selectedHousingProfile);
    if (!profile) return setMessage("Choose a valid personal housing profile.");
    const validation = validateHousingPreferences(profile.hard_constraints, profile.weighted_preferences);
    if (!validation.ok) return setMessage(`That profile could not be copied: ${validation.errors.join(" ")}`);
    await savePreferences(validation.hardConstraints, validation.weightedPreferences, false, "unknown");
  }

  async function addConstraint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      id: crypto.randomUUID(),
      field,
      operator,
      value: fieldValue(field, value),
    } satisfies HardConstraint;
    await savePreferences([...ownValidation.hardConstraints, next], ownValidation.weightedPreferences);
    setValue("");
  }

  async function addWeightedPreference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedWeight = Number(weight);
    const next = {
      id: crypto.randomUUID(),
      field,
      desiredValue: fieldValue(field, weightedValue),
      weight: parsedWeight,
      direction: preferenceFields[field].kind === "number" ? direction : "match",
      source: "explicit",
    } satisfies WeightedPreference;
    await savePreferences(ownValidation.hardConstraints, [...ownValidation.weightedPreferences, next]);
    setWeightedValue("");
  }

  async function savePrivateInputs(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const limit = privateLimit ? poundsToMinor(privateLimit) : null;
    if (privateLimit && limit === null) return setMessage("Enter a weekly budget using up to two decimal places.");
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_private_inputs").upsert({
      group_id: groupId,
      user_id: userId,
      weekly_limit_minor: limit,
      destinations: privateDestinations.split("\n").map(label => label.trim()).filter(Boolean)
        .slice(0, 8).map(label => ({ label: label.slice(0, 120) })),
    }, { onConflict: "group_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not save private inputs: ${error.message}`);
    else {
      setMessage("Your budget and destinations are saved privately for this group.");
      setRevision(value => value + 1);
    }
  }

  async function clearPrivateInputs() {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_private_inputs")
      .delete().eq("group_id", groupId).eq("user_id", userId);
    setBusy(false);
    if (error) setMessage(`Could not delete private inputs: ${error.message}`);
    else {
      setPrivateLimit("");
      setPrivateDestinations("");
      setMessage("Your private budget and destinations were deleted.");
      setRevision(value => value + 1);
    }
  }

  async function proposeRequirement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const proposed = {
      id: crypto.randomUUID(),
      field: requirementField,
      operator: requirementOperator,
      value: fieldValue(requirementField, requirementValue),
    };
    const validation = validateHousingPreferences([proposed], []);
    if (!validation.ok) return setMessage(validation.errors.join(" "));
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_requirements").insert({
      group_id: groupId,
      created_by: userId,
      requirement: {
        field: proposed.field,
        operator: proposed.operator,
        value: proposed.value,
      },
    });
    setBusy(false);
    if (error) setMessage(`Could not propose a shared requirement: ${error.message}`);
    else {
      setRequirementValue("");
      setMessage("Shared requirement proposed. It becomes agreed only after every current member approves it.");
      setRevision(value => value + 1);
    }
  }

  async function saveRequirementVote(requirementId: string, agreed: boolean) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_requirement_votes").upsert({
      requirement_id: requirementId,
      group_id: groupId,
      user_id: userId,
      agreed,
    }, { onConflict: "requirement_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not save your agreement: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function saveComparisonVote(comparisonId: string, selectedOption: "A" | "B") {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_votes").upsert({
      comparison_id: comparisonId,
      group_id: groupId,
      user_id: userId,
      selected_option: selectedOption,
    }, { onConflict: "comparison_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not save your vote: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function saveShortlist(comparisonId: string, selectedOption: "" | "A" | "B") {
    if (!supabase) return;
    setBusy(true);
    const request = selectedOption
      ? supabase.from("cribwise_group_shortlists").upsert({
        group_id: groupId,
        comparison_id: comparisonId,
        user_id: userId,
        selected_option: selectedOption,
      }, { onConflict: "group_id,comparison_id,user_id" })
      : supabase.from("cribwise_group_shortlists").delete()
        .eq("group_id", groupId).eq("comparison_id", comparisonId).eq("user_id", userId);
    const { error } = await request;
    setBusy(false);
    if (error) setMessage(`Could not update your shortlist: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function addDiscussion(event: FormEvent<HTMLFormElement>, comparisonId: string) {
    event.preventDefault();
    if (!supabase) return;
    const body = discussionDrafts[comparisonId]?.trim() ?? "";
    if (!body || body.length > 2000)
      return setMessage("Enter a discussion message of 1–2,000 characters.");
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_discussions").insert({
      group_id: groupId,
      comparison_id: comparisonId,
      created_by: userId,
      body,
    });
    setBusy(false);
    if (error) setMessage(`Could not add your discussion message: ${error.message}`);
    else {
      setDiscussionDrafts(current => ({ ...current, [comparisonId]: "" }));
      setRevision(value => value + 1);
    }
  }

  async function removeDiscussion(commentId: string) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_discussions")
      .delete().eq("id", commentId).eq("created_by", userId);
    setBusy(false);
    if (error) setMessage(`Could not remove your discussion message: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function createViewing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !viewingComparisonId) return;
    const timestamp = new Date(viewingStart);
    if (!Number.isFinite(timestamp.getTime()) || timestamp.getTime() <= Date.now())
      return setMessage("Choose a future date and time for the viewing.");
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_viewings").insert({
      group_id: groupId,
      comparison_id: viewingComparisonId,
      created_by: userId,
      starts_at: timestamp.toISOString(),
      notes: viewingNotes.trim(),
    });
    setBusy(false);
    if (error) setMessage(`Could not propose a viewing: ${error.message}`);
    else {
      setViewingStart("");
      setViewingNotes("");
      setMessage("Viewing proposed. Members can now respond to the schedule.");
      setRevision(value => value + 1);
    }
  }

  async function respondToViewing(viewingId: string, response: ViewingResponse["response"]) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_viewing_responses").upsert({
      viewing_id: viewingId,
      group_id: groupId,
      user_id: userId,
      response,
    }, { onConflict: "viewing_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not save your viewing response: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function createAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const totalMinor = poundsToMinor(allocationTotal);
    if (totalMinor === null) return setMessage("Enter a total using up to two decimal places.");
    const sharesMinor: Record<string, number> = {};
    for (const memberId of memberIds) {
      if (allocationMode === "equal") continue;
      const amount = poundsToMinor(requestedShares[memberId] ?? "");
      if (amount === null) return setMessage("Enter a valid whole-penny share for every member.");
      sharesMinor[memberId] = amount;
    }
    let allocation: ReturnType<typeof calculateHouseholdAllocation>;
    try {
      allocation = calculateHouseholdAllocation(memberIds, totalMinor, allocationMode, sharesMinor);
    } catch (error) {
      return setMessage(error instanceof Error ? error.message : "The allocation could not be calculated.");
    }
    const total = { currency: "GBP", minorUnits: totalMinor };
    const contributions = calculateHouseholdContributions({
      members: memberIds,
      period: "week",
      total,
      expenses: [{
        id: crypto.randomUUID(),
        category: "rent",
        amount: total,
        ...(allocationMode === "custom" ? {
          rule: {
            kind: "fixed" as const,
            shares: allocation.shares.map(share => ({
              memberId: share.memberId,
              amount: { currency: "GBP", minorUnits: share.amountMinor },
            })),
          },
        } : {}),
        ...(allocationMode === "room" ? {
          roomRents: allocation.shares.map(share => ({
            memberId: share.memberId,
            amount: { currency: "GBP", minorUnits: share.amountMinor },
          })),
        } : {}),
      }],
    });
    const plan: AllocationPlan = {
      mode: allocationMode,
      totalMinor,
      shares: contributions.contributions.map(item => ({
        memberId: item.memberId,
        amountMinor: item.amount.minorUnits,
      })),
    };
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_allocations").insert({
      group_id: groupId,
      created_by: userId,
      plan,
    });
    setBusy(false);
    if (error) setMessage(`Could not propose the allocation: ${error.message}`);
    else {
      setAllocationTotal("");
      setMessage("Allocation proposed. It is not final until every current member approves.");
      setRevision(value => value + 1);
    }
  }

  async function saveAllocationVote(allocationId: string, agreed: boolean) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_allocation_votes").upsert({
      allocation_id: allocationId,
      group_id: groupId,
      user_id: userId,
      agreed,
    }, { onConflict: "allocation_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not save your allocation decision: ${error.message}`);
    else setRevision(value => value + 1);
  }

  return (
    <section className="group-panel household-decision" aria-labelledby="household-decisions-title">
      <h2 id="household-decisions-title">Household decisions</h2>
      <p>Each person keeps their own requirements. Shared results only use preferences that members chose to share.</p>
      {message && <p className="group-message" role="status">{message}</p>}
      {comparisons.length > 0 && <ContextualAssistant
        key={`${groupId}:${comparisons[0].id}`}
        context={{ groupId, comparisonId: comparisons[0].id, topic: "weekly" }}
        heading="Ask about this household comparison"
      />}

      <details>
        <summary>Your preferences for this group</summary>
        <p>Only share preferences you choose. Your individual settings are not copied or changed.</p>
        {ownValidation.errors.length > 0 && <p role="alert">{ownValidation.errors.join(" ")}</p>}
        {personalProfiles.length > 0 && <div className="group-form">
          <h3>Start with one of your private housing profiles</h3>
          <p>Only requirements and weighted preferences are copied. Destinations and financial details are not read.</p>
          <label>Personal profile<select value={selectedHousingProfile}
            onChange={event => setSelectedHousingProfile(event.target.value)}>
            <option value="">Choose a profile</option>
            {personalProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </select></label>
          <button type="button" disabled={busy || !selectedHousingProfile} onClick={() => void copyHousingProfile()}>
            Copy into group privately
          </button>
        </div>}
        <label className="group-check">
          <input type="checkbox" checked={sharePreferences} disabled={busy}
            onChange={async event => {
              const share = event.target.checked;
              const status = share ? affordabilityStatus : "unknown";
              if (await savePreferences(ownValidation.hardConstraints, ownValidation.weightedPreferences, share, status)) {
                setSharePreferences(share);
                setAffordabilityStatus(status);
              }
            }} />
          Share my group preferences and optional affordability status with members
        </label>
        <label>Optional self-reported affordability status
          <select value={affordabilityStatus} disabled={!sharePreferences || busy}
            onChange={async event => {
              const status = event.target.value as "within" | "over" | "unknown";
              if (sharePreferences && await savePreferences(
                ownValidation.hardConstraints, ownValidation.weightedPreferences, true, status,
              )) setAffordabilityStatus(status);
            }}>
            <option value="unknown">Not shared</option>
            <option value="within">Within my private budget</option>
            <option value="over">Above my private budget</option>
          </select>
        </label>
        <form className="group-form" onSubmit={addConstraint}>
          <h3>Add a personal hard requirement</h3>
          <label>Attribute<select value={field} onChange={event => setField(event.target.value as PreferenceField)}>
            {fields.map(item => <option key={item} value={item}>{preferenceFields[item].label}</option>)}
          </select></label>
          <label>Rule<select value={operator} onChange={event => setOperator(event.target.value as ConstraintOperator)}>
            {operators.filter(item => preferenceFields[field].kind === "number" || item === "equals")
              .map(item => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
          </select></label>
          <label>Required value{preferenceFields[field].unit ? ` (${preferenceFields[field].unit})` : ""}
            {preferenceFields[field].kind === "boolean" ? (
              <select value={value} onChange={event => setValue(event.target.value)} required>
                <option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option>
              </select>
            ) : <input type={preferenceFields[field].kind === "number" ? "number" : "text"}
              min={preferenceFields[field].kind === "number" ? "0" : undefined}
              value={value} onChange={event => setValue(event.target.value)} required />}
          </label>
          <button type="submit" disabled={busy}>Add requirement</button>
        </form>
        <h3>Your saved preferences</h3>
        {ownValidation.hardConstraints.map(constraint => <p key={constraint.id}>
          {preferenceFields[constraint.field].label} {constraint.operator.replaceAll("_", " ")} {String(constraint.value)}
          {" "}<button type="button" disabled={busy} onClick={() => void savePreferences(
            ownValidation.hardConstraints.filter(item => item.id !== constraint.id),
            ownValidation.weightedPreferences,
          )}>Remove</button>
        </p>)}
        <form className="group-form" onSubmit={addWeightedPreference}>
          <h3>Add a preference</h3>
          <label>Desired value{preferenceFields[field].unit ? ` (${preferenceFields[field].unit})` : ""}
            {preferenceFields[field].kind === "boolean" ? (
              <select value={weightedValue} onChange={event => setWeightedValue(event.target.value)} required>
                <option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option>
              </select>
            ) : <input type={preferenceFields[field].kind === "number" ? "number" : "text"}
              min={preferenceFields[field].kind === "number" ? "0" : undefined}
              value={weightedValue} onChange={event => setWeightedValue(event.target.value)} required />}
          </label>
          <label>Importance (1–5)<input type="number" min="1" max="5" step="1"
            value={weight} onChange={event => setWeight(event.target.value)} required /></label>
          {preferenceFields[field].kind === "number" && <label>Direction
            <select value={direction} onChange={event => setDirection(event.target.value as WeightedPreference["direction"])}>
              <option value="match">Prefer near this value</option>
              <option value="prefer_more">Prefer more</option>
              <option value="prefer_less">Prefer less</option>
            </select>
          </label>}
          <button type="submit" disabled={busy}>Add preference</button>
        </form>
        {ownValidation.weightedPreferences.map(preference => <p key={preference.id}>
          {preferenceFields[preference.field].label}: {preference.direction} {String(preference.desiredValue)}
          {" · "}importance {preference.weight}/5{" "}
          <button type="button" disabled={busy} onClick={() => void savePreferences(
            ownValidation.hardConstraints,
            ownValidation.weightedPreferences.filter(item => item.id !== preference.id),
          )}>Remove</button>
        </p>)}
        <button type="button" disabled={busy || (!ownValidation.hardConstraints.length && !ownValidation.weightedPreferences.length)}
          onClick={() => void savePreferences([], [], false, "unknown")}>
          Reset and make my preferences private
        </button>
      </details>

      <details>
        <summary>Your private budget and destinations</summary>
        <p>Only you can read these fields. They never enter household scoring or shared affordability summaries.</p>
        <form className="group-form" onSubmit={savePrivateInputs}>
          <label>Private maximum weekly contribution (£)
            <input inputMode="decimal" value={privateLimit} onChange={event => setPrivateLimit(event.target.value)} placeholder="Optional" />
          </label>
          <label>Private destinations (one per line)
            <textarea value={privateDestinations} onChange={event => setPrivateDestinations(event.target.value)}
              rows={3} maxLength={1000} placeholder="Optional" />
          </label>
          <button type="submit" disabled={busy}>Save private inputs</button>
          <button type="button" disabled={busy || !privateInputs} onClick={() => void clearPrivateInputs()}>
            Delete private inputs
          </button>
        </form>
      </details>

      <section aria-labelledby="collective-suitability-title">
        <h3 id="collective-suitability-title">Collective suitability and conflicts</h3>
        <h4>Shared affordability indicators</h4>
        <p>These are self-reported statuses only; individual budget amounts remain private.</p>
        <ul>{memberIds.map(memberId => {
          const row = preferenceRows.find(item => item.user_id === memberId);
          const status = row?.share_preferences ? row.affordability_status ?? "unknown" : "unknown";
          return <li key={memberId}>Member {memberId.slice(0, 8)}: {
            status === "within" ? "reports proposed shares within their private budget" :
              status === "over" ? "reports proposed shares above their private budget" : "no affordability status shared"
          }</li>;
        })}</ul>
        <label>Fairness weighting
          <select value={fairness} onChange={event => setFairness(event.target.value)}>
            <option value="0">Average member score</option>
            <option value="0.5">Balanced average and least-satisfied member</option>
            <option value="1">Prioritise the least-satisfied member</option>
          </select>
        </label>
        {conflicts.length === 0 ? <p>No conflicts found among shared hard requirements.</p> : (
          <ul>{conflicts.map(conflict => <li key={conflict.field}>
            <strong>{conflict.description}</strong> {conflict.compromise}
          </li>)}</ul>
        )}
        {invalidPreferenceMembers.length > 0 && <p role="alert">
          Preferences from {invalidPreferenceMembers.map(id => id.slice(0, 8)).join(", ")} are invalid and were excluded from scoring.
        </p>}
        {invalidRequirements.length > 0 && <p role="alert">
          {invalidRequirements.length} shared requirement proposal(s) could not be evaluated because their stored values are invalid.
        </p>}
        {evaluations.map(({ comparison, option, side, result }) => (
          <article className="household-candidate" key={`${comparison.id}-${side}`}>
            <h4>{comparison.title}: option {side} · {option.displayName}</h4>
            <p>
              Collective suitability: {result.collectiveSuitability === null
                ? "not enough shared preferences to score" : `${result.collectiveSuitability}/100`}
              {" · "}{result.scoredMembers} of {result.memberCount} members scored
            </p>
            <ul>{result.memberResults.map(item => <li key={item.memberId}>
              Member {item.memberId.slice(0, 8)}: {item.decision.suitabilityScore === null
                ? "no score (no usable explicit preferences)" : `${item.decision.suitabilityScore}/100`}
              {item.decision.constraints.length > 0 && ` · requirements: ${item.decision.constraints
                .map(constraint => `${constraint.field} ${constraint.status}`).join(", ")}`}
            </li>)}</ul>
            {result.sharedRequirementResults.map(item => <p key={item.id}>
              Agreed requirement for {item.field}: {item.status}
              {item.satisfied === null ? " · property information is unknown or not agreed" :
                item.satisfied ? " · satisfied" : " · violated"}
            </p>)}
          </article>
        ))}
      </section>

      <section aria-labelledby="shared-requirements-title">
        <h3 id="shared-requirements-title">Agreed shared requirements</h3>
        <p>Proposals do not apply until everyone agrees. Individual requirements are never changed.</p>
        <form className="group-form" onSubmit={proposeRequirement}>
          <label>Attribute<select value={requirementField}
            onChange={event => setRequirementField(event.target.value as PreferenceField)}>
            {fields.map(item => <option key={item} value={item}>{preferenceFields[item].label}</option>)}
          </select></label>
          <label>Rule<select value={requirementOperator}
            onChange={event => setRequirementOperator(event.target.value as ConstraintOperator)}>
            {operators.filter(item => preferenceFields[requirementField].kind === "number" || item === "equals")
              .map(item => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
          </select></label>
          <label>Value
            {preferenceFields[requirementField].kind === "boolean" ? (
              <select value={requirementValue} onChange={event => setRequirementValue(event.target.value)} required>
                <option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option>
              </select>
            ) : <input type={preferenceFields[requirementField].kind === "number" ? "number" : "text"}
              min={preferenceFields[requirementField].kind === "number" ? "0" : undefined}
              value={requirementValue} onChange={event => setRequirementValue(event.target.value)} required />}
          </label>
          <button type="submit" disabled={busy}>Propose requirement</button>
        </form>
        {sharedRequirements.map(requirement => {
          const ownVote = requirement.approvals.find(vote => vote.memberId === userId);
          const agreedCount = requirement.approvals.filter(vote => vote.agreed).length;
          return <article className="household-candidate" key={requirement.id}>
            <p>{requirement.constraint.field} {requirement.constraint.operator.replaceAll("_", " ")} {String(requirement.constraint.value)}
              {" · "}{requirement.createdBy === userId ? "proposed by you" : `proposed by ${requirement.createdBy.slice(0, 8)}`}
              {" · "}{agreedCount}/{memberIds.length} agreed
            </p>
            <button type="button" disabled={busy} onClick={() => void saveRequirementVote(requirement.id, true)}>Agree</button>
            <button type="button" disabled={busy} onClick={() => void saveRequirementVote(requirement.id, false)}>Do not agree</button>
            {ownVote && <span> Your response: {ownVote.agreed ? "agree" : "do not agree"}.</span>}
          </article>;
        })}
      </section>

      <section aria-labelledby="group-votes-title">
        <h3 id="group-votes-title">Explicit comparison votes</h3>
        {comparisons.map(comparison => {
          const ownVote = comparisonVotes.find(vote =>
            vote.comparison_id === comparison.id && vote.user_id === userId);
          const ownShortlist = shortlists.find(item =>
            item.comparison_id === comparison.id && item.user_id === userId);
          const countA = comparisonVotes.filter(vote =>
            vote.comparison_id === comparison.id && vote.selected_option === "A").length;
          const countB = comparisonVotes.filter(vote =>
            vote.comparison_id === comparison.id && vote.selected_option === "B").length;
          const comparisonComments = discussions.filter(comment => comment.comparison_id === comparison.id);
          return <article className="household-candidate" key={comparison.id}>
            <h4>{comparison.title}</h4>
            <p>Option A: {countA} votes · Option B: {countB} votes. Votes record each member’s choice; they do not decide for anyone.</p>
            <label>Your vote<select aria-label={`Your vote for ${comparison.title}`}
              value={ownVote?.selected_option ?? ""}
              onChange={event => {
                if (event.target.value === "A" || event.target.value === "B")
                  void saveComparisonVote(comparison.id, event.target.value);
              }}>
              <option value="">No vote</option><option value="A">Option A</option><option value="B">Option B</option>
            </select></label>
            <label>Your shortlist<select aria-label={`Your shortlist for ${comparison.title}`}
              value={ownShortlist?.selected_option ?? ""}
              onChange={event => {
                if (event.target.value === "" || event.target.value === "A" || event.target.value === "B")
                  void saveShortlist(comparison.id, event.target.value);
              }}>
              <option value="">Not shortlisted</option><option value="A">Shortlist option A</option>
              <option value="B">Shortlist option B</option>
            </select></label>
            <p>{shortlists.filter(item => item.comparison_id === comparison.id && item.selected_option === "A").length} members shortlisted A · {
              shortlists.filter(item => item.comparison_id === comparison.id && item.selected_option === "B").length} shortlisted B</p>
            <h4>Discussion</h4>
            {comparisonComments.map(comment => <div key={comment.id}>
              <p><strong>{comment.created_by === userId ? "You" : `Member ${comment.created_by.slice(0, 8)}`}:</strong> {comment.body}</p>
              {comment.created_by === userId && <button type="button" disabled={busy}
                onClick={() => void removeDiscussion(comment.id)}>Remove message</button>}
            </div>)}
            <form className="group-form" onSubmit={event => void addDiscussion(event, comparison.id)}>
              <label>Add to this discussion
                <textarea rows={3} maxLength={2000}
                  value={discussionDrafts[comparison.id] ?? ""}
                  onChange={event => setDiscussionDrafts(current => ({
                    ...current, [comparison.id]: event.target.value,
                  }))} required />
              </label>
              <button type="submit" disabled={busy}>Post message</button>
            </form>
          </article>;
        })}
      </section>

      <section aria-labelledby="viewings-title">
        <h3 id="viewings-title">Viewing schedule</h3>
        <p>Propose a time for a shared comparison, then record each member’s availability.</p>
        {comparisons.length > 0 ? <form className="group-form" onSubmit={createViewing}>
          <label>Comparison<select value={viewingComparisonId}
            onChange={event => setViewingComparisonId(event.target.value)} required>
            <option value="">Choose a comparison</option>
            {comparisons.map(comparison => <option key={comparison.id} value={comparison.id}>
              {comparison.title}
            </option>)}
          </select></label>
          <label>Proposed date and time<input type="datetime-local" value={viewingStart}
            onChange={event => setViewingStart(event.target.value)} required /></label>
          <label>Notes (optional)<textarea rows={2} maxLength={1000} value={viewingNotes}
            onChange={event => setViewingNotes(event.target.value)} /></label>
          <button type="submit" disabled={busy}>Propose viewing</button>
        </form> : <p>Add a group comparison before proposing a viewing.</p>}
        {viewings.map(viewing => {
          const responses = viewingResponses.filter(item => item.viewing_id === viewing.id);
          const ownResponse = responses.find(item => item.user_id === userId);
          const comparison = comparisons.find(item => item.id === viewing.comparison_id);
          const date = new Date(viewing.starts_at);
          const label = Number.isFinite(date.getTime()) ? date.toLocaleString() : "Scheduled time unavailable";
          return <article className="household-candidate" key={viewing.id}>
            <h4>{comparison?.title ?? "Group viewing"} · {label}</h4>
            {viewing.notes && <p>{viewing.notes}</p>}
            <p>{responses.filter(item => item.response === "attending").length} attending · {
              responses.filter(item => item.response === "maybe").length} maybe · {
              responses.filter(item => item.response === "unable").length} unable</p>
            <p>Your availability: {ownResponse?.response.replace("_", " ") ?? "not responded"}</p>
            <div className="flat-actions">
              <button type="button" disabled={busy} onClick={() => void respondToViewing(viewing.id, "attending")}>I can attend</button>
              <button type="button" disabled={busy} onClick={() => void respondToViewing(viewing.id, "maybe")}>Maybe</button>
              <button type="button" disabled={busy} onClick={() => void respondToViewing(viewing.id, "unable")}>I cannot attend</button>
            </div>
          </article>;
        })}
      </section>

      <section aria-labelledby="allocations-title">
        <h3 id="allocations-title">Expense and room allocations</h3>
        <p>Amounts use GBP minor units. A proposal is not final until every current member agrees.</p>
        <form className="group-form" onSubmit={createAllocation}>
          <label>Total weekly expense (£)
            <input inputMode="decimal" value={allocationTotal}
              onChange={event => setAllocationTotal(event.target.value)} required />
          </label>
          <label>Allocation method<select value={allocationMode}
            onChange={event => setAllocationMode(event.target.value as AllocationMode)}>
            <option value="equal">Equal shares</option><option value="custom">Custom shares</option>
            <option value="room">Room-based shares</option>
          </select></label>
          {allocationMode !== "equal" && memberIds.map(memberId => <label key={memberId}>
            Member {memberId.slice(0, 8)} share (£)
            <input inputMode="decimal" value={requestedShares[memberId] ?? ""}
              onChange={event => setRequestedShares(current => ({ ...current, [memberId]: event.target.value }))} required />
          </label>)}
          <button type="submit" disabled={busy}>Propose allocation</button>
        </form>
        {allocationPlans.map(({ id, plan }) => {
          const votes = allocationVotes.filter(vote => vote.allocation_id === id);
          const finalized = allocationApprovalsComplete(memberIds, votes.map(vote => ({
            memberId: vote.user_id,
            agreed: vote.agreed,
          })));
          const ownVote = votes.find(vote => vote.user_id === userId);
          return <article className="household-candidate" key={id}>
            <h4>{plan.mode.replaceAll("_", " ")} allocation · £{(plan.totalMinor / 100).toFixed(2)} per week</h4>
            <ul>{plan.shares.map(share => <li key={share.memberId}>
              Member {share.memberId.slice(0, 8)}: £{(share.amountMinor / 100).toFixed(2)}
            </li>)}</ul>
            <p>{finalized ? "Approved by every current member." :
              `${votes.filter(vote => vote.agreed).length}/${memberIds.length} members approved; not final.`}</p>
            <button type="button" disabled={busy} onClick={() => void saveAllocationVote(id, true)}>Approve</button>
            <button type="button" disabled={busy} onClick={() => void saveAllocationVote(id, false)}>Do not approve</button>
            {ownVote && <span> Your response: {ownVote.agreed ? "approve" : "do not approve"}.</span>}
          </article>;
        })}
      </section>
    </section>
  );
}
