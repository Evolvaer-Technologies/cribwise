"use client";

import { ImportanceScale, SavedImportance } from "./importance-scale";
import type { GroupTab } from "./group-tabs";
import { ViewingChecklist } from "./viewing-checklist";
import { PreferenceMeter } from "./preference-meter";
import { VoteMeter } from "./vote-meter";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  allocationApprovalsComplete,
  calculateHouseholdAllocation,
  detectHouseholdConflicts,
  evaluateHouseholdCandidate,
  majorityVoteBaseline,
  nonDominatedHouseholdCandidates,
  HOUSEHOLD_DECISION_VERSION,
  type AllocationMode,
  type HouseholdEvaluationModel,
  type HouseholdMemberPreferences,
  type SharedRequirement,
} from "../../lib/household-decision";
import {
  COMPARISON_ENGINE_VERSION,
  NORMALISATION_VERSION,
  comparisonObservation,
  listingCandidate,
} from "../../lib/comparison-decision";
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
  sourceUrl?: string;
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
  share_budget_for_affordability: boolean;
  hard_constraints: unknown;
  weighted_preferences: unknown;
  affordability_status: "within" | "over" | "unknown" | null;
  updated_at: string;
};
type PersonalProfile = {
  id: string;
  name: string;
  hard_constraints: unknown;
  weighted_preferences: unknown;
};
type PrivateInputs = {
  weekly_limit_minor: number | null;
  monthly_limit_minor: number | null;
  upfront_limit_minor: number | null;
  tenancy_limit_minor: number | null;
  tenancy_weeks: number | null;
  destinations: unknown;
};
type GroupProfile = { household_type: "couple" | "family" | "students" | "professionals" | "friends" | "other" };
type BudgetTotal = { minorUnits: number | null; contributors: number; complete: boolean };
type HouseholdBudgetTotals = {
  memberCount: number;
  weekly: BudgetTotal;
  monthly: BudgetTotal;
  upfront: BudgetTotal;
  tenancy: BudgetTotal & { weeks: number | null };
};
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

function ComparisonDiscussion({ title, comments, userId, busy, draft, edit, submit, remove, error }: {
  title: string;
  comments: DiscussionRow[];
  userId: string;
  busy: boolean;
  draft: string;
  edit: (value: string) => void;
  submit: (event: FormEvent<HTMLFormElement>) => void;
  remove: (id: string) => void;
  error?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const visible = expanded ? comments : comments.slice(-3);
  const days = visible.map(comment => {
    const sent = new Date(comment.created_at);
    return Number.isFinite(sent.getTime()) ? sent.toLocaleDateString("en-GB", { dateStyle: "medium" }) : "Date unavailable";
  });
  return <section className="comparison-chat" aria-label={`Discussion for ${title}`}>
    <h4>Discussion <span className="group-count">{comments.length}</span><small>Group only</small></h4>
    {comments.length > 3 && <button type="button" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>
      {expanded ? "Show latest three" : `Show ${comments.length - 3} earlier`}
    </button>}
    {!comments.length && <p>Start a conversation about these homes.</p>}
    <div role="log" aria-label="Comparison messages">
      {visible.map((comment, index) => {
        const mine = comment.created_by === userId;
        const sent = new Date(comment.created_at);
        return <Fragment key={comment.id}>
          {days[index] !== days[index - 1] && <div className="discussion-day">{days[index]}</div>}
          <div className="discussion-message" data-own={mine}>
          <small>{mine ? "You" : "Household member"}
            {Number.isFinite(sent.getTime()) && <time dateTime={comment.created_at}>
              {sent.toLocaleTimeString("en-GB", { timeStyle: "short" })}
            </time>}
          </small>
          <p>{comment.body}</p>
          {mine && (confirm === comment.id ? <div className="discussion-confirm">
            <span>Remove for everyone?</span>
            <button type="button" disabled={busy} onClick={() => {
              setConfirm(null);
              remove(comment.id);
            }}>Yes, remove</button>
            <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
          </div> : <button type="button" disabled={busy}
            onClick={() => setConfirm(comment.id)}>Remove message</button>)}
        </div></Fragment>;
      })}
    </div>
    {!draft && <div className="discussion-prompts" role="group" aria-label="Suggested replies">
      {["Are bills included?", "When can we view?"].map(text =>
        <button key={text} type="button" disabled={busy} onClick={() => {
          edit(text);
          input.current?.focus();
        }}>{text}</button>)}
    </div>}
    <form onSubmit={submit}>
      <textarea ref={input} aria-label="Add to this discussion" placeholder="Write to the group…"
        autoComplete="off" rows={2} maxLength={2000} value={draft} required readOnly={busy}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        onKeyDown={event => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!event.repeat && !busy && draft.trim()) event.currentTarget.form?.requestSubmit();
        }}
        onChange={event => edit(event.target.value)} />
      <button type="submit" disabled={busy || !draft.trim()} aria-label="Post message">
        Send
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M3 3l18 9-18 9 3-9zM6 12h15" />
        </svg>
      </button>
      {draft.length >= 1800 ? <small role="status">{2000 - draft.length} left</small>
        : <small className="discussion-shortcut">Ctrl or ⌘ + Enter to send</small>}
    </form>
    {error && <p role="alert">{error}</p>}
  </section>;
}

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
type DecisionSnapshotRow = {
  id: string;
  comparison_id: string;
  accepted_option: "A" | "B";
  decision_data: unknown;
  created_at: string;
};
type ViewingReminder = {
  id: string;
  viewing_id: string;
  remind_before_minutes: number;
  remind_at: string;
  acknowledged_at: string | null;
};
type ViewingObservation = {
  id: string;
  viewing_id: string;
  created_by: string;
  option_side: "A" | "B";
  observation: string;
  visibility: "private" | "group_shared";
};
type OutcomeFeedback = {
  id: string;
  snapshot_id: string;
  user_id: string;
  affordability: "within" | "stretched" | "over" | "unknown";
  commute_experience: "better" | "as_expected" | "worse" | "unknown";
  satisfaction: number | null;
  context: string;
  visibility: "private" | "group_shared";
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

function displayTarget(field: PreferenceField, value: unknown) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return [value, preferenceFields[field].unit].filter(part => part !== "").join(" ");
}

const outcomeLabels = {
  affordability: { within: "Within budget", stretched: "Stretched", over: "Over budget", unknown: "Skip" },
  commute_experience: { better: "Better than expected", as_expected: "As expected", worse: "Worse than expected", unknown: "Skip" },
};

function poundsToMinor(value: string): number | null {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount <= 1_000_000_000 ? amount : null;
}

function formatAggregateBudget(total: BudgetTotal): string {
  if (total.minorUnits === null) return "unknown";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" })
    .format(total.minorUnits / 100);
}

function fieldValue(field: PreferenceField, value: string): string | number | boolean {
  const kind = preferenceFields[field].kind;
  if (kind === "number") return value.trim() === "" ? Number.NaN : Number(value);
  if (kind === "boolean") return value === "true";
  return value.trim();
}

function parsePreferences(value: unknown): PreferenceRow[] {
  return rows<PreferenceRow>(value, [
    "group_id", "user_id", "share_preferences", "share_budget_for_affordability", "hard_constraints",
    "weighted_preferences", "affordability_status", "updated_at",
  ]).filter(item =>
    typeof item.group_id === "string" && typeof item.user_id === "string" &&
    typeof item.share_preferences === "boolean" &&
    typeof item.share_budget_for_affordability === "boolean" &&
    (item.affordability_status === null || ["within", "over", "unknown"].includes(item.affordability_status)),
  );
}

function parsePersonalProfiles(value: unknown): PersonalProfile[] {
  return rows<PersonalProfile>(value, ["id", "name", "hard_constraints", "weighted_preferences"])
    .filter(item => typeof item.id === "string" && typeof item.name === "string" &&
      validateHousingPreferences(item.hard_constraints, item.weighted_preferences).ok);
}

function parsePrivateInputs(value: unknown): PrivateInputs | null {
  const item = rows<PrivateInputs>(value, [
    "weekly_limit_minor", "monthly_limit_minor", "upfront_limit_minor",
    "tenancy_limit_minor", "tenancy_weeks", "destinations",
  ])[0];
  if (!item || [item.weekly_limit_minor, item.monthly_limit_minor, item.upfront_limit_minor,
    item.tenancy_limit_minor].some(amount => amount !== null &&
      (!Number.isSafeInteger(amount) || amount < 0)) ||
      (item.tenancy_weeks !== null && (!Number.isInteger(item.tenancy_weeks) ||
        item.tenancy_weeks < 1 || item.tenancy_weeks > 520))) return null;
  return item;
}

function parseHouseholdBudgetTotals(value: unknown): HouseholdBudgetTotals | null {
  if (!isRecord(value) || !Number.isInteger(value.memberCount) || Number(value.memberCount) < 1) return null;
  const parseTotal = (raw: unknown): BudgetTotal | null => {
    if (!isRecord(raw) ||
      !(raw.minorUnits === null || (Number.isSafeInteger(raw.minorUnits) && Number(raw.minorUnits) >= 0)) ||
      !Number.isInteger(raw.contributors) || Number(raw.contributors) < 0 ||
      typeof raw.complete !== "boolean") return null;
    return {
      minorUnits: raw.minorUnits === null ? null : Number(raw.minorUnits),
      contributors: Number(raw.contributors),
      complete: raw.complete,
    };
  };
  const weekly = parseTotal(value.weekly);
  const monthly = parseTotal(value.monthly);
  const upfront = parseTotal(value.upfront);
  const tenancy = parseTotal(value.tenancy);
  if (!weekly || !monthly || !upfront || !tenancy ||
      !isRecord(value.tenancy) ||
      !(value.tenancy.weeks === null || Number.isInteger(value.tenancy.weeks))) return null;
  return {
    memberCount: Number(value.memberCount),
    weekly, monthly, upfront,
    tenancy: { ...tenancy, weeks: value.tenancy.weeks === null ? null : Number(value.tenancy.weeks) },
  };
}

function snapshotSummary(value: unknown, side: DecisionSnapshotRow["accepted_option"]): { title: string; selectedProperty: string; version: string } {
  if (!isRecord(value)) return { title: "Previous comparison", selectedProperty: "", version: "unknown" };
  const comparison = isRecord(value.comparison) ? value.comparison : {};
  const selectedOption = side === "A" ? comparison.optionA : comparison.optionB;
  return {
    title: typeof comparison.title === "string" ? comparison.title : "Previous comparison",
    selectedProperty: isRecord(selectedOption) && typeof selectedOption.displayName === "string"
      ? selectedOption.displayName : "",
    version: typeof value.householdDecisionVersion === "string"
      ? value.householdDecisionVersion : "unknown",
  };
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
  if (!isRecord(value) || !["equal", "custom", "room", "proportional", "hybrid"].includes(String(value.mode)) ||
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
  tab,
  groupId,
  groupOwnerId,
  memberIds,
  comparisons,
  userId,
}: {
  tab?: GroupTab;
  groupId: string;
  groupOwnerId: string;
  memberIds: string[];
  comparisons: Comparison[];
  userId: string;
}) {
  const [preferenceRows, setPreferenceRows] = useState<PreferenceRow[]>([]);
  const [groupProfile, setGroupProfile] = useState<GroupProfile>({ household_type: "other" });
  const [groupProfileExists, setGroupProfileExists] = useState(false);
  const [householdBudgetTotals, setHouseholdBudgetTotals] = useState<HouseholdBudgetTotals | null>(null);
  const [personalProfiles, setPersonalProfiles] = useState<PersonalProfile[]>([]);
  const [selectedHousingProfile, setSelectedHousingProfile] = useState("");
  const budgetEdited = useRef(false);
  const [privateInputs, setPrivateInputs] = useState<PrivateInputs | null>(null);
  const [requirementRows, setRequirementRows] = useState<RequirementRow[]>([]);
  const [requirementVotes, setRequirementVotes] = useState<RequirementVote[]>([]);
  const [voteState, setVoteState] = useState<"loading" | "ready" | "error">("loading");
  const [comparisonVotes, setComparisonVotes] = useState<ComparisonVote[]>([]);
  const [allocationRows, setAllocationRows] = useState<AllocationRow[]>([]);
  const [allocationVotes, setAllocationVotes] = useState<AllocationVote[]>([]);
  const [shortlists, setShortlists] = useState<ShortlistRow[]>([]);
  const [discussions, setDiscussions] = useState<DiscussionRow[]>([]);
  const [viewings, setViewings] = useState<ViewingRow[]>([]);
  const [viewingResponses, setViewingResponses] = useState<ViewingResponse[]>([]);
  const [decisionSnapshots, setDecisionSnapshots] = useState<DecisionSnapshotRow[]>([]);
  const [viewingReminders, setViewingReminders] = useState<ViewingReminder[]>([]);
  const [viewingObservations, setViewingObservations] = useState<ViewingObservation[]>([]);
  const [outcomeFeedback, setOutcomeFeedback] = useState<OutcomeFeedback[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [field, setField] = useState<PreferenceField>("weekly_rent");
  const [operator, setOperator] = useState<ConstraintOperator>("at_most");
  const [value, setValue] = useState("");
  const [priorityField, setPriorityField] = useState<PreferenceField>("weekly_rent");
  const [weightedValue, setWeightedValue] = useState("");
  const [weight, setWeight] = useState("3");
  const [direction, setDirection] = useState<WeightedPreference["direction"]>("match");
  const [sharePreferences, setSharePreferences] = useState(false);
  const [affordabilityStatus, setAffordabilityStatus] = useState<"within" | "over" | "unknown">("unknown");
  const [privateLimit, setPrivateLimit] = useState("");
  const [privateMonthlyLimit, setPrivateMonthlyLimit] = useState("");
  const [privateUpfrontLimit, setPrivateUpfrontLimit] = useState("");
  const [privateTenancyLimit, setPrivateTenancyLimit] = useState("");
  const [privateTenancyWeeks, setPrivateTenancyWeeks] = useState("");
  const [shareBudget, setShareBudget] = useState(false);
  const [privateDestinations, setPrivateDestinations] = useState("");
  const [evaluationModel, setEvaluationModel] = useState<HouseholdEvaluationModel>("balanced");
  const [requirementField, setRequirementField] = useState<PreferenceField>("weekly_rent");
  const [requirementOperator, setRequirementOperator] = useState<ConstraintOperator>("at_most");
  const [requirementValue, setRequirementValue] = useState("");
  const [allocationTotal, setAllocationTotal] = useState("");
  const [allocationMode, setAllocationMode] = useState<AllocationMode>("equal");
  const [requestedShares, setRequestedShares] = useState<Record<string, string>>({});
  const [discussionError, setDiscussionError] = useState<{ id: string; text: string } | null>(null);
  const [discussionDrafts, setDiscussionDrafts] = useState<Record<string, string>>({});
  const [viewingComparisonId, setViewingComparisonId] = useState("");
  const [viewingStart, setViewingStart] = useState("");
  const [viewingNotes, setViewingNotes] = useState("");
  const [viewingObservationDrafts, setViewingObservationDrafts] = useState<Record<string, string>>({});
  const [viewingObservationVisibility, setViewingObservationVisibility] =
    useState<Record<string, "private" | "group_shared">>({});
  const [viewingObservationSides, setViewingObservationSides] = useState<Record<string, "A" | "B">>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, {
    affordability: OutcomeFeedback["affordability"];
    commute_experience: OutcomeFeedback["commute_experience"];
    satisfaction: string;
    context: string;
    visibility: OutcomeFeedback["visibility"];
  }>>({});
  const membersKey = memberIds.join("|");
  const proposal = useRef<HTMLDetailsElement>(null);
  const now = Date.now();
  const memberLabel = (memberId: string) => memberId === userId
    ? "You"
    : `Household member ${memberIds.indexOf(memberId) + 1}`;

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let cancelled = false;
    const load = async () => {
      const [preferences, privateResult, requirements, requirementVoteRows, comparisonVoteRows, allocations,
        allocationVoteRows, profiles, shortlistRows, discussionRows, viewingRows, viewingResponseRows,
        groupProfileResult, budgetTotalsResult, decisionSnapshotRows, reminderRows,
        observationRows, feedbackRows] =
        await Promise.all([
          client.from("cribwise_group_member_preferences").select(
            "group_id,user_id,share_preferences,share_budget_for_affordability,hard_constraints,weighted_preferences,affordability_status",
          ).eq("group_id", groupId),
          client.from("cribwise_group_private_inputs").select(
            "weekly_limit_minor,monthly_limit_minor,upfront_limit_minor,tenancy_limit_minor,tenancy_weeks,destinations",
          )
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
          client.from("cribwise_group_profiles").select("household_type")
            .eq("group_id", groupId),
          client.rpc("get_cribwise_group_budget_totals", { p_group_id: groupId }),
          client.from("cribwise_group_decision_snapshots")
            .select("id,comparison_id,accepted_option,decision_data,created_at").eq("group_id", groupId)
            .order("created_at", { ascending: false }),
          client.from("cribwise_group_viewing_reminders")
            .select("id,viewing_id,remind_before_minutes,remind_at,acknowledged_at")
            .eq("group_id", groupId).eq("user_id", userId),
          client.from("cribwise_group_viewing_observations")
            .select("id,viewing_id,created_by,option_side,observation,visibility").eq("group_id", groupId),
          client.from("cribwise_group_outcome_feedback")
            .select("id,snapshot_id,user_id,affordability,commute_experience,satisfaction,context,visibility")
            .eq("group_id", groupId),
        ]);
      const error = [preferences, privateResult, requirements, requirementVoteRows,
        comparisonVoteRows, allocations, allocationVoteRows, profiles, shortlistRows, discussionRows,
        viewingRows, viewingResponseRows, groupProfileResult, budgetTotalsResult,
        decisionSnapshotRows, reminderRows, observationRows, feedbackRows]
        .find(result => result.error)?.error;
      if (cancelled) return;
      if (error) {
        setVoteState("error");
        setMessage(`Could not load household decisions: ${error.message}`);
        return;
      }
      setPreferenceRows(parsePreferences(preferences.data));
      const savedGroupProfile = Array.isArray(groupProfileResult.data) ? groupProfileResult.data[0] : null;
      setGroupProfileExists(Boolean(savedGroupProfile));
      if (savedGroupProfile && ["couple", "family", "students", "professionals", "friends", "other"]
        .includes(savedGroupProfile.household_type))
        setGroupProfile({ household_type: savedGroupProfile.household_type as GroupProfile["household_type"] });
      setHouseholdBudgetTotals(parseHouseholdBudgetTotals(budgetTotalsResult.data));
      setPersonalProfiles(parsePersonalProfiles(profiles.data));
      setPrivateInputs(parsePrivateInputs(privateResult.data));
      setRequirementRows(rows<RequirementRow>(requirements.data, ["id", "created_by", "requirement"]));
      setRequirementVotes(rows<RequirementVote>(requirementVoteRows.data, ["requirement_id", "user_id", "agreed"]));
      setVoteState("ready");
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
      setDecisionSnapshots(rows<DecisionSnapshotRow>(decisionSnapshotRows.data,
        ["id", "comparison_id", "accepted_option", "decision_data", "created_at"]));
      setViewingReminders(rows<ViewingReminder>(reminderRows.data,
        ["id", "viewing_id", "remind_before_minutes", "remind_at", "acknowledged_at"]));
      setViewingObservations(rows<ViewingObservation>(observationRows.data,
        ["id", "viewing_id", "created_by", "option_side", "observation", "visibility"]));
      setOutcomeFeedback(rows<OutcomeFeedback>(feedbackRows.data,
        ["id", "snapshot_id", "user_id", "affordability", "commute_experience", "satisfaction", "context", "visibility"]));
      const own = parsePreferences(preferences.data).find(item => item.user_id === userId);
      setSharePreferences(own?.share_preferences ?? false);
      setShareBudget(own?.share_budget_for_affordability ?? false);
      setAffordabilityStatus(own?.affordability_status ?? "unknown");
      if (budgetEdited.current) return;
      const privateData = parsePrivateInputs(privateResult.data);
      setPrivateLimit(privateData?.weekly_limit_minor === null || !privateData
        ? "" : (privateData.weekly_limit_minor / 100).toFixed(2));
      setPrivateMonthlyLimit(privateData?.monthly_limit_minor === null || !privateData
        ? "" : (privateData.monthly_limit_minor / 100).toFixed(2));
      setPrivateUpfrontLimit(privateData?.upfront_limit_minor === null || !privateData
        ? "" : (privateData.upfront_limit_minor / 100).toFixed(2));
      setPrivateTenancyLimit(privateData?.tenancy_limit_minor === null || !privateData
        ? "" : (privateData.tenancy_limit_minor / 100).toFixed(2));
      setPrivateTenancyWeeks(privateData?.tenancy_weeks === null || !privateData
        ? "" : String(privateData.tenancy_weeks));
      setPrivateDestinations(Array.isArray(privateData?.destinations)
        ? privateData.destinations.flatMap(item => isRecord(item) && typeof item.label === "string" ? [item.label] : []).join("\n")
        : "");
    };
    void load();
    return () => { cancelled = true; };
  }, [groupId, userId, revision, membersKey]);

  const reports = memberIds.map(id => preferenceRows.find(row =>
    row.user_id === id && row.share_preferences)?.affordability_status);
  const within = reports.filter(status => status === "within").length;
  const over = reports.filter(status => status === "over").length;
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
  const candidates = comparisons.flatMap(comparison => [
    { comparison, option: comparison.option_a, side: "A" as const },
    { comparison, option: comparison.option_b, side: "B" as const },
  ]);
  const baseEvaluations = candidates.map(({ comparison, option, side }) => {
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
      result: evaluateHouseholdCandidate(candidate, householdPreferences, sharedRequirements, evaluationModel),
    };
  });
  const evaluations = baseEvaluations.map(item => {
    const peers = baseEvaluations.filter(peer => peer.comparison.id === item.comparison.id);
    return {
      ...item,
      nonDominated: nonDominatedHouseholdCandidates(peers.map(peer => peer.result))
        .includes(item.result.candidateId),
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
    budgetShared = shareBudget,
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
      share_budget_for_affordability: budgetShared,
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
    if (await savePreferences([...ownValidation.hardConstraints, next], ownValidation.weightedPreferences)) setValue("");
  }

  async function addWeightedPreference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedWeight = Number(weight);
    const next = {
      id: crypto.randomUUID(),
      field: priorityField,
      desiredValue: fieldValue(priorityField, weightedValue),
      weight: parsedWeight,
      direction: preferenceFields[priorityField].kind === "number" ? direction : "match",
      source: "explicit",
    } satisfies WeightedPreference;
    if (await savePreferences(ownValidation.hardConstraints, [...ownValidation.weightedPreferences, next])) setWeightedValue("");
  }

  async function savePrivateInputs(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const parseOptionalMoney = (raw: string) => raw.trim() ? poundsToMinor(raw.trim()) : null;
    const weekly = parseOptionalMoney(privateLimit);
    const monthly = parseOptionalMoney(privateMonthlyLimit);
    const upfront = parseOptionalMoney(privateUpfrontLimit);
    const tenancy = parseOptionalMoney(privateTenancyLimit);
    if ([privateLimit, privateMonthlyLimit, privateUpfrontLimit, privateTenancyLimit]
      .some((raw, index) => raw.trim() !== "" &&
        [weekly, monthly, upfront, tenancy][index] === null))
      return setMessage("Enter each budget using up to two decimal places.");
    const tenancyWeeks = privateTenancyWeeks.trim() ? Number(privateTenancyWeeks) : null;
    if ((tenancy !== null && (tenancyWeeks === null || !Number.isInteger(tenancyWeeks) ||
        tenancyWeeks < 1 || tenancyWeeks > 520)) ||
        (tenancy === null && tenancyWeeks !== null))
      return setMessage("Set a tenancy budget period from 1 to 520 weeks, and only when providing a tenancy budget.");
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_private_inputs").upsert({
      group_id: groupId,
      user_id: userId,
      weekly_limit_minor: weekly,
      monthly_limit_minor: monthly,
      upfront_limit_minor: upfront,
      tenancy_limit_minor: tenancy,
      tenancy_weeks: tenancyWeeks,
      destinations: privateDestinations.split("\n").map(label => label.trim()).filter(Boolean)
        .slice(0, 8).map(label => ({ label: label.slice(0, 120) })),
    }, { onConflict: "group_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not save private inputs: ${error.message}`);
    else {
      budgetEdited.current = false;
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
      budgetEdited.current = false;
      setPrivateLimit("");
      setPrivateMonthlyLimit("");
      setPrivateUpfrontLimit("");
      setPrivateTenancyLimit("");
      setPrivateTenancyWeeks("");
      setPrivateDestinations("");
      setMessage("Your private budget and destinations were deleted.");
      setRevision(value => value + 1);
    }
  }

  async function saveHouseholdType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || userId !== groupOwnerId) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_profiles").upsert({
      group_id: groupId,
      household_type: groupProfile.household_type,
    }, { onConflict: "group_id" });
    setBusy(false);
    if (error) setMessage(`Could not save household configuration: ${error.message}`);
    else {
      setGroupProfileExists(true);
      setMessage("Household type updated.");
    }
  }

  async function clearHouseholdType() {
    if (!supabase || userId !== groupOwnerId) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_profiles").delete().eq("group_id", groupId);
    setBusy(false);
    if (error) setMessage(`Could not clear household configuration: ${error.message}`);
    else {
      setGroupProfileExists(false);
      setGroupProfile({ household_type: "other" });
      setMessage("Household type configuration cleared.");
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
    if (busy) return;
    setDiscussionError(null);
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
    if (error) setDiscussionError({ id: comparisonId, text: "Couldn’t post. Your draft is here to retry." });
    else {
      setDiscussionDrafts(current => ({ ...current, [comparisonId]: "" }));
      setRevision(value => value + 1);
    }
  }

  async function removeDiscussion(comparisonId: string, commentId: string) {
    if (!supabase || busy) return;
    setDiscussionError(null);
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_discussions")
      .delete().eq("id", commentId).eq("created_by", userId)
      .eq("group_id", groupId).eq("comparison_id", comparisonId);
    setBusy(false);
    if (error) setDiscussionError({ id: comparisonId, text: "Couldn’t remove this message. Try again." });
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

  async function saveViewingReminder(viewing: ViewingRow, minutes: number) {
    if (!supabase) return;
    if (!Number.isFinite(Date.parse(viewing.starts_at))) return setMessage("Scheduled time unavailable.");
    if (![15, 30, 60, 1440].includes(minutes)) return setMessage("Choose a supported reminder time.");
    const reminderAt = new Date(new Date(viewing.starts_at).getTime() - minutes * 60_000);
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_viewing_reminders").upsert({
      group_id: groupId,
      viewing_id: viewing.id,
      user_id: userId,
      remind_before_minutes: minutes,
      remind_at: reminderAt.toISOString(),
      acknowledged_at: null,
    }, { onConflict: "viewing_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not set your in-app viewing reminder: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function acknowledgeViewingReminder(reminderId: string) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_viewing_reminders")
      .update({ acknowledged_at: new Date().toISOString() })
      .eq("id", reminderId).eq("user_id", userId);
    setBusy(false);
    if (error) setMessage(`Could not dismiss your viewing reminder: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function removeViewingReminder(reminderId: string) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_viewing_reminders")
      .delete().eq("id", reminderId).eq("user_id", userId);
    setBusy(false);
    if (error) setMessage(`Could not remove your in-app viewing reminder: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function addViewingObservation(event: FormEvent<HTMLFormElement>, viewingId: string, side: "A" | "B") {
    event.preventDefault();
    if (!supabase) return;
    const observation = viewingObservationDrafts[viewingId]?.trim() ?? "";
    if (!observation || observation.length > 2000)
      return setMessage("Enter a viewing observation of 1–2,000 characters.");
    const visibility = viewingObservationVisibility[viewingId] ?? "private";
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_viewing_observations").insert({
      group_id: groupId,
      viewing_id: viewingId,
      created_by: userId,
      option_side: side,
      observation,
      visibility,
    });
    setBusy(false);
    if (error) setMessage(`Could not save your viewing observation: ${error.message}`);
    else {
      setViewingObservationDrafts(current => ({ ...current, [viewingId]: "" }));
      setViewingObservationVisibility(current => ({ ...current, [viewingId]: "private" }));
      setRevision(value => value + 1);
    }
  }

  async function removeViewingObservation(observationId: string) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_viewing_observations")
      .delete().eq("id", observationId).eq("created_by", userId);
    setBusy(false);
    if (error) setMessage(`Could not remove your viewing observation: ${error.message}`);
    else setRevision(value => value + 1);
  }

  async function saveOutcomeFeedback(event: FormEvent<HTMLFormElement>, snapshot: DecisionSnapshotRow,
    current: typeof feedbackDrafts[string]) {
    event.preventDefault();
    if (!supabase || busy) return;
    const context = current.context.trim();
    const satisfaction = current.satisfaction ? Number(current.satisfaction) : null;
    if (current.affordability === "unknown" && current.commute_experience === "unknown" &&
        satisfaction === null && !context)
      return setMessage("Add at least one outcome observation before saving feedback.");
    if (satisfaction !== null && (!Number.isInteger(satisfaction) || satisfaction < 1 || satisfaction > 5))
      return setMessage("Satisfaction must be rated from 1 to 5.");
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_outcome_feedback").upsert({
      group_id: groupId,
      snapshot_id: snapshot.id,
      user_id: userId,
      affordability: current.affordability,
      commute_experience: current.commute_experience,
      satisfaction,
      context,
      visibility: current.visibility,
    }, { onConflict: "snapshot_id,user_id" });
    setBusy(false);
    if (error) setMessage(`Could not save outcome feedback: ${error.message}`);
    else {
      setMessage(current.visibility === "private"
        ? "Your outcome feedback is saved privately."
        : "Your outcome feedback is shared with this group.");
      setRevision(value => value + 1);
    }
  }

  async function removeOutcomeFeedback(feedback: OutcomeFeedback) {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_outcome_feedback")
      .delete().eq("id", feedback.id).eq("user_id", userId);
    setBusy(false);
    if (error) setMessage(`Could not delete outcome feedback: ${error.message}`);
    else {
      setFeedbackDrafts(current => {
        const next = { ...current };
        delete next[feedback.snapshot_id];
        return next;
      });
      setOutcomeFeedback(current => current.filter(item => item.id !== feedback.id));
      setRevision(value => value + 1);
    }
  }

  async function saveDecisionSnapshot(comparison: Comparison, option: "A" | "B") {
    if (!supabase || memberIds.length === 0) return;
    const votes = comparisonVotes.filter(vote => vote.comparison_id === comparison.id);
    if (!memberIds.every(memberId =>
      votes.some(vote => vote.user_id === memberId && vote.selected_option === option)))
      return setMessage("A decision snapshot requires every current member to explicitly vote for the same option.");
    const comparisonEvaluations = evaluations.filter(item => item.comparison.id === comparison.id);
    const sharedPreferenceRows = preferenceRows.filter(row => row.share_preferences);
    const decisionData = {
      householdDecisionVersion: HOUSEHOLD_DECISION_VERSION,
      acceptedOption: option,
      comparison: {
        id: comparison.id,
        title: comparison.title,
        optionA: comparison.option_a,
        optionB: comparison.option_b,
      },
      sharedPreferences: sharedPreferenceRows.map((row, index) => ({
        householdMember: index + 1,
        hardConstraints: row.hard_constraints,
        weightedPreferences: row.weighted_preferences,
      })),
      preferenceVersions: sharedPreferenceRows.map((row, index) => ({
        householdMember: index + 1,
        updatedAt: row.updated_at,
      })),
      results: comparisonEvaluations.map(item => ({
        candidateId: item.result.candidateId,
        collectiveSuitability: item.result.collectiveSuitability,
        meanSuitability: item.result.meanSuitability,
        minimumSuitability: item.result.minimumSuitability,
        evaluationModel: item.result.evaluationModel,
        mandatoryStatus: item.result.mandatoryStatus,
        evidenceCoverage: item.result.evidenceCoverage,
        limitations: item.result.limitations,
      })),
      evidenceReferences: [comparison.option_a, comparison.option_b].flatMap((home, index) =>
        home.sourceUrl ? [{ side: index === 0 ? "A" : "B", type: "listing_source", url: home.sourceUrl }] : []),
      calculationVersions: {
        householdDecision: HOUSEHOLD_DECISION_VERSION,
        comparisonDecision: COMPARISON_ENGINE_VERSION,
        normalisation: NORMALISATION_VERSION,
      },
    };
    setBusy(true);
    const { error } = await supabase.from("cribwise_group_decision_snapshots").insert({
      group_id: groupId,
      comparison_id: comparison.id,
      created_by: userId,
      accepted_option: option,
      decision_data: decisionData,
    });
    setBusy(false);
    if (error) setMessage(`Could not record the decision snapshot: ${error.message}`);
    else {
      setMessage("Unanimous decision snapshot recorded.");
      setRevision(value => value + 1);
    }
  }

  function previewAllocation(): AllocationPlan | string {
    if (!allocationTotal) return "Enter a weekly total to preview the split.";
    const totalMinor = poundsToMinor(allocationTotal);
    if (totalMinor === null) return "Enter a total using up to two decimal places.";
    const sharesMinor: Record<string, number> = {};
    for (const memberId of memberIds) {
      if (allocationMode === "equal") continue;
      const raw = requestedShares[memberId] ?? "";
      const amount = allocationMode === "proportional"
        ? (/^\d{1,9}$/.test(raw) ? Number(raw) : null)
        : poundsToMinor(raw);
      if (amount === null || !Number.isSafeInteger(amount))
        return allocationMode === "proportional"
          ? "Enter a whole-number weight for every member."
          : "Enter a share for every member, including any £0 shares.";
      sharesMinor[memberId] = amount;
    }
    try {
      return { mode: allocationMode, ...calculateHouseholdAllocation(memberIds, totalMinor, allocationMode, sharesMinor) };
    } catch (error) {
      return error instanceof Error ? error.message : "The allocation could not be calculated.";
    }
  }

  const preview = previewAllocation();

  function shareCards(plan: AllocationPlan, votes?: AllocationVote[]) {
    return <ul className="allocation-cards">{plan.shares.map(share => {
      const current = memberIds.includes(share.memberId);
      const response = votes?.find(vote => vote.user_id === share.memberId);
      return <li key={share.memberId}>
        <span>{current ? memberLabel(share.memberId) : "Former member"}</span>
        <strong>£{(share.amountMinor / 100).toFixed(2)}</strong>
        {plan.totalMinor > 0 && <small>{(100 * share.amountMinor / plan.totalMinor).toFixed(1)}% of weekly cost</small>}
        <div aria-hidden="true">
          <span style={{ width: (100 * share.amountMinor / Math.max(1, plan.totalMinor)) + "%" }} />
        </div>
        {votes && current && <small data-agreed={response?.agreed}>
          {!response ? "Awaiting response" : response.agreed ? "Approved" : "Not approved"}
        </small>}
      </li>;
    })}</ul>;
  }

  async function createAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy || typeof preview === "string") return;
    const plan = preview;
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
      setRequestedShares({});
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
    <div className="household-decision">
      {message && <p className="group-message" role="status">{message}</p>}
      <div hidden={!!tab && tab !== "Members"}>
      <section className="group-form" aria-labelledby="household-profile-title">
        <h3 id="household-profile-title">Household profile</h3>
        {userId === groupOwnerId ? <form onSubmit={saveHouseholdType}>
        <label>Living arrangement
          <select value={groupProfile.household_type} disabled={busy}
            onChange={event => setGroupProfile({
              household_type: event.target.value as GroupProfile["household_type"],
            })}>
            <option value="couple">Couple</option>
            <option value="family">Family</option>
            <option value="students">Students</option>
            <option value="professionals">Professionals</option>
            <option value="friends">Friends</option>
            <option value="other">Other shared household</option>
          </select>
        </label>
        <button type="submit" disabled={busy}>Save household profile</button>
        {groupProfileExists && <button type="button" disabled={busy} onClick={() => void clearHouseholdType()}>
          Clear optional household profile
        </button>}
      </form> : <p>{groupProfileExists
          ? `Living arrangement: ${groupProfile.household_type}`
          : "No household type has been set."}</p>}
      </section>
      </div>
      <div hidden={!!tab && tab !== "Homes"}>
      {comparisons.length > 0 && <ContextualAssistant
        key={`${groupId}:${comparisons[0].id}`}
        context={{ groupId, comparisonId: comparisons[0].id, topic: "weekly" }}
        heading="Ask about this household comparison"
      />}

      </div>
      <div hidden={!!tab && tab !== "Priorities"}>
      <details>
        <summary id="group-preferences">Your preferences for this group</summary>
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
        <p className="priority-visibility">{sharePreferences ? "Shared with this group" : "Private to you"}</p>
        <div className="priority-tools">
          <details>
            <summary>Must have</summary>
            <p>Set a requirement a home needs to meet.</p>
        <form className="group-form" onSubmit={addConstraint}>

          <label>Attribute<select value={field} onChange={event => {
            const next = event.target.value as PreferenceField;
            setField(next);
            setOperator(preferenceFields[next].kind === "number" ? "at_most" : "equals");
            setValue("");
          }}>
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
          </details>
          <details>
            <summary>Nice to have</summary>
            <p>Choose a preference and how strongly it matters.</p>
        <form className="group-form" onSubmit={addWeightedPreference}>
          <label>Preference attribute
            <select value={priorityField} onChange={event => {
              setPriorityField(event.target.value as PreferenceField);
              setWeightedValue("");
              setDirection("match");
            }}>
              {fields.map(item => <option key={item} value={item}>{preferenceFields[item].label}</option>)}
            </select>
          </label>
          <label>Desired value{preferenceFields[priorityField].unit ? ` (${preferenceFields[priorityField].unit})` : ""}
            {preferenceFields[priorityField].kind === "boolean" ? (
              <select value={weightedValue} onChange={event => setWeightedValue(event.target.value)} required>
                <option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option>
              </select>
            ) : <input type={preferenceFields[priorityField].kind === "number" ? "number" : "text"}
              min={preferenceFields[priorityField].kind === "number" ? "0" : undefined}
              value={weightedValue} onChange={event => setWeightedValue(event.target.value)} required />}
          </label>
          <ImportanceScale value={weight} onChange={setWeight} busy={busy} />
          {preferenceFields[priorityField].kind === "number" && <label>Direction
            <select value={direction} onChange={event => setDirection(event.target.value as WeightedPreference["direction"])}>
              <option value="match">Prefer near this value</option>
              <option value="prefer_more">Prefer more</option>
              <option value="prefer_less">Prefer less</option>
            </select>
          </label>}
          <button type="submit" disabled={busy}>Add preference</button>
        </form>
          </details>
        </div>
        <h3>Your saved preferences</h3>
        {ownValidation.hardConstraints.map(constraint => <div className="priority-card required-priority" key={constraint.id}>
          <strong>{preferenceFields[constraint.field].label}</strong>
          <span>Required · {constraint.operator.replaceAll("_", " ")} {displayTarget(constraint.field, constraint.value)}</span>
          {" "}<button type="button" disabled={busy} onClick={() => void savePreferences(
            ownValidation.hardConstraints.filter(item => item.id !== constraint.id),
            ownValidation.weightedPreferences,
          )}>Remove</button>
        </div>)}
        {ownValidation.weightedPreferences.map(preference => <div className="priority-card" key={`${groupId}-${userId}-${preference.id}-${preference.weight}`}>
          <strong>{preferenceFields[preference.field].label}</strong>
          <span>{preference.direction.replaceAll("_", " ")} · {displayTarget(preference.field, preference.desiredValue)}</span>
          <meter aria-label="Saved importance" min={0} max={5} value={preference.weight} />
          <SavedImportance weight={preference.weight} busy={busy} onSave={nextWeight => savePreferences(
            ownValidation.hardConstraints,
            ownValidation.weightedPreferences.map(item => item.id === preference.id
              ? { ...item, weight: nextWeight } : item),
          )} />
          <button type="button" disabled={busy} onClick={() => void savePreferences(
            ownValidation.hardConstraints,
            ownValidation.weightedPreferences.filter(item => item.id !== preference.id),
          )}>Remove</button>
        </div>)}
        {!ownValidation.hardConstraints.length && !ownValidation.weightedPreferences.length &&
          <p>No saved priorities yet.</p>}
        <button type="button" disabled={busy || (!ownValidation.hardConstraints.length &&
          !ownValidation.weightedPreferences.length && !sharePreferences && !shareBudget)}
          onClick={() => void savePreferences([], [], false, "unknown", false)}>
          Reset and make my preferences private
        </button>
      </details>

      </div>
      <div hidden={!!tab && tab !== "Budget"}>
      <details className="private-budget">
        <summary id="private-budget">Your private budget and destinations</summary>
        <div className="budget-consent">
          <strong data-sharing={shareBudget}>{shareBudget ? "Budget sharing on" : "Budget sharing off"}</strong>
          <p id="budget-sharing-note">Changes to sharing apply immediately to saved limits. Small groups may work out your amount. Destinations stay private.</p>
        <label className="group-check">
          <input type="checkbox" aria-describedby="budget-sharing-note" checked={shareBudget} disabled={busy}
            onChange={async event => {
              const share = event.target.checked;
              if (await savePreferences(
                ownValidation.hardConstraints, ownValidation.weightedPreferences,
                sharePreferences, affordabilityStatus, share,
              )) setShareBudget(share);
            }} />
          Include my saved limits in group totals
        </label>
        </div>
        <dl className="limit-preview" aria-label="Your limit preview">
          {[
            ["Weekly", privateLimit], ["Monthly", privateMonthlyLimit],
            ["Upfront", privateUpfrontLimit], ["Tenancy", privateTenancyLimit],
          ].map(([period, raw]) => {
            const amount = poundsToMinor(raw.trim());
            return <div key={period} data-set={amount !== null && !!raw.trim()}>
              <dt>{period}</dt>
              <dd>{!raw.trim() ? "Not set" : amount === null ? "Check amount" : `£${(amount / 100).toFixed(2)}`}</dd>
            </div>;
          })}
        </dl>
        <p>Leave unknown limits blank. {shareBudget && "Saving updates group totals."}</p>
        <form className="group-form" autoComplete="off" onChange={() => { budgetEdited.current = true; }}
          onSubmit={savePrivateInputs}>
          <fieldset disabled={busy}>
          <legend>Regular contributions</legend>
          <label>Private maximum weekly contribution (£)
            <input inputMode="decimal" value={privateLimit} onChange={event => setPrivateLimit(event.target.value)} placeholder="Optional" />
          </label>
          <label>Private maximum monthly contribution (£)
            <input inputMode="decimal" value={privateMonthlyLimit}
              onChange={event => setPrivateMonthlyLimit(event.target.value)} placeholder="Optional" />
          </label>
          </fieldset>
          <details onInvalidCapture={event => { event.currentTarget.open = true; }}>
          <summary>Move-in and tenancy</summary>
          <fieldset disabled={busy} aria-label="Move-in and tenancy limits">
          <label>Private upfront affordability (£)
            <input inputMode="decimal" value={privateUpfrontLimit}
              onChange={event => setPrivateUpfrontLimit(event.target.value)} placeholder="Optional" />
          </label>
          <label>Private tenancy-period affordability (£)
            <input inputMode="decimal" value={privateTenancyLimit}
              onChange={event => setPrivateTenancyLimit(event.target.value)} placeholder="Optional" />
          </label>
          <label>Tenancy period (weeks)
            <input type="number" min="1" max="520" step="1" value={privateTenancyWeeks}
              onChange={event => setPrivateTenancyWeeks(event.target.value)}
              placeholder="Required with tenancy affordability" />
          </label>
          </fieldset>
          </details>
          <details>
          <summary>Destinations · Only you</summary>
          <label>Private destinations (one per line)
            <textarea disabled={busy} value={privateDestinations} onChange={event => setPrivateDestinations(event.target.value)}
              rows={3} maxLength={1000} placeholder="Optional" />
          </label>
          </details>
          <button className="button" type="submit" disabled={busy}>Save private inputs</button>
          <button type="button" disabled={busy || !privateInputs} onClick={() => void clearPrivateInputs()}>
            Delete private inputs
          </button>
        </form>
      </details>

      <section aria-labelledby="household-totals-title">
        <h3 id="household-totals-title">Consented household budget totals</h3>
        {householdBudgetTotals ? <>
          <p>Bars show how many members included a limit for each period.</p>
          <ul className="household-totals">
            {(["weekly", "monthly", "upfront", "tenancy"] as const).map(period => {
              const total = householdBudgetTotals[period];
              const weeks = householdBudgetTotals.tenancy.weeks;
              const label = { weekly: "Weekly", monthly: "Monthly", upfront: "Upfront", tenancy: "Tenancy" }[period];
              return <li key={period}>
                <span>{label}{period === "tenancy" && weeks !== null && ` · ${weeks} weeks`}</span>
                <strong>{formatAggregateBudget(total)}</strong>
                <progress aria-label={label + " contributors"} value={total.contributors} max={householdBudgetTotals.memberCount} />
                <small>{total.contributors} of {householdBudgetTotals.memberCount} · {total.complete ? "Complete" : "Partial"}</small>
              </li>;
            })}
          </ul>
          <p>These are contribution limits. Full housing costs are unavailable for this comparison.</p>
        </> : <p>No consented household budget totals are available.</p>}
        <h4>Shared affordability indicators</h4>
        <div className="household-reports">
          <p>Self-reported by current members</p>
          {reports.length > 0 && <div className="report-ring" style={{
            background: `conic-gradient(#219c70 0 ${100 * within / reports.length}%, #ff79a8 0 ${100 * (within + over) / reports.length}%, var(--line) 0)`,
          }}>
            <span><strong>{within + over}/{reports.length}</strong> reported</span>
          </div>}
          <ul>
            <li>Within budget · {within}</li>
            <li>Over budget · {over}</li>
            <li>Not shared · {reports.length - within - over}</li>
          </ul>
        </div>
      </section>
      </div>
      <div hidden={!!tab && tab !== "Priorities"}>
      <section aria-labelledby="collective-suitability-title">
        <h3 id="collective-suitability-title">Collective suitability and conflicts</h3>
        <label>Collective evaluation model
          <select value={evaluationModel}
            onChange={event => setEvaluationModel(event.target.value as HouseholdEvaluationModel)}>
            <option value="average">Average individual suitability</option>
            <option value="minimum">Minimum individual suitability</option>
            <option value="balanced">Balanced average and minimum</option>
          </select>
        </label>
        <p>Review differences together. Suggestions leave everyone’s requirements unchanged.</p>
        {conflicts.length === 0 ? <p>No conflicts found among preferences members chose to share.</p> : (
          <ul className="priority-conflicts">{conflicts.map((conflict, index) => <li data-category={conflict.category} key={`${conflict.category}-${conflict.field}-${index}`}>
            <strong>{conflict.category === "mandatory" ? "Requirement conflict: " : "Preference conflict: "}</strong>
            {conflict.description}
            {conflict.compromise && <details>
              <summary>How to resolve this</summary>
              <p>{conflict.compromise}</p>
            </details>}
          </li>)}</ul>
        )}
        {invalidPreferenceMembers.length > 0 && <p role="alert">
          {invalidPreferenceMembers.length} member preference record(s) are invalid and were excluded from scoring.
        </p>}
        {invalidRequirements.length > 0 && <p role="alert">
          {invalidRequirements.length} shared requirement proposal(s) could not be evaluated because their stored values are invalid.
        </p>}
        {evaluations.map(({ comparison, option, side, result, nonDominated }) => (
          <article className="household-candidate" key={`${comparison.id}-${side}`}>
            <h4>{comparison.title}: option {side} · {option.displayName}</h4>
            <div className="preference-summary">
              <PreferenceMeter label="Preference match" value={result.collectiveSuitability} unit="/100" />
              <PreferenceMeter label="Evidence coverage" value={result.evidenceCoverage.percent} unit="%" />
              <span className="priority-coverage">
                {result.memberCount > 0 && <progress aria-label="Members scored" value={result.scoredMembers} max={result.memberCount} />}
                {result.scoredMembers} of {result.memberCount} members scored · {result.evaluationModel} model</span>
              {result.collectiveSuitability === null && <span>Not enough shared preferences to score.</span>}
            </div>
            <strong>Feasibility · {result.mandatoryStatus.replaceAll("_", " ")}</strong>
            <p>Aggregate contribution check using weekly advertised rent only: {
              !householdBudgetTotals?.weekly.complete || householdBudgetTotals.weekly.minorUnits === null ||
                option.rent === undefined
                ? "inconclusive; shared budget or rent data is incomplete"
                : Math.round(option.rent * 100) > householdBudgetTotals.weekly.minorUnits
                  ? "advertised rent exceeds the total weekly contribution limits members chose to share"
                  : "advertised rent is within the total weekly contribution limits members chose to share"
            }. This is not a True Cost affordability result.</p>
            {result.limitations.map((limitation, index) => <p key={`${result.candidateId}-limitation-${index}`}>{limitation}</p>)}
            {nonDominated && <p>This option is non-dominated across the members with comparable preference scores. It is not a group decision.</p>}
            <p>Affordability against True Cost: unknown; no authorised True Cost result is attached to this comparison.</p>
            <details>
              <summary>Member scores and requirements</summary>
              <p>Average · {result.meanSuitability === null ? "Unavailable" : result.meanSuitability + "/100"}
                {" · "}Minimum · {result.minimumSuitability === null ? "Unavailable" : result.minimumSuitability + "/100"}</p>
              <ul>{result.memberResults.map(item => <li key={item.memberId}>
                <PreferenceMeter label={memberLabel(item.memberId)} value={item.decision.suitabilityScore} unit="/100" />
              </li>)}</ul>
            </details>
            {result.memberResults.map(item => item.decision.constraints.length > 0 && (
              <p key={item.memberId}>{memberLabel(item.memberId)} · requirements: {item.decision.constraints
                .map(constraint => `${constraint.field} ${constraint.status}`).join(", ")}</p>
            ))}
            {result.sharedRequirementResults.map(item => <p key={item.id}>
              Agreed requirement for {item.field}: {item.status}
              {item.satisfied === null ? " · property information is unknown or not agreed" :
                item.satisfied ? " · satisfied" : " · violated"}
            </p>)}
          </article>
        ))}
      </section>

      <section aria-labelledby="shared-requirements-title">
        <h3 id="shared-requirements-title">Shared requirements</h3>
        <p>Everyone must agree before a proposal applies. Personal requirements stay the same.</p>
        <details className="requirement-form">
        <summary>New proposal</summary>
        <form className="group-form" onSubmit={proposeRequirement}>
          <label>Attribute<select value={requirementField}
            onChange={event => {
              const next = event.target.value as PreferenceField;
              setRequirementField(next);
              setRequirementOperator(preferenceFields[next].kind === "number" ? "at_most" : "equals");
              setRequirementValue("");
            }}>
            {fields.map(item => <option key={item} value={item}>{preferenceFields[item].label}</option>)}
          </select></label>
          <label>Rule<select value={requirementOperator}
            onChange={event => setRequirementOperator(event.target.value as ConstraintOperator)}>
            {operators.filter(item => preferenceFields[requirementField].kind === "number" || item === "equals")
              .map(item => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
          </select></label>
          <label>Value{preferenceFields[requirementField].unit && ` (${preferenceFields[requirementField].unit})`}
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
        </details>
        {sharedRequirements.map(requirement => {
          const ownVote = requirement.approvals.find(vote => vote.memberId === userId);
          const responses = memberIds.map(id => requirement.approvals.find(vote => vote.memberId === id)?.agreed);
          const agreed = responses.filter(value => value === true).length;
          const opposed = responses.filter(value => value === false).length;
          const pending = responses.length - agreed - opposed;
          const complete = responses.length > 0 && agreed === responses.length;
          return <article className="household-candidate requirement-card" key={requirement.id}>
            <small>{requirement.createdBy === userId ? "Proposed by you" : "Proposed by a household member"}</small>
            <strong>{preferenceFields[requirement.constraint.field].label} {requirement.constraint.operator.replaceAll("_", " ")} {displayTarget(requirement.constraint.field, requirement.constraint.value)}</strong>
            {responses.length ? <>
              <b>{complete ? "Everyone agrees" : opposed ? "Needs discussion" : "Waiting for replies"}</b>
              <div className="agreement-bar" aria-hidden="true">
                <span style={{ width: agreed / responses.length * 100 + "%" }} />
                <span style={{ width: opposed / responses.length * 100 + "%" }} />
              </div>
              <div className="agreement-key">
                <span>{agreed} agree</span>
                <span>{opposed} disagree</span>
                <span>{pending} pending</span>
              </div>
            </> : <span>Member count unavailable</span>}
            <div className="allocation-actions" role="group" aria-label="Your response">
            <button type="button" aria-pressed={ownVote?.agreed === true} disabled={busy} onClick={() => void saveRequirementVote(requirement.id, true)}>Agree</button>
            <button type="button" aria-pressed={ownVote?.agreed === false} disabled={busy} onClick={() => void saveRequirementVote(requirement.id, false)}>Do not agree</button>
            </div>
            <small>{ownVote ? "Your response: " + (ownVote.agreed ? "agree" : "do not agree") : "You haven’t voted yet"}</small>
          </article>;
        })}
      </section>

      </div>
      <div hidden={!!tab && tab !== "Votes"}>
      <h2 id="household-decisions-title">Household decisions</h2>
      <section aria-labelledby="group-votes-title">
        <h3 id="group-votes-title">Comparison votes</h3>
        {voteState === "error" ? <button type="button" disabled={busy} onClick={() => {
          setVoteState("loading");
          setMessage("");
          setRevision(value => value + 1);
        }}>Retry loading votes</button> : voteState === "loading" ? <p role="status">Loading votes…</p>
          : !memberIds.includes(userId) ? <p>Waiting for group membership details.</p>
          : !comparisons.length ? <p>Add a comparison in Homes to start voting.</p>
          : comparisons.map(comparison => {
          const ownVote = comparisonVotes.find(vote =>
            vote.comparison_id === comparison.id && vote.user_id === userId);
          const ownShortlist = shortlists.find(item =>
            item.comparison_id === comparison.id && item.user_id === userId);
          const currentVotes = comparisonVotes.filter(vote =>
            vote.comparison_id === comparison.id && memberIds.includes(vote.user_id));
          const countA = currentVotes.filter(vote => vote.selected_option === "A").length;
          const countB = currentVotes.filter(vote => vote.selected_option === "B").length;
          const majority = majorityVoteBaseline(currentVotes.map(vote => ({
            comparisonId: vote.comparison_id,
            selectedOption: vote.selected_option,
          })), comparison.id);
          const consensusOption = (["A", "B"] as const).find(option =>
            memberIds.length > 0 && memberIds.every(memberId =>
              comparisonVotes.some(vote => vote.comparison_id === comparison.id &&
                vote.user_id === memberId && vote.selected_option === option)));
          const modelEvaluations = evaluations.filter(item => item.comparison.id === comparison.id);
          const agreedHome = consensusOption === "A" ? comparison.option_a : comparison.option_b;
          const existingSnapshots = decisionSnapshots.filter(snapshot => snapshot.comparison_id === comparison.id);
          const comparisonComments = discussions.filter(comment => comment.comparison_id === comparison.id);
          return <article className="household-candidate" key={comparison.id}>
            <h4>{comparison.title}</h4>
            <div className="vote-outcome" role="status" data-agreed={!!consensusOption}>
              <strong>{consensusOption ? "Unanimous · Option " + consensusOption :
                majority.result === "no_votes" ? "No votes yet" :
                majority.result === "tie" ? "Tied" : "Option " + majority.result + " leads"}</strong>
              <span>{countA + countB} of {memberIds.length} voted</span>
              <div className="ballot-split" aria-hidden="true">
                <span style={{ width: countA / memberIds.length * 100 + "%" }} />
                <span style={{ width: countB / memberIds.length * 100 + "%" }} />
              </div>
              <div className="ballot-counts">
                <span>A · {countA}</span><span>B · {countB}</span>
                <span>{memberIds.length - countA - countB} pending</span>
              </div>
              {!consensusOption && <small>{countA + countB === memberIds.length
                ? "Everyone voted. The group is split."
                : "All members must choose the same home to agree."}</small>}
            </div>
            <div className="vote-cards" role="group" aria-label={`Your vote for ${comparison.title}`}>
              {(["A", "B"] as const).map(side => {
                const option = side === "A" ? comparison.option_a : comparison.option_b;
                const count = side === "A" ? countA : countB;
                const picked = ownVote?.selected_option === side;
                const score = modelEvaluations.find(item => item.side === side)?.result.collectiveSuitability;
                const shortlisted = shortlists.filter(item => item.comparison_id === comparison.id &&
                  item.selected_option === side && memberIds.includes(item.user_id)).length;
                return <button type="button" key={side} aria-pressed={picked} disabled={busy}
                  aria-describedby={`facts-${comparison.id}-${side}`}
                  aria-label={`Vote for ${side} · ${option.displayName}`}
                  onClick={() => { if (!picked) void saveComparisonVote(comparison.id, side); }}>
                  <span className="vote-option"><b>{side}</b>{option.displayName}</span>
                  <span className="ballot-facts" id={`facts-${comparison.id}-${side}`}>
                    <strong>{typeof option.rent === "number" && Number.isFinite(option.rent)
                      ? `£${option.rent}/wk` : "Rent unknown"}</strong>
                    <span>Preference match · {score == null ? "Unavailable" : score + "/100"}</span>
                    <span>Shortlisted by {shortlisted}</span>
                  </span>
                  <VoteMeter count={count} members={memberIds.length}
                    label={count + (count === 1 ? " vote" : " votes")} />
                  <span className="vote-action">{picked ? "✓ Your vote" : "Vote for " + side}</span>
                </button>;
              })}
            </div>
            {consensusOption && <div className="agreed-choice">
              <strong>Everyone chose {agreedHome.displayName}</strong>
              {existingSnapshots.some(snapshot => snapshot.accepted_option === consensusOption)
                ? <span>Already saved in decision history.</span>
                : <>
                  <span>Save this agreement to the group’s decision history.</span>
                  <button type="button" disabled={busy}
                    onClick={() => void saveDecisionSnapshot(comparison, consensusOption)}>
                    Record agreed decision snapshot
                  </button>
                </>}
            </div>}
            <details>
              <summary>How votes are counted</summary>
              <p>Simple majority baseline: {majority.result === "no_votes" ? "no votes yet" :
                majority.result === "tie" ? "tie" : `Option ${majority.result}`} (A {majority.optionA} · B {majority.optionB}).</p>
              <p>Only unanimous votes confirm a choice. Shortlists and preference scores ({evaluationModel} model) do not count as votes.</p>
            </details>
            <div className="decision-controls">
            <label>Your shortlist<select disabled={busy} aria-label={`Your shortlist for ${comparison.title}`}
              value={ownShortlist?.selected_option ?? ""}
              onChange={event => {
                if (event.target.value === "" || event.target.value === "A" || event.target.value === "B")
                  void saveShortlist(comparison.id, event.target.value);
              }}>
              <option value="">Not shortlisted</option><option value="A">A · {comparison.option_a.displayName}</option>
              <option value="B">B · {comparison.option_b.displayName}</option>
            </select></label>
            </div>
            <ComparisonDiscussion title={comparison.title} comments={comparisonComments}
              userId={userId} busy={busy} draft={discussionDrafts[comparison.id] ?? ""}
              edit={value => setDiscussionDrafts(current => ({ ...current, [comparison.id]: value }))}
              submit={event => void addDiscussion(event, comparison.id)}
              remove={id => void removeDiscussion(comparison.id, id)}
              error={discussionError?.id === comparison.id ? discussionError.text : undefined} />
          </article>;
        })}
      </section>

      <section className="decision-history" aria-labelledby="decision-history-title">
        <h3 id="decision-history-title">Decision snapshots and outcomes</h3>
        <p>Saved agreements keep their original results. Only shared preferences and group-visible details are recorded.</p>
        {decisionSnapshots.map(snapshot => {
          const historical = snapshotSummary(snapshot.decision_data, snapshot.accepted_option);
          const recorded = new Date(snapshot.created_at);
          const currentFeedback = outcomeFeedback.find(item =>
            item.snapshot_id === snapshot.id && item.user_id === userId);
          const sharedFeedback = outcomeFeedback.filter(item =>
            item.snapshot_id === snapshot.id && item.visibility === "group_shared");
          const draft = feedbackDrafts[snapshot.id] ?? {
            affordability: currentFeedback?.affordability ?? "unknown",
            commute_experience: currentFeedback?.commute_experience ?? "unknown",
            satisfaction: currentFeedback?.satisfaction === null || !currentFeedback
              ? "" : String(currentFeedback.satisfaction),
            context: currentFeedback?.context ?? "",
            visibility: currentFeedback?.visibility ?? "private",
          };
          return <article className="household-candidate history-card" key={snapshot.id}>
            <div className="history-heading">
              <strong>Agreed · Option {snapshot.accepted_option}</strong>
              {Number.isFinite(recorded.getTime()) ? (
                <time dateTime={snapshot.created_at}>
                  {recorded.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                </time>
              ) : <span>Date unavailable</span>}
            </div>
            <h4>{historical.selectedProperty || historical.title}</h4>
            {historical.selectedProperty && <p>{historical.title}</p>}
            <small>Calculation version · {historical.version}</small>
            {sharedFeedback.length > 0 && <details>
              <summary>Shared feedback ({sharedFeedback.length})</summary>
              {sharedFeedback.map(item => <div className="outcome-card" key={item.id}>
                <strong>{item.satisfaction === null ? "Unrated" : `Satisfaction · ${item.satisfaction}/5`}</strong>
                {item.satisfaction !== null && <div className="outcome-stars" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map(n => <span key={n} data-filled={n <= item.satisfaction!}>★</span>)}
                </div>}
                <span>Budget · {item.affordability === "unknown" ? "Skipped" : outcomeLabels.affordability[item.affordability]}</span>
                <span>Commute · {item.commute_experience === "unknown" ? "Skipped" : outcomeLabels.commute_experience[item.commute_experience]}</span>
                {item.context && <p>{item.context}</p>}
              </div>)}
            </details>}
            <details>
              <summary>{currentFeedback ? "Edit my feedback" : "Add feedback"} · {currentFeedback?.visibility === "group_shared" ? "Shared" : "Private"}</summary>
              <form className="group-form" onSubmit={event => void saveOutcomeFeedback(event, snapshot, draft)}>
              {(["affordability", "commute_experience"] as const).map(key =>
                <fieldset className="outcome-options" key={key}>
                  <legend>{key === "affordability" ? "How did affordability work out?" : "How was the commute?"}</legend>
                  {Object.entries(outcomeLabels[key]).map(([value, label]) =>
                    <button key={value} type="button" aria-pressed={draft[key] === value}
                      onClick={() => setFeedbackDrafts(current => ({
                        ...current, [snapshot.id]: { ...draft, [key]: value },
                      }))}>{label}</button>)}
                </fieldset>)}
              <fieldset className="history-rating">
                <legend>Household satisfaction (optional)</legend>
                {["1", "2", "3", "4", "5", ""].map(score => (
                  <button key={score} type="button" aria-pressed={draft.satisfaction === score}
                    aria-label={score ? score + " out of 5" : "Skip rating"}
                    onClick={() => setFeedbackDrafts(current => ({
                      ...current, [snapshot.id]: { ...draft, satisfaction: score },
                    }))}>
                    {score && <span aria-hidden="true">{Number(score) <= Number(draft.satisfaction) ? "★" : "☆"}</span>}
                    {score || "Skip"}
                  </button>
                ))}
              </fieldset>
              <label>Additional context (optional)
                <textarea rows={2} maxLength={1200} value={draft.context}
                  onChange={event => setFeedbackDrafts(current => ({
                    ...current, [snapshot.id]: { ...draft, context: event.target.value },
                  }))} />
              </label>
              <label className="group-check">
                <input type="checkbox" checked={draft.visibility === "group_shared"}
                  onChange={event => setFeedbackDrafts(current => ({
                    ...current, [snapshot.id]: {
                      ...draft, visibility: event.target.checked ? "group_shared" : "private",
                    },
                  }))} />
                Share this feedback with the household
              </label>
              <button type="submit" className="button" disabled={busy}>{draft.visibility === "private"
                ? "Save privately" : "Save and share with household"}</button>
              {currentFeedback && <button type="button" disabled={busy}
                onClick={() => void removeOutcomeFeedback(currentFeedback)}>Delete my feedback</button>}
              </form>
            </details>
          </article>;
        })}
        {decisionSnapshots.length === 0 && <p>No unanimous decision snapshots have been recorded.</p>}
      </section>

      </div>
      <div hidden={!!tab && tab !== "Viewings"}>
      <section className="viewing-schedule" aria-labelledby="viewings-title">
        <h3 id="viewings-title">Viewing schedule</h3>
        <p>Times use your local time zone. Reminders appear in the app only.</p>
        {viewings.length > 0 && comparisons.length > 0 && (
          <button className="viewing-new" type="button" onClick={() => {
            if (!proposal.current) return;
            proposal.current.open = true;
            proposal.current.querySelector("select")?.focus({ preventScroll: true });
            proposal.current.scrollIntoView({ block: "start" });
          }}>+ Propose a viewing</button>
        )}
        {[...viewings].sort((a, b) => {
          const first = Date.parse(a.starts_at);
          const second = Date.parse(b.starts_at);
          if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
          if (!Number.isFinite(second)) return -1;
          if (first < now && second < now) return second - first;
          return Number(first < now) - Number(second < now) || first - second;
        }).map(viewing => {
          const responses = viewingResponses.filter(item =>
            item.viewing_id === viewing.id && memberIds.includes(item.user_id));
          const ownResponse = responses.find(item => item.user_id === userId);
          const comparison = comparisons.find(item => item.id === viewing.comparison_id);
          const date = new Date(viewing.starts_at);
          const validDate = Number.isFinite(date.getTime());
          return <article className="household-candidate viewing-card" key={viewing.id}>
            <header>
              {validDate && <span className="viewing-day" aria-hidden="true">
                {date.toLocaleDateString("en-GB", { month: "short" })}
                <strong>{date.getDate()}</strong>
              </span>}
              <div>
                {validDate && <small>{date.getTime() < now ? "Past viewing" : "Upcoming"}</small>}
                <h4>{comparison?.title ?? "Group viewing"}</h4>
                {validDate ? <time dateTime={viewing.starts_at}>
                  {date.toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" })}
                </time> : "Scheduled time unavailable"}
              </div>
            </header>
            {viewing.notes && <p>{viewing.notes}</p>}
            <div className="attendance-summary">
              <strong>Can you make it?</strong>
              <span>{responses.length} of {memberIds.length} replied</span>
            </div>
            <div className="viewing-responses" role="group" aria-label="Your availability">
              {(["attending", "maybe", "unable"] as const).map((response, index) => (
                <button key={response} type="button" disabled={busy}
                  aria-pressed={ownResponse?.response === response}
                  onClick={() => void respondToViewing(viewing.id, response)}>
                  <strong><span aria-hidden="true">{["✓", "?", "×"][index]}</span>
                    {responses.filter(item => item.response === response).length}</strong>
                  {["Attending", "Maybe", "Unable"][index]}
                </button>
              ))}
            </div>
            <p className="viewing-response-label" aria-live="polite">Your availability · {ownResponse?.response ?? "Not responded"}</p>
              {(() => {
                const reminder = viewingReminders.find(item => item.viewing_id === viewing.id);
                return <div>
                  {reminder && <>
                  <p>Your in-app reminder is set for {new Date(reminder.remind_at).toLocaleString()}
                    {" "}( {reminder.remind_before_minutes} minutes before).
                  </p>
                  {!reminder.acknowledged_at && new Date(reminder.remind_at).getTime() <= Date.now() &&
                    <p role="status">Reminder: this household viewing is coming up.
                      {" "}<button type="button" disabled={busy}
                        onClick={() => void acknowledgeViewingReminder(reminder.id)}>Dismiss reminder</button>
                    </p>}
                  </>}
                  {validDate && <details>
                  <summary>{reminder ? "Manage reminder" : "Set a reminder"}</summary>
                  <form className="group-form" onSubmit={event => {
                  event.preventDefault();
                  void saveViewingReminder(viewing, Number(new FormData(event.currentTarget).get("minutes")));
                }}>
                  <label>Remind me
                    <select name="minutes" key={reminder?.remind_before_minutes ?? "new"}
                      defaultValue={String(reminder?.remind_before_minutes ?? 60)}>
                      <option value="15">15 minutes before</option><option value="30">30 minutes before</option>
                      <option value="60">1 hour before</option><option value="1440">1 day before</option>
                    </select>
                  </label>
                  <button type="submit" disabled={busy}>{reminder ? "Update my in-app reminder" : "Set my in-app reminder"}</button>
                  {reminder && <button type="button" disabled={busy}
                    onClick={() => void removeViewingReminder(reminder.id)}>Remove my reminder</button>}
                </form>
                </details>}
                </div>;
              })()}
            <ViewingChecklist />
            <h4>Viewing observations</h4>
            {viewingObservations.filter(item => item.viewing_id === viewing.id).map(observation => (
              <div key={observation.id}>
                <p><strong>Option {observation.option_side} · {memberLabel(observation.created_by)} · {
                  observation.visibility === "private" ? "private note" : "shared with group"
                }:</strong> {observation.observation}</p>
                {observation.created_by === userId && <button type="button" disabled={busy}
                  onClick={() => void removeViewingObservation(observation.id)}>Delete my observation</button>}
              </div>
            ))}
            <details>
            <summary>Add an observation</summary>
            <form className="group-form" onSubmit={event => void addViewingObservation(
              event, viewing.id, viewingObservationSides[viewing.id] ?? "A",
            )}>
              <label>Observed option
                <select value={viewingObservationSides[viewing.id] ?? "A"}
                  onChange={event => setViewingObservationSides(current => ({
                    ...current, [viewing.id]: event.target.value as "A" | "B",
                  }))}>
                  <option value="A">Option A</option><option value="B">Option B</option>
                </select>
              </label>
              <label>Your observation
                <textarea rows={2} maxLength={2000}
                  value={viewingObservationDrafts[viewing.id] ?? ""}
                  onChange={event => setViewingObservationDrafts(current => ({
                    ...current, [viewing.id]: event.target.value,
                  }))} required />
              </label>
              <label className="group-check">
                <input type="checkbox" checked={
                  (viewingObservationVisibility[viewing.id] ?? "private") === "group_shared"
                } onChange={event => setViewingObservationVisibility(current => ({
                  ...current, [viewing.id]: event.target.checked ? "group_shared" : "private",
                }))} />
                Share this observation with the household
              </label>
              <button type="submit" disabled={busy}>Save viewing observation</button>
            </form>
            </details>
          </article>;
        })}
        {comparisons.length > 0 ? <details className="viewing-proposal" ref={proposal} open={!viewings.length}>
          <summary>Propose a viewing</summary>
          <form className="group-form" onSubmit={createViewing}>
          <label>Comparison<select value={viewingComparisonId}
            onChange={event => setViewingComparisonId(event.target.value)} required>
            <option value="">Choose a comparison</option>
            {comparisons.map(comparison => <option key={comparison.id} value={comparison.id}>
              {comparison.title}
            </option>)}
          </select></label>
          <label>Proposed date and time<input type="datetime-local" value={viewingStart}
            onChange={event => setViewingStart(event.target.value)} required /></label>
          <label>Group notes (optional)<textarea rows={2} maxLength={1000} value={viewingNotes}
            onChange={event => setViewingNotes(event.target.value)} /></label>
          <button type="submit" disabled={busy}>Propose viewing</button>
        </form></details> : <p>Add a group comparison before proposing a viewing.</p>}
      </section>

      </div>
      <div hidden={!!tab && tab !== "Budget"}>
      <section className="allocation-panel" aria-labelledby="allocations-title">
        <h3 id="allocations-title">Expense and room allocations</h3>
        <p>Preview weekly shares privately. Everyone must approve a proposal. No money moves.</p>
        <form className="group-form" onSubmit={createAllocation}>
          <label>Total weekly expense (£)
            <input inputMode="decimal" value={allocationTotal}
              onChange={event => setAllocationTotal(event.target.value)} required />
          </label>
          <fieldset className="split-options">
            <legend>How should we split it?</legend>
            {([
              ["equal", "Equal", "Split evenly"],
              ["custom", "Custom", "Set each amount"],
              ["proportional", "Weighted", "Use ratios like 2 to 1"],
              ["hybrid", "Fixed + equal", "Split the rest evenly"],
              ["room", "By room", "Set rent per room"],
            ] as const).map(([mode, label, hint]) => (
              <label key={mode}>
                <input type="radio" name="allocation-method" value={mode} checked={allocationMode === mode}
                  onChange={() => { setAllocationMode(mode); setRequestedShares({}); }} />
                <strong>{label}</strong>
                <small>{hint}</small>
              </label>
            ))}
          </fieldset>
          {allocationMode !== "equal" && memberIds.map(memberId => <label key={memberId}>
            {memberLabel(memberId)} {allocationMode === "proportional"
              ? "weight" : allocationMode === "hybrid" ? "fixed contribution (£)" : "share (£)"}
            <input inputMode={allocationMode === "proportional" ? "numeric" : "decimal"}
              type={allocationMode === "proportional" ? "number" : "text"}
              min="0" step={allocationMode === "proportional" ? "1" : undefined}
              value={requestedShares[memberId] ?? ""}
              onChange={event => setRequestedShares(current => ({ ...current, [memberId]: event.target.value }))} required />
          </label>)}
          <div aria-live="polite" className="allocation-preview">
            {typeof preview === "string" ? <p>{preview}</p> : <>
              <h4>Your preview · £{(preview.totalMinor / 100).toFixed(2)}/wk</h4>
              {shareCards(preview)}
            </>}
          </div>
          <button className="button" type="submit" disabled={busy || typeof preview === "string"}>Propose allocation</button>
        </form>
        {allocationPlans.map(({ id, plan }) => {
          const votes = allocationVotes.filter(vote => vote.allocation_id === id);
          const sameMembers = plan.shares.length === memberIds.length &&
            memberIds.every(id => plan.shares.some(share => share.memberId === id));
          const approved = memberIds.filter(id => votes.some(vote => vote.user_id === id && vote.agreed)).length;
          const finalized = sameMembers && allocationApprovalsComplete(memberIds, votes.map(vote => ({
            memberId: vote.user_id,
            agreed: vote.agreed,
          })));
          const ownVote = votes.find(vote => vote.user_id === userId);
          return <article className="household-candidate" key={id}>
            <h4>{plan.mode.replaceAll("_", " ")} allocation · £{(plan.totalMinor / 100).toFixed(2)} per week</h4>
            {shareCards(plan, votes)}
            {!sameMembers ? <p>Membership changed. Propose a new split for the current household.</p> : <>
              <progress aria-label="Member approvals" value={approved} max={memberIds.length} />
              <p>{finalized ? "Approved by every current member." :
                `${approved} of ${memberIds.length} approved · Pending`}</p>
              <div className="allocation-actions">
                <button type="button" aria-pressed={ownVote?.agreed === true} disabled={busy}
                  onClick={() => void saveAllocationVote(id, true)}>Approve</button>
                <button type="button" aria-pressed={ownVote?.agreed === false} disabled={busy}
                  onClick={() => void saveAllocationVote(id, false)}>Do not approve</button>
              </div>
            </>}
          </article>;
        })}
      </section>
      </div>
    </div>
  );
}
