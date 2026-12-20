import {
  EvidenceConflictSchema,
  type EvidenceConflict,
  TemporalObservationSchema,
  TimelineQuerySchema,
  PropertyTimelineSchema,
  MoneySchema,
  type TemporalObservation,
  type TimelineQuery,
  type PropertyTimeline,
  type TimelineEntry,
  type EvidenceReference,
} from "@evolvaer/contracts";

const key = (r: EvidenceReference) => r.recordId + "/" + r.revision;
const ref = (e: TemporalObservation["evidence"]) => ({ recordId: e.id, revision: e.revision });
const time = (x: TimelineEntry) => Date.parse(x.observedAt ?? x.retrievedAt);
const start = (x: TimelineEntry) => Date.parse(x.effectiveFrom ?? x.observedAt ?? x.retrievedAt);
function series(x: TimelineEntry) {
  const money = x.value.status === "known" ? MoneySchema.safeParse(x.value.value) : undefined;
  return JSON.stringify([x.key, x.pricing, money?.data?.currency]);
}
function project({
  sourceId,
  evidence: e,
  pricing,
  effectiveFrom,
  expiresAt,
}: TemporalObservation): TimelineEntry {
  const interval = e.validity.status === "known" ? e.validity.value : null;
  const v = e.claim.normalised;
  return {
    reference: ref(e),
    key: e.claim.key,
    sourceId,
    value: v.status === "known" ? { status: v.status, value: v.value } : { status: v.status },
    observedAt: e.observedAt.status === "known" ? e.observedAt.value : null,
    retrievedAt: e.retrievedAt,
    effectiveFrom: interval?.from ?? effectiveFrom ?? null,
    expiresAt: interval?.until ?? expiresAt ?? null,
    verification: e.verification,
    pricing,
    corrects: e.corrects,
    supersedes: e.supersedes,
  };
}

// Rebuild from the caller's complete, currently authorised snapshot. Never cache private history.
export function propertyTimeline(
  input: readonly TemporalObservation[],
  query: TimelineQuery,
  recordedConflicts: readonly EvidenceConflict[] = [],
): PropertyTimeline {
  const q = TimelineQuerySchema.parse(query);
  const at = Date.parse(q.at),
    known = Date.parse(q.knownAt),
    now = Date.now();
  const events = new Map<string, TemporalObservation>();
  for (const item of input) {
    const row = TemporalObservationSchema.parse(item),
      e = row.evidence;
    if (
      row.scopeId !== q.scopeId ||
      row.category !== q.category ||
      e.target.id !== q.target.id ||
      e.target.level !== q.target.level ||
      JSON.stringify(e.visibility) !== JSON.stringify(q.visibility)
    )
      throw Error("Timeline partition mismatch");
    const id = key(ref(e));
    if (events.has(id) && JSON.stringify(events.get(id)) !== JSON.stringify(row))
      throw Error("Conflicting evidence replay");
    events.set(id, row);
  }
  const withdrawn: PropertyTimeline["withdrawn"] = [];
  const expired = new Set<string>();
  const hidden = new Set<string>(),
    replaced = new Set<string>();
  const superseded = new Map<string, number>();
  const history: TimelineEntry[] = [];
  const revisions = new Map<string, TemporalObservation[]>();
  for (const row of events.values()) {
    const e = row.evidence;
    if (row.retainUntil && Date.parse(row.retainUntil) <= now) {
      expired.add(e.id);
      hidden.add(e.id);
    }
    if (e.verification === "withdrawn") {
      hidden.add(e.id);
      if (Date.parse(e.retrievedAt) <= known && (!q.claimKey || q.claimKey === e.claim.key))
        withdrawn.push({ reference: ref(e), retrievedAt: e.retrievedAt });
    }
    const group = revisions.get(e.id) ?? [];
    group.push(row);
    revisions.set(e.id, group);
  }
  for (const group of revisions.values()) {
    if (group.some((row) => row.evidence.claim.key !== group[0].evidence.claim.key))
      throw Error("Revision changed claim key");
    if (q.claimKey && q.claimKey !== group[0].evidence.claim.key) continue;
    group.sort((a, b) => a.evidence.revision - b.evidence.revision);
    let previous: TimelineEntry | undefined;
    for (const row of group) {
      const e = row.evidence;
      if (Date.parse(e.retrievedAt) > known) continue;
      const x = project(row);
      if (previous && (!x.supersedes || key(x.supersedes) !== key(previous.reference)))
        replaced.add(key(previous.reference));
      previous = x;
      if (e.targetMatch !== "confirmed" || hidden.has(e.id)) continue;
      for (const relation of [x.corrects, x.supersedes]) {
        if (!relation) continue;
        const related = events.get(key(relation));
        if (related && related.evidence.claim.key !== x.key) throw Error("Unrelated claim");
      }
      if (x.corrects) replaced.add(key(x.corrects));
      if (x.supersedes)
        superseded.set(
          key(x.supersedes),
          Math.min(start(x), superseded.get(key(x.supersedes)) ?? Infinity),
        );

      history.push(x);
    }
  }
  // Do not reveal links to deleted, inaccessible or not-yet-retrieved revisions.
  const visible = new Set(history.map((x) => key(x.reference)));
  for (const entry of history) {
    if (entry.corrects && !visible.has(key(entry.corrects))) delete entry.corrects;
    if (entry.supersedes && !visible.has(key(entry.supersedes))) delete entry.supersedes;
  }
  history.sort(
    (a, b) =>
      time(b) - time(a) ||
      Date.parse(b.retrievedAt) - Date.parse(a.retrievedAt) ||
      (a.reference.recordId === b.reference.recordId
        ? b.reference.revision - a.reference.revision
        : a.reference.recordId.localeCompare(b.reference.recordId)),
  );
  withdrawn.sort(
    (a, b) =>
      Date.parse(b.retrievedAt) - Date.parse(a.retrievedAt) ||
      (a.reference.recordId === b.reference.recordId
        ? b.reference.revision - a.reference.revision
        : a.reference.recordId.localeCompare(b.reference.recordId)),
  );
  const usable = history.filter(
    (x) => !replaced.has(key(x.reference)) && x.verification !== "superseded",
  );
  const current = usable.filter(
    (x) => start(x) <= at && (superseded.get(key(x.reference)) ?? Infinity) > at,
  );
  const stale = current.filter(
    (x) =>
      (x.expiresAt && Date.parse(x.expiresAt) <= at) ||
      (q.staleBefore && time(x) < Date.parse(q.staleBefore)),
  );
  const excluded = new Set(stale);
  const available = current.filter((x) => !excluded.has(x));
  const validAt = current.filter(
    (x) =>
      (x.effectiveFrom !== null || x.expiresAt !== null) &&
      (!x.expiresAt || Date.parse(x.expiresAt) > at),
  );
  const groups = new Map<string, TimelineEntry[]>();
  for (const x of validAt) {
    if (x.value.status !== "known") continue;
    const k = series(x);
    const group = groups.get(k) ?? [];
    group.push(x);
    groups.set(k, group);
  }
  const conflicts = [...groups.values()]
    .filter((g) => new Set(g.map((x) => JSON.stringify(x.value))).size > 1)
    .map((g) => g.map((x) => x.reference));
  // Explicit disagreements may be recorded even without a validity interval.
  const live = new Set(current.map((x) => key(x.reference)));
  const signature = (refs: EvidenceReference[]) => refs.map(key).sort().join(",");
  const seen = new Set(conflicts.map(signature));
  for (const item of recordedConflicts) {
    const conflict = EvidenceConflictSchema.parse(item);
    if (JSON.stringify(conflict.visibility) !== JSON.stringify(q.visibility))
      throw Error("Conflict partition mismatch");
    if (
      Date.parse(conflict.identifiedAt) > known ||
      (conflict.resolution && Date.parse(conflict.resolution.resolvedAt) <= known) ||
      !conflict.claims.every((r) => live.has(key(r)))
    )
      continue;
    const id = signature(conflict.claims);
    if (!seen.has(id)) conflicts.push(conflict.claims);
    seen.add(id);
  }
  const documentedChanges: PropertyTimeline["documentedChanges"] = [];
  const trends = new Map<string, PropertyTimeline["advertisedRentTrends"][number]>();
  const indexed = new Map(usable.map((x) => [key(x.reference), x]));
  for (const x of [...usable].reverse()) {
    if (x.value.status !== "known" || x.verification === "disputed" || start(x) > at) continue;
    const old = x.supersedes && indexed.get(key(x.supersedes));
    if (
      old &&
      old.verification !== "disputed" &&
      old.value.status === "known" &&
      start(old) < start(x) &&
      series(old) === series(x) &&
      JSON.stringify(old.value) !== JSON.stringify(x.value)
    )
      documentedChanges.push({ from: old.reference, to: x.reference });
    if (
      !x.pricing ||
      !x.observedAt ||
      Date.parse(x.observedAt) > at ||
      x.pricing.basis === "unknown" ||
      x.pricing.period === "contract"
    )
      continue;
    const money = MoneySchema.parse(x.value.value);
    const k = series(x);
    const trend = trends.get(k) ?? {
      key: x.key,
      pricing: x.pricing,
      currency: money.currency,
      points: [],
    };
    trend.points.push({
      reference: x.reference,
      observedAt: x.observedAt,
      minorUnits: money.minorUnits,
    });
    trends.set(k, trend);
  }
  return PropertyTimelineSchema.parse({
    query: q,
    history,
    validAt,
    stale,
    withdrawn: withdrawn.filter((x) => !expired.has(x.reference.recordId)),
    conflicts,
    documentedChanges,
    advertisedRentTrends: [...trends.values()],
    latest: available.find((x) => x.verification !== "disputed") ?? null,
    latestIndependentlyVerified:
      available.find((x) => x.verification === "independently_verified") ?? null,
  });
}
