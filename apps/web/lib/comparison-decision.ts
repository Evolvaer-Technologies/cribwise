import type {
  CommuteEstimate,
  PassportFact,
  PropertyPassport,
  TrueCostResult,
} from "@evolvaer/contracts";
import {
  evaluateHardConstraints,
  preferenceFields,
  validateHousingPreferences,
  type ConstraintResult,
  type HardConstraint,
  type PreferenceField,
  type PreferenceValue,
  type WeightedPreference,
} from "./housing-preferences";

export const COMPARISON_ENGINE_VERSION = "comparison-decision-v1";
export const NORMALISATION_VERSION = "housing-normalisation-v1";

export const comparisonAttributeRegistry = {
  weekly_rent: {
    label: "Weekly rent",
    kind: "number",
    unit: "GBP_minor/week",
    aliases: { "GBP/week": 100 },
    objective: "min",
    eligibleLevels: ["building", "dwelling", "room", "offer"],
    material: true,
  },
  deposit: {
    label: "Deposit",
    kind: "number",
    unit: "GBP_minor/deposit",
    aliases: {},
    objective: null,
    eligibleLevels: ["dwelling", "room", "offer"],
    material: true,
  },
  bedrooms: {
    label: "Bedrooms",
    kind: "number",
    unit: "bedrooms",
    aliases: { count: 1 },
    objective: "max",
    eligibleLevels: ["dwelling", "room", "offer"],
    material: true,
  },
  bathrooms: {
    label: "Bathrooms",
    kind: "number",
    unit: "bathrooms",
    aliases: { count: 1 },
    objective: "max",
    eligibleLevels: ["dwelling", "offer"],
    material: false,
  },
  contract_weeks: {
    label: "Contract length",
    kind: "number",
    unit: "weeks",
    aliases: {},
    objective: null,
    eligibleLevels: ["dwelling", "room", "offer"],
    material: true,
  },
  bills_included: {
    label: "Bills included",
    kind: "boolean",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["dwelling", "room", "offer"],
    material: true,
  },
  pets_allowed: {
    label: "Pets allowed",
    kind: "boolean",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["dwelling", "room", "offer"],
    material: false,
  },
  furnished: {
    label: "Furnished",
    kind: "boolean",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["dwelling", "room", "offer"],
    material: false,
  },
  step_free_access: {
    label: "Step-free access",
    kind: "boolean",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["building", "dwelling", "room", "offer"],
    material: false,
  },
  area: {
    label: "Area",
    kind: "category",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["building", "dwelling", "room", "offer", "location"],
    material: true,
  },
  property_type: {
    label: "Property type",
    kind: "category",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["building", "dwelling", "room", "offer"],
    material: false,
  },
  condition: {
    label: "Property condition",
    kind: "category",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["building", "dwelling", "room", "offer"],
    material: false,
  },
  floor_area: {
    label: "Floor area",
    kind: "number",
    unit: "m2",
    aliases: { "ft2": 0.09290304 },
    objective: "max",
    eligibleLevels: ["dwelling", "room", "offer"],
    material: false,
  },
  monthly_cost: {
    label: "Monthly cost",
    kind: "number",
    unit: "currency_minor/month",
    aliases: {},
    objective: "min",
    eligibleLevels: ["dwelling", "room", "offer"],
    material: true,
  },
  upfront_cost: {
    label: "Upfront cost",
    kind: "number",
    unit: "currency_minor/oneoff",
    aliases: {},
    objective: "min",
    eligibleLevels: ["dwelling", "room", "offer"],
    material: true,
  },
  commute_minutes: {
    label: "Journey time",
    kind: "number",
    unit: "minutes",
    aliases: { min: 1 },
    objective: "min",
    eligibleLevels: ["dwelling", "room", "offer"],
    material: true,
  },
  annual_travel_minutes: {
    label: "Annual travel time",
    kind: "number",
    unit: "minutes/year",
    aliases: {},
    objective: "min",
    eligibleLevels: ["dwelling", "room", "offer"],
    material: false,
  },
  commute_cost: {
    label: "Monthly travel cost",
    kind: "number",
    unit: "currency_minor/month",
    aliases: {},
    objective: "min",
    eligibleLevels: ["dwelling", "room", "offer"],
    material: false,
  },
  community_evidence: {
    label: "Community observations",
    kind: "evidence",
    unit: "",
    aliases: {},
    objective: null,
    eligibleLevels: ["building", "dwelling", "room", "offer", "location"],
    material: false,
  },
} as const;

export type ComparisonAttribute = keyof typeof comparisonAttributeRegistry;
export type ComparisonLevel = "building" | "dwelling" | "room" | "offer" | "location";
export type EvidenceSource =
  | "passport"
  | "true_cost"
  | "location"
  | "community"
  | "listing"
  | "user"
  | "calculation";
export type ObservationStatus = "known" | "unknown" | "conflicting" | "not_applicable";
export type Freshness = "current" | "stale" | "unknown";
export type ComparisonEvidence = {
  source: EvidenceSource;
  verification: "unverified" | "corroborated" | "independently_verified" | "disputed";
  freshness: Freshness;
  observedAt: string | null;
  reference?: string;
};
export type ComparisonObservation = {
  attribute: ComparisonAttribute;
  status: ObservationStatus;
  value: string | number | boolean | null;
  unit: string;
  evidence: ComparisonEvidence[];
};
export type ComparisonCandidate = {
  id: string;
  label: string;
  level: ComparisonLevel;
  observations: ComparisonObservation[];
};

type AttributeKind = (typeof comparisonAttributeRegistry)[ComparisonAttribute]["kind"];
type ResolvedObservation = {
  status: ObservationStatus;
  value: string | number | boolean | null;
  unit: string;
  evidence: ComparisonEvidence[];
  freshness: Freshness;
};

const isPreferenceField = (field: ComparisonAttribute): field is PreferenceField =>
  Object.hasOwn(preferenceFields, field);

function numberValue(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function nonNegativeNumber(value: unknown): value is number {
  return numberValue(value) && value >= 0;
}

function evidenceVerification(value: PassportFact["verification"]): ComparisonEvidence["verification"] {
  if (value === "corroborated" || value === "independently_verified" || value === "disputed")
    return value;
  return "unverified";
}

function passportStatus(value: PassportFact["status"]): ObservationStatus {
  return value === "unavailable" ? "unknown" : value;
}

function normaliseObservation(
  attribute: ComparisonAttribute,
  observation: ComparisonObservation,
): ResolvedObservation {
  const definition = comparisonAttributeRegistry[attribute];
  if (observation.status !== "known" || observation.value === null)
    return {
      status: observation.status,
      value: null,
      unit: definition.unit,
      evidence: observation.evidence,
      freshness: freshnessOf(observation.evidence),
    };

  const value = observation.value;
  if (definition.kind === "number") {
    if (!nonNegativeNumber(value)) return unknownObservation(observation);
    if (observation.unit === definition.unit)
      return { status: "known", value, unit: definition.unit, evidence: observation.evidence,
        freshness: freshnessOf(observation.evidence) };
    const multiplier = (definition.aliases as Record<string, number>)[observation.unit];
    if (multiplier !== undefined)
      return { status: "known", value: value * multiplier, unit: definition.unit,
        evidence: observation.evidence, freshness: freshnessOf(observation.evidence) };
    const gbpUnit: Partial<Record<ComparisonAttribute, string>> = {
      weekly_rent: "GBP_minor/week",
      deposit: "GBP_minor/deposit",
      monthly_cost: "GBP_minor/month",
      upfront_cost: "GBP_minor/oneoff",
      commute_cost: "GBP_minor/month",
    };
    if (gbpUnit[attribute] === observation.unit)
      return { status: "known", value, unit: observation.unit, evidence: observation.evidence,
        freshness: freshnessOf(observation.evidence) };
    return unknownObservation(observation);
  }
  if (definition.kind === "boolean" && typeof value === "boolean")
    return { status: "known", value, unit: "", evidence: observation.evidence,
      freshness: freshnessOf(observation.evidence) };
  if (definition.kind === "category" && typeof value === "string" && value.trim())
    return { status: "known", value: value.normalize("NFKC").trim().toLocaleLowerCase("en-GB"),
      unit: "", evidence: observation.evidence, freshness: freshnessOf(observation.evidence) };
  if (definition.kind === "evidence" && typeof value === "string")
    return { status: "known", value, unit: "", evidence: observation.evidence,
      freshness: freshnessOf(observation.evidence) };
  return unknownObservation(observation);
}

function unknownObservation(observation: ComparisonObservation): ResolvedObservation {
  return {
    status: "unknown",
    value: null,
    unit: observation.unit,
    evidence: observation.evidence,
    freshness: freshnessOf(observation.evidence),
  };
}

function freshnessOf(evidence: ComparisonEvidence[]): Freshness {
  if (!evidence.length) return "unknown";
  if (evidence.some(item => item.freshness === "current")) return "current";
  if (evidence.some(item => item.freshness === "stale")) return "stale";
  return "unknown";
}

function sameValue(a: ResolvedObservation, b: ResolvedObservation) {
  return a.unit === b.unit && a.value === b.value;
}

function resolveCandidate(candidate: ComparisonCandidate): Map<ComparisonAttribute, ResolvedObservation> {
  const grouped = new Map<ComparisonAttribute, ComparisonObservation[]>();
  for (const observation of candidate.observations) {
    const entries = grouped.get(observation.attribute) ?? [];
    entries.push(observation);
    grouped.set(observation.attribute, entries);
  }
  const result = new Map<ComparisonAttribute, ResolvedObservation>();
  for (const [attribute, observations] of grouped) {
    const normalized = observations.map(item => normaliseObservation(attribute, item));
    const known = normalized.filter(item => item.status === "known");
    const evidence = normalized.flatMap(item => item.evidence)
      .sort((a, b) => `${a.source}:${a.reference ?? ""}`.localeCompare(`${b.source}:${b.reference ?? ""}`));
    const unreconciledKnown = normalized.some((item, index) =>
      observations[index].status === "known" && item.status === "unknown") && known.length > 0;
    if (normalized.some((item, index) => item.status === "conflicting" ||
        item.evidence.some(record => record.verification === "disputed")) ||
        known.some(item => !sameValue(item, known[0])) || unreconciledKnown) {
      result.set(attribute, { status: "conflicting", value: null,
        unit: comparisonAttributeRegistry[attribute].unit, evidence, freshness: freshnessOf(evidence) });
    } else if (known.length) {
      result.set(attribute, { ...known[0], evidence, freshness: freshnessOf(evidence) });
    } else if (normalized.every(item => item.status === "not_applicable")) {
      result.set(attribute, { status: "not_applicable", value: null,
        unit: comparisonAttributeRegistry[attribute].unit, evidence, freshness: freshnessOf(evidence) });
    } else {
      result.set(attribute, { status: "unknown", value: null,
        unit: comparisonAttributeRegistry[attribute].unit, evidence, freshness: freshnessOf(evidence) });
    }
  }
  return result;
}

function fromPassportFact(fact: PassportFact): ComparisonObservation | null {
  const attributeMap: Partial<Record<PassportFact["attribute"], ComparisonAttribute>> = {
    bedrooms: "bedrooms",
    bathrooms: "bathrooms",
    floor_area: "floor_area",
    physical_type: "property_type",
    property_condition: "condition",
    community: "community_evidence",
    neighbourhood: "community_evidence",
  };
  const attribute = attributeMap[fact.attribute];
  if (!attribute) return null;
  const value = fact.attribute === "community" || fact.attribute === "neighbourhood"
    ? "reported"
    : typeof fact.value === "object" && fact.value !== null && "amount" in fact.value
      ? fact.value.amount
      : typeof fact.value === "object" && fact.value !== null && "minorUnits" in fact.value
        ? fact.value.minorUnits
        : fact.value;
  return {
    attribute,
    status: fact.verification === "disputed" ? "conflicting" : passportStatus(fact.status),
    value: fact.status === "known" && (typeof value === "string" || typeof value === "number" ||
      typeof value === "boolean") ? value : null,
    unit: typeof fact.value === "object" && fact.value !== null && "unit" in fact.value
      ? String(fact.value.unit)
      : typeof fact.value === "object" && fact.value !== null && "currency" in fact.value
        ? `${String(fact.value.currency)}_minor/${attribute === "weekly_rent" ? "week" : "oneoff"}`
        : comparisonAttributeRegistry[attribute].unit,
    evidence: [{
      source: fact.source === "community" ? "community" : fact.source === "calculation" ? "calculation" :
        fact.source === "official" ? "passport" : fact.source === "listing" ? "listing" : "passport",
      verification: evidenceVerification(fact.verification),
      freshness: fact.freshness,
      observedAt: fact.observedAt,
      reference: fact.id,
    }],
  };
}

function fromPassportOffer(offer: PropertyPassport["offers"][number]): ComparisonObservation | null {
  if (offer.priceStatus !== "known" || offer.minorUnits === null || !offer.currency || !offer.period)
    return {
      attribute: "weekly_rent",
      status: offer.priceStatus === "not_applicable" ? "not_applicable" : "unknown",
      value: null,
      unit: "GBP_minor/week",
      evidence: [{
        source: "listing", verification: offer.verification, freshness: offer.freshness,
        observedAt: null, reference: offer.id,
      }],
    };
  const weekly = offer.period === "week" ? offer.minorUnits
    : offer.period === "month" ? offer.minorUnits * 12 / 52
      : offer.period === "year" ? offer.minorUnits / 52
        : null;
  if (weekly === null) return {
    attribute: "weekly_rent", status: "unknown", value: null, unit: "GBP_minor/week",
    evidence: [{
      source: "listing", verification: offer.verification, freshness: offer.freshness,
      observedAt: null, reference: offer.id,
    }],
  };
  return {
    attribute: "weekly_rent", status: "known", value: weekly,
    unit: `${offer.currency}_minor/week`,
    evidence: [{
      source: "listing", verification: offer.verification, freshness: offer.freshness,
      observedAt: null, reference: offer.id,
    }],
  };
}

export function passportObservations(passport: PropertyPassport): ComparisonObservation[] {
  return [
    ...passport.facts.map(fromPassportFact).filter((item): item is ComparisonObservation => item !== null),
    ...passport.offers.map(fromPassportOffer).filter((item): item is ComparisonObservation => item !== null),
    ...(passport.missing.includes("rent") ? [{
      attribute: "weekly_rent" as const, status: "unknown" as const, value: null, unit: "GBP_minor/week",
      evidence: [],
    }] : []),
    ...(passport.missing.includes("characteristics") ? [{
      attribute: "bedrooms" as const, status: "unknown" as const, value: null, unit: "bedrooms",
      evidence: [],
    }] : []),
  ];
}

export function trueCostObservations(cost: TrueCostResult): ComparisonObservation[] {
  const evidence: ComparisonEvidence[] = cost.evidence.map(item => ({
    source: "true_cost",
    verification: "unverified",
    freshness: "current",
    observedAt: null,
    reference: item.recordId,
  }));
  const monthly = cost.monthlyCost;
  const upfront = cost.upfrontCashRequirement;
  return [
    {
      attribute: "monthly_cost",
      status: monthly && cost.unknownExpenseCategories.length === 0 ? "known" : "unknown",
      value: monthly && cost.unknownExpenseCategories.length === 0 ? monthly.minorUnits : null,
      unit: monthly ? `${monthly.currency}_minor/month` : "GBP_minor/month",
      evidence: evidence.length ? evidence : [{
        source: "true_cost", verification: "unverified", freshness: "current",
        observedAt: null, reference: cost.calculationVersion,
      }],
    },
    {
      attribute: "upfront_cost",
      status: upfront && cost.unknownPayments.length === 0 ? "known" : "unknown",
      value: upfront && cost.unknownPayments.length === 0 ? upfront.minorUnits : null,
      unit: upfront ? `${upfront.currency}_minor/oneoff` : "GBP_minor/oneoff",
      evidence: evidence.length ? evidence : [{
        source: "true_cost", verification: "unverified", freshness: "current",
        observedAt: null, reference: cost.calculationVersion,
      }],
    },
  ];
}

export function locationObservations(result: CommuteEstimate): ComparisonObservation[] {
  const known = result.availability === "available";
  const evidence: ComparisonEvidence[] = [{
    source: "location",
    verification: "unverified",
    freshness: "current",
    observedAt: null,
    reference: "estimateCommute",
  }];
  return [
    {
      attribute: "annual_travel_minutes",
      status: known && result.annualTravelMinutes !== null ? "known" : "unknown",
      value: known ? result.annualTravelMinutes : null,
      unit: "minutes/year",
      evidence,
    },
    {
      attribute: "commute_cost",
      status: known && result.monthly !== null ? "known" : "unknown",
      value: known ? result.monthly?.minorUnits ?? null : null,
      unit: result.monthly ? `${result.monthly.currency}_minor/month` : "GBP_minor/month",
      evidence,
    },
  ];
}

export function communityObservations(facts: PassportFact[]): ComparisonObservation[] {
  return facts.filter(fact => fact.source === "community" ||
    fact.attribute === "community" || fact.attribute === "neighbourhood")
    .map(fact => ({
      attribute: "community_evidence",
      status: fact.verification === "disputed" ? "conflicting" as const
        : fact.status === "known" ? "known" as const : "unknown" as const,
      value: fact.status === "known" ? "reported" : null,
      unit: "",
      evidence: [{
        source: "community" as const,
        verification: evidenceVerification(fact.verification),
        freshness: fact.freshness,
        observedAt: fact.observedAt,
        reference: fact.id,
      }],
    }));
}

export function listingCandidate(input: {
  id: string;
  label: string;
  area?: string | null;
  weeklyRent?: number | null;
  billsPerWeek?: number | null;
  contractWeeks?: number | null;
  deposit?: number | null;
  commute?: string | null;
  bedrooms?: number | null;
  observations?: ComparisonObservation[];
}): ComparisonCandidate {
  const evidence = (reference: string): ComparisonEvidence[] => [{
    source: "listing",
    verification: "unverified",
    freshness: "unknown",
    observedAt: null,
    reference,
  }];
  const observations: ComparisonObservation[] = [...(input.observations ?? [])];
  const numeric = (attribute: ComparisonAttribute, value: number | null | undefined, unit: string) => {
    observations.push({
      attribute,
      status: nonNegativeNumber(value) ? "known" : "unknown",
      value: nonNegativeNumber(value) ? value : null,
      unit,
      evidence: evidence(input.id),
    });
  };
  numeric("weekly_rent", nonNegativeNumber(input.weeklyRent) ? input.weeklyRent * 100 : null, "GBP_minor/week");
  numeric("contract_weeks", input.contractWeeks, "weeks");
  numeric("deposit", nonNegativeNumber(input.deposit) ? Math.round(input.deposit * 100) : null,
    "GBP_minor/deposit");
  numeric("bedrooms", input.bedrooms, "bedrooms");
  observations.push({
    attribute: "bills_included",
    status: numberValue(input.billsPerWeek) ? "known" : "unknown",
    value: numberValue(input.billsPerWeek) ? input.billsPerWeek === 0 : null,
    unit: "",
    evidence: evidence(input.id),
  });
  observations.push({
    attribute: "area",
    status: input.area?.trim() ? "known" : "unknown",
    value: input.area?.trim() ?? null,
    unit: "",
    evidence: evidence(input.id),
  });
  const minutes = input.commute?.match(/\b(\d+)\s*min(?:ute)?s?\b/i)?.[1];
  observations.push({
    attribute: "commute_minutes",
    status: minutes ? "known" : "unknown",
    value: minutes ? Number(minutes) : null,
    unit: "minutes",
    evidence: evidence(input.id),
  });
  return { id: input.id, label: input.label, level: "offer", observations };
}

export type ConstraintAssessment = ConstraintResult & {
  evidenceStatus: ObservationStatus;
  freshness: Freshness;
};
export type CriterionContribution = {
  id: string;
  field: PreferenceField;
  label: string;
  source: WeightedPreference["source"];
  value: PreferenceValue;
  unit: string;
  weight: number;
  score: number;
  weightedPoints: number;
  freshness: Freshness;
};
export type VerificationQuestion = {
  attribute: ComparisonAttribute;
  question: string;
  status: ObservationStatus | "missing";
};
export type CandidateDecision = {
  engineVersion: typeof COMPARISON_ENGINE_VERSION;
  normalisationVersion: typeof NORMALISATION_VERSION;
  candidateId: string;
  constraints: ConstraintAssessment[];
  suitabilityScore: number | null;
  criterionContributions: CriterionContribution[];
  unknownPreferenceCount: number;
  notApplicablePreferenceCount: number;
  evidenceCoverage: {
    covered: number;
    relevant: number;
    percent: number | null;
    missing: ComparisonAttribute[];
    conflicting: ComparisonAttribute[];
    stale: ComparisonAttribute[];
  };
  verificationQuestions: VerificationQuestion[];
  errors: string[];
  observations: Map<ComparisonAttribute, ResolvedObservation>;
};

const coverageBaseline: ComparisonAttribute[] = [
  "weekly_rent", "contract_weeks", "bills_included", "area", "commute_minutes",
  "monthly_cost", "upfront_cost",
];
const questionText: Partial<Record<ComparisonAttribute, string>> = {
  weekly_rent: "Can you confirm the weekly rent and what it covers?",
  bedrooms: "Can you confirm the number of bedrooms?",
  bathrooms: "Can you confirm the number of bathrooms?",
  contract_weeks: "Can you confirm the contract length?",
  bills_included: "Are any bills included in the rent, and are there caps?",
  pets_allowed: "Can you confirm whether pets are permitted?",
  furnished: "Is the property furnished?",
  step_free_access: "Can you confirm whether the home has step-free access?",
  area: "Can you confirm the property's area or locality?",
  property_type: "Can you confirm the property or dwelling type?",
  condition: "Can the property's current condition be verified?",
  floor_area: "Can you confirm the measured floor area and unit?",
  monthly_cost: "Can you verify the complete recurring monthly costs?",
  upfront_cost: "Can you verify the deposit and other move-in costs?",
  deposit: "Can you verify the deposit amount and payment timing?",
  commute_minutes: "Can you check a route at your usual travel time?",
  annual_travel_minutes: "Can the regular route and travel schedule be verified?",
  commute_cost: "Can you verify fares and other regular travel costs?",
};

function preferenceScore(preference: WeightedPreference, value: PreferenceValue): number {
  const definition = comparisonAttributeRegistry[preference.field];
  if (definition.kind === "category") {
    return typeof value === "string" &&
      value.normalize("NFKC").trim().toLocaleLowerCase("en-GB") ===
        String(preference.desiredValue).normalize("NFKC").trim().toLocaleLowerCase("en-GB")
      ? 1 : 0;
  }
  if (definition.kind !== "number" || preference.direction === "match")
    return value === preference.desiredValue ? 1 : 0;
  if (!numberValue(value) || !numberValue(preference.desiredValue)) return 0;
  const desired = preference.desiredValue;
  const scale = preference.acceptableRange
    ? Math.max(preference.acceptableRange.max - preference.acceptableRange.min, 1)
    : Math.max(Math.abs(desired), 1);
  if (preference.direction === "prefer_less")
    return value <= desired ? 1 : Math.max(0, 1 - (value - desired) / scale);
  return value >= desired ? 1 : Math.max(0, 1 - (desired - value) / scale);
}

function preferenceUnitValue(field: PreferenceField, value: string | number | boolean): PreferenceValue {
  return ["weekly_rent", "deposit", "monthly_cost", "upfront_cost", "commute_cost"]
      .includes(field) && numberValue(value)
    ? value / 100
    : value;
}

export function evaluateCandidate(
  candidate: ComparisonCandidate,
  constraints: HardConstraint[],
  preferences: WeightedPreference[],
): CandidateDecision {
  const validation = validateHousingPreferences(constraints, preferences);
  const errors = validation.ok ? [] : validation.errors;
  const observations = resolveCandidate(candidate);
  const relevant = [...new Set<ComparisonAttribute>([
    ...coverageBaseline,
    ...constraints.map(item => item.field),
    ...preferences.map(item => item.field),
  ])];
  const asFacts: Partial<Record<PreferenceField, PreferenceValue | null | { state: "not_applicable" }>> = {};
  for (const field of Object.keys(comparisonAttributeRegistry) as ComparisonAttribute[]) {
    if (!isPreferenceField(field)) continue;
    const definition = comparisonAttributeRegistry[field];
    if (!(definition.eligibleLevels as readonly ComparisonLevel[]).includes(candidate.level)) {
      asFacts[field] = { state: "not_applicable" };
      continue;
    }
    const observation = observations.get(field);
    asFacts[field] = observation?.status === "known" && observation.value !== null
      ? preferenceUnitValue(field, observation.value as PreferenceValue)
      : null;
  }
  const normalisedConstraints = validation.hardConstraints.map(constraint => {
    const definition = comparisonAttributeRegistry[constraint.field];
    return definition.kind === "category" && typeof constraint.value === "string"
      ? { ...constraint, value: constraint.value.normalize("NFKC").trim().toLocaleLowerCase("en-GB") }
      : constraint;
  });
  const constraintResults = errors.length ? [] : evaluateHardConstraints(normalisedConstraints, asFacts);
  const assessedConstraints: ConstraintAssessment[] = constraintResults.map(item => {
    const observation = observations.get(item.field);
    const applicable = (comparisonAttributeRegistry[item.field].eligibleLevels as readonly ComparisonLevel[])
      .includes(candidate.level);
    return {
      ...item,
      status: applicable ? item.status : "not_applicable",
      evidenceStatus: applicable ? observation?.status ?? "unknown" : "not_applicable",
      freshness: applicable ? observation?.freshness ?? "unknown" : "unknown",
    };
  });

  const criterionContributions: CriterionContribution[] = [];
  if (!errors.length) for (const preference of validation.weightedPreferences) {
    if (!(comparisonAttributeRegistry[preference.field].eligibleLevels as readonly ComparisonLevel[])
      .includes(candidate.level)) continue;
    const observation = observations.get(preference.field);
    if (!observation || observation.status !== "known" || observation.value === null) continue;
    const preferenceValue = preferenceUnitValue(preference.field, observation.value as PreferenceValue);
    const score = preferenceScore(preference, preferenceValue);
    criterionContributions.push({
      id: preference.id,
      field: preference.field,
      label: comparisonAttributeRegistry[preference.field].label,
      source: preference.source,
      value: preferenceValue,
      unit: observation.unit,
      weight: preference.weight,
      score,
      weightedPoints: score * preference.weight,
      freshness: observation.freshness,
    });
  }
  const totalWeight = criterionContributions.reduce((sum, item) => sum + item.weight, 0);
  const applicablePreferenceCount = errors.length ? 0 : validation.weightedPreferences.filter(preference =>
    (comparisonAttributeRegistry[preference.field].eligibleLevels as readonly ComparisonLevel[])
      .includes(candidate.level)).length;
  const suitabilityScore = totalWeight
    ? Math.round(criterionContributions.reduce((sum, item) => sum + item.weightedPoints, 0) /
      totalWeight * 10000) / 100
    : null;
  const missing = relevant.filter(attribute => !observations.has(attribute) ||
    observations.get(attribute)?.status === "unknown");
  const conflicting = relevant.filter(attribute => observations.get(attribute)?.status === "conflicting");
  const stale = relevant.filter(attribute => observations.get(attribute)?.status === "known" &&
    observations.get(attribute)?.freshness === "stale");
  const covered = relevant.filter(attribute => {
    const observation = observations.get(attribute);
    return observation?.status === "known" && observation.evidence.length > 0;
  }).length;
  const questions = [...new Set([
    ...constraints.map(item => item.field),
    ...preferences.map(item => item.field),
    ...coverageBaseline.filter(attribute => comparisonAttributeRegistry[attribute].material),
  ])]
    .filter(attribute => {
      const observation = observations.get(attribute);
      return !observation || observation.status === "unknown" || observation.status === "conflicting";
    })
    .map(attribute => ({
      attribute,
      question: questionText[attribute] ?? `Can you verify ${comparisonAttributeRegistry[attribute].label.toLowerCase()}?`,
      status: observations.get(attribute)?.status ?? "missing" as const,
    }))
    .slice(0, 5);

  return {
    engineVersion: COMPARISON_ENGINE_VERSION,
    normalisationVersion: NORMALISATION_VERSION,
    candidateId: candidate.id,
    constraints: assessedConstraints,
    suitabilityScore,
    criterionContributions,
    unknownPreferenceCount: applicablePreferenceCount - criterionContributions.length,
    notApplicablePreferenceCount: errors.length ? 0 : validation.weightedPreferences.length - applicablePreferenceCount,
    evidenceCoverage: {
      covered,
      relevant: relevant.length,
      percent: relevant.length ? Math.round(covered / relevant.length * 100) : null,
      missing,
      conflicting,
      stale,
    },
    verificationQuestions: questions,
    errors,
    observations,
  };
}

export type TradeoffAnalysis = {
  objectiveAttributes: ComparisonAttribute[];
  nonDominatedIds: string[];
  strengths: Record<string, ComparisonAttribute[]>;
  weaknesses: Record<string, ComparisonAttribute[]>;
  decision: "clear_leader" | "tradeoff" | "insufficient_evidence";
  leaderId: string | null;
};

export function analyzeTradeoffs(
  decisions: CandidateDecision[],
  preferences: WeightedPreference[],
): TradeoffAnalysis {
  if (new Set(decisions.map(item => item.candidateId)).size !== decisions.length)
    throw new Error("Comparison candidate IDs must be unique.");
  const selectedPreferences = new Map(preferences.map(item => [item.field, item]));
  const preferredObjectives = preferences
    .map(item => item.field)
    .filter(attribute => comparisonAttributeRegistry[attribute].kind === "number" &&
      (itemDirection(selectedPreferences.get(attribute)) !== "match"));
  const hasPreferenceObjectives = preferredObjectives.length > 0;
  const objectiveAttributes = [...new Set<ComparisonAttribute>(
    preferredObjectives.length ? preferredObjectives : [
      "weekly_rent", "monthly_cost", "upfront_cost", "commute_minutes", "bedrooms",
    ],
  )].filter(attribute => comparisonAttributeRegistry[attribute].objective !== null &&
    (hasPreferenceObjectives || (decisions.length > 1 && decisions.some(decision => {
      const observation = decision.observations.get(attribute);
      return observation?.status === "known" && numberValue(observation.value);
    }))));
  const strengths: Record<string, ComparisonAttribute[]> = {};
  const weaknesses: Record<string, ComparisonAttribute[]> = {};
  for (const decision of decisions) {
    strengths[decision.candidateId] = [];
    weaknesses[decision.candidateId] = [];
    for (const attribute of objectiveAttributes) {
      const values = decisions.map(item => item.observations.get(attribute))
        .filter((item): item is ResolvedObservation => item?.status === "known" && numberValue(item.value));
      const own = decision.observations.get(attribute);
      if (own?.status !== "known" || !numberValue(own.value) || values.length < 2) continue;
      if (values.some(item => item.unit !== own.unit)) continue;
      const distinct = new Set(values.map(item => item.value));
      if (distinct.size < 2) continue;
      const direction = isPreferenceField(attribute) ? selectedPreferences.get(attribute)?.direction : undefined;
      const objective = direction && direction !== "match"
        ? direction === "prefer_more" ? "max" : "min"
        : comparisonAttributeRegistry[attribute].objective;
      const best = objective === "min" ? Math.min(...values.map(item => item.value as number))
        : Math.max(...values.map(item => item.value as number));
      const worst = objective === "min" ? Math.max(...values.map(item => item.value as number))
        : Math.min(...values.map(item => item.value as number));
      if (own.value === best) strengths[decision.candidateId].push(attribute);
      if (own.value === worst) weaknesses[decision.candidateId].push(attribute);
    }
  }

  const fullyComparable = decisions.filter(decision =>   objectiveAttributes.length > 0 &&
  objectiveAttributes.every(attribute => {
    const item = decision.observations.get(attribute);
    return item?.status === "known" && numberValue(item.value) &&
      decisions.every(other => other.observations.get(attribute)?.unit === item.unit);
  }));
  const dominates = (left: CandidateDecision, right: CandidateDecision) => {
    let strictlyBetter = false;
    for (const attribute of objectiveAttributes) {
      const a = left.observations.get(attribute)?.value;
      const b = right.observations.get(attribute)?.value;
      if (!numberValue(a) || !numberValue(b)) return false;
      if (left.observations.get(attribute)?.unit !== right.observations.get(attribute)?.unit)
        return false;
      const preference = isPreferenceField(attribute) ? selectedPreferences.get(attribute) : undefined;
      const direction = preference?.direction && preference.direction !== "match"
        ? preference.direction === "prefer_more" ? "max" : "min"
        : comparisonAttributeRegistry[attribute].objective;
      const better = direction === "min" ? a <= b : a >= b;
      if (!better) return false;
      if (a !== b) strictlyBetter = true;
    }
    return strictlyBetter;
  };
  const nonDominatedIds = decisions
    .filter(candidate => !fullyComparable.some(other => other.candidateId !== candidate.candidateId &&
      dominates(other, candidate)))
    .map(candidate => candidate.candidateId);
  const leaderIds = fullyComparable.filter(candidate =>
    decisions.every(other => other.candidateId === candidate.candidateId || dominates(candidate, other)))
    .map(item => item.candidateId);
  const decision = leaderIds.length === 1 ? "clear_leader"
    : fullyComparable.length < 2 ? "insufficient_evidence" : "tradeoff";
  return {
    objectiveAttributes,
    nonDominatedIds,
    strengths,
    weaknesses,
    decision,
    leaderId: leaderIds.length === 1 ? leaderIds[0] : null,
  };
}

function itemDirection(preference?: WeightedPreference): WeightedPreference["direction"] | undefined {
  return preference?.direction;
}

export function comparisonObservation(
  attribute: ComparisonAttribute,
  value: string | number | boolean | null,
  status: ObservationStatus,
  unit: string = comparisonAttributeRegistry[attribute].unit,
  evidence: ComparisonEvidence[] = [],
): ComparisonObservation {
  return { attribute, value, status, unit, evidence };
}

export function supportedComparisonAttributes(): ComparisonAttribute[] {
  return Object.keys(comparisonAttributeRegistry) as ComparisonAttribute[];
}

export function comparisonAttributeKind(attribute: ComparisonAttribute): AttributeKind {
  return comparisonAttributeRegistry[attribute].kind;
}
