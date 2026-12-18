import { z } from "zod";
import {
  DerivedInsightSchema,
  EvidenceConflictSchema,
  EvidenceRecordSchema,
  EvidenceTimeSchema,
  EvidenceVisibilitySchema,
  type EvidenceReference,
  type EvidenceVisibility,
} from "./evidence";

// This is an information-flow check. Callers must authorize access separately.
export function canFlowTo(source: EvidenceVisibility, destination: EvidenceVisibility): boolean {
  const from = EvidenceVisibilitySchema.parse(source);
  const to = EvidenceVisibilitySchema.parse(destination);
  switch (from.scope) {
    case "public":
      return true;
    case "private":
      return to.scope === "private" && from.ownerId === to.ownerId;
    case "group_shared":
      return to.scope === "group_shared" && from.groupId === to.groupId;
    case "restricted":
      return to.scope === "restricted" && from.policyId === to.policyId;
  }
}

function key({ recordId, revision }: EvidenceReference) {
  return recordId + "/" + revision;
}

const history = z.strictObject({
  records: z.array(EvidenceRecordSchema),
  conflicts: z.array(EvidenceConflictSchema),
});

function indexHistory({ records, conflicts }: z.infer<typeof history>) {
  const byRevision = new Map(
    records.map((record) => [key({ recordId: record.id, revision: record.revision }), record]),
  );
  const latest = new Map<string, number>();
  const replaced = new Set<string>();
  for (const record of records) {
    latest.set(record.id, Math.max(latest.get(record.id) ?? 0, record.revision));
    if (record.corrects) replaced.add(key(record.corrects));
    if (record.supersedes) replaced.add(key(record.supersedes));
  }
  return { byRevision, latest, replaced, conflicts };
}

// Validate a closed snapshot before accepting a conflict or a derived record.
// Keep every revision so pinned references can be resolved exactly.
export const EvidenceHistorySchema = history.superRefine((snapshot, ctx) => {
  const { byRevision, conflicts } = indexHistory(snapshot);
  function reject(message: string) {
    ctx.addIssue({ code: "custom", message });
  }
  if (byRevision.size !== snapshot.records.length) reject("Duplicate evidence revision");
  if (new Set(conflicts.map((c) => c.id)).size !== conflicts.length) reject("Duplicate conflict");
  const previous = new Map<string, EvidenceVisibility>();
  for (const record of [...snapshot.records].sort((a, b) => a.revision - b.revision)) {
    const prior = previous.get(record.id);
    if (prior && !canFlowTo(prior, record.visibility)) reject("Revision widens visibility");
    previous.set(record.id, record.visibility);
    for (const ref of [...record.supporting, record.corrects, record.supersedes]) {
      if (!ref) continue;
      const dependency = byRevision.get(key(ref));
      if (!dependency) reject("Missing referenced revision");
      else if (!canFlowTo(dependency.visibility, record.visibility)) reject("Record widens visibility");
      else if (Date.parse(dependency.retrievedAt) > Date.parse(record.retrievedAt))
        reject("Record predates its input");
    }
  }
  for (const conflict of conflicts) {
    const first = byRevision.get(key(conflict.claims[0]));
    for (const ref of conflict.claims) {
      const record = byRevision.get(key(ref));
      if (
        !first ||
        !record ||
        record.target.id !== first.target.id ||
        record.target.level !== first.target.level ||
        record.claim.key !== first.claim.key
      )
        reject("Conflicting records must refer to the same target and claim");
      else if (!canFlowTo(record.visibility, conflict.visibility)) reject("Conflict widens visibility");
      else if (Date.parse(record.retrievedAt) > Date.parse(conflict.identifiedAt))
        reject("Conflict predates its claims");
    }
  }
});
export type EvidenceHistory = z.infer<typeof EvidenceHistorySchema>;

export type InvalidationReason =
  | "invalid_history"
  | "missing"
  | "changed"
  | "withdrawn"
  | "disputed"
  | "conflict"
  | "visibility"
  | "demo"
  | "unconfirmed_target"
  | "unknown_time"
  | "not_yet_valid"
  | "expired"
  | "cycle"
  | "missing_value";

// Evaluate at an explicit instant, using a trusted, complete snapshot as of that instant.
export function assessInsight(
  input: unknown,
  snapshot: unknown,
  asOf: string,
): { valid: true } | { valid: false; reason: InvalidationReason } {
  const insight = DerivedInsightSchema.parse(input);
  const now = Date.parse(EvidenceTimeSchema.parse(asOf));
  const generated = Date.parse(insight.generatedAt);
  if (generated > now) return { valid: false, reason: "not_yet_valid" };
  const parsed = EvidenceHistorySchema.safeParse(snapshot);
  if (!parsed.success) return { valid: false, reason: "invalid_history" };
  const { byRevision, latest, replaced, conflicts } = indexHistory(parsed.data);
  const pending = new Set<string>();
  const checked = new Set<string>();

  function check(ref: EvidenceReference): InvalidationReason | undefined {
    const identity = key(ref);
    if (checked.has(identity)) return;
    if (pending.has(identity)) return "cycle";
    const record = byRevision.get(identity);
    if (!record) return "missing";
    if (!canFlowTo(record.visibility, insight.visibility)) return "visibility";
    if (record.origin === "demo") return "demo";
    if (record.verification === "withdrawn") return "withdrawn";
    if (
      record.verification === "superseded" ||
      replaced.has(identity) ||
      latest.get(record.id) !== record.revision ||
      Date.parse(record.retrievedAt) > generated
    )
      return "changed";
    if (record.verification === "disputed") return "disputed";
    if (record.targetMatch !== "confirmed") return "unconfirmed_target";
    if (record.claim.normalised.status !== "known") return "missing_value";
    if (record.observedAt.status !== "known" || record.validity.status !== "known")
      return "unknown_time";
    const { from, until } = record.validity.value;
    if (Date.parse(from) > generated) return "not_yet_valid";
    if (Date.parse(until) <= now) return "expired";
    for (const conflict of conflicts) {
      if (!conflict.claims.some((r) => key(r) === identity)) continue;
      const resolution = conflict.resolution;
      if (
        !resolution ||
        resolution.outcome.kind !== "selected" ||
        key(resolution.outcome.selected) !== identity ||
        Date.parse(resolution.resolvedAt) > generated ||
        !canFlowTo(conflict.visibility, insight.visibility)
      )
        return "conflict";
    }
    pending.add(identity);
    for (const dependency of record.supporting) {
      const reason = check(dependency);
      if (reason) return reason;
    }
    pending.delete(identity);
    checked.add(identity);
  }

  for (const ref of insight.supporting) {
    const reason = check(ref);
    if (reason) return { valid: false, reason };
  }
  return { valid: true };
}

// Return a new snapshot. A correction can also introduce a distinct record ID.
export function appendEvidence(
  history: EvidenceHistory,
  record: EvidenceHistory["records"][number],
): EvidenceHistory {
  const current = EvidenceHistorySchema.parse(history);
  const latest = indexHistory(current).latest.get(record.id) ?? 0;
  if (record.revision !== latest + 1) throw new RangeError("Expected the next evidence revision");
  return EvidenceHistorySchema.parse({ ...current, records: [...current.records, record] });
}
