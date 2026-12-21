export const householdTypes = [
  "individual",
  "couple",
  "family",
  "student",
  "professional",
  "shared_household",
  "custom",
] as const;

export type HouseholdType = (typeof householdTypes)[number];
export const preferenceFields = {
  weekly_rent: { kind: "number", label: "Weekly rent per person", unit: "GBP/week" },
  bedrooms: { kind: "number", label: "Bedrooms", unit: "bedrooms" },
  bathrooms: { kind: "number", label: "Bathrooms", unit: "bathrooms" },
  contract_weeks: { kind: "number", label: "Contract length", unit: "weeks" },
  deposit: { kind: "number", label: "Deposit", unit: "GBP" },
  monthly_cost: { kind: "number", label: "Monthly cost", unit: "GBP/month" },
  upfront_cost: { kind: "number", label: "Upfront cost", unit: "GBP" },
  commute_minutes: { kind: "number", label: "Journey time", unit: "minutes" },
  annual_travel_minutes: { kind: "number", label: "Annual travel time", unit: "minutes/year" },
  commute_cost: { kind: "number", label: "Monthly travel cost", unit: "GBP/month" },
  floor_area: { kind: "number", label: "Floor area", unit: "m2" },
  bills_included: { kind: "boolean", label: "Bills included", unit: "" },
  pets_allowed: { kind: "boolean", label: "Pets allowed", unit: "" },
  furnished: { kind: "boolean", label: "Furnished", unit: "" },
  step_free_access: { kind: "boolean", label: "Step-free access", unit: "" },
  area: { kind: "text", label: "Area", unit: "" },
  property_type: { kind: "text", label: "Property type", unit: "" },
  condition: { kind: "text", label: "Property condition", unit: "" },
} as const;

export type PreferenceField = keyof typeof preferenceFields;
export type PreferenceValue = string | number | boolean;
export type ConstraintOperator = "equals" | "at_least" | "at_most";
export type HardConstraint = {
  id: string;
  field: PreferenceField;
  operator: ConstraintOperator;
  value: PreferenceValue;
};
export type WeightedPreference = {
  id: string;
  field: PreferenceField;
  desiredValue: PreferenceValue;
  weight: number;
  direction: "match" | "prefer_more" | "prefer_less";
  acceptableRange?: { min: number; max: number };
  source: "explicit" | "inferred";
};
export type DestinationPreference = {
  id: string;
  locationId: string;
  locationLabel: string;
  locationPrecision: string;
  kind: "work" | "school" | "university" | "other";
  daysOfWeek: number[];
  weeksPerYear: number;
  arrivalBy: string | null;
  departureAfter: string | null;
  overnight: boolean;
};
export type FinancialPreferences = {
  maximumMonthlyExpenditureMinor: number | null;
  upfrontAffordabilityMinor: number | null;
  monthlyContributionMinor: number | null;
  monthlyBufferMinor: number | null;
};
export type HousingProfile = {
  id: string;
  name: string;
  householdType: HouseholdType;
  weeklyBudget: number | null;
  preferredAreas: string[];
  hardConstraints: HardConstraint[];
  weightedPreferences: WeightedPreference[];
  destinationPreferences: DestinationPreference[];
  financialPreferences: FinancialPreferences;
  recommendationsEnabled: boolean;
  feedbackProcessingAllowed: boolean;
  onboardingCompleted: boolean;
  isDefault: boolean;
  version: number;
  updatedAt: string;
};

export const emptyFinancialPreferences: FinancialPreferences = {
  maximumMonthlyExpenditureMinor: null,
  upfrontAffordabilityMinor: null,
  monthlyContributionMinor: null,
  monthlyBufferMinor: null,
};

const isClockTime = (value: unknown): value is string =>
  typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

function validDestinationPreferences(value: unknown): value is DestinationPreference[] {
  if (!Array.isArray(value) || value.length > 8) return false;
  return value.every(item => isRecord(item) &&
    typeof item.id === "string" && item.id.length > 0 && item.id.length <= 64 &&
    typeof item.locationId === "string" && /^[0-9a-f-]{36}$/i.test(item.locationId) &&
    typeof item.locationLabel === "string" && item.locationLabel.trim().length > 0 &&
      item.locationLabel.length <= 200 &&
    typeof item.locationPrecision === "string" && item.locationPrecision.length <= 32 &&
    ["work", "school", "university", "other"].includes(String(item.kind)) &&
    Array.isArray(item.daysOfWeek) && item.daysOfWeek.length > 0 && item.daysOfWeek.length <= 7 &&
      item.daysOfWeek.every(day => Number.isInteger(day) && day >= 1 && day <= 7) &&
      new Set(item.daysOfWeek).size === item.daysOfWeek.length &&
    typeof item.weeksPerYear === "number" && Number.isInteger(item.weeksPerYear) &&
      item.weeksPerYear >= 1 && item.weeksPerYear <= 52 &&
    (item.arrivalBy === null || isClockTime(item.arrivalBy)) &&
    (item.departureAfter === null || isClockTime(item.departureAfter)) &&
    typeof item.overnight === "boolean" &&
    (!(item.arrivalBy && item.departureAfter) || item.arrivalBy !== item.departureAfter) &&
    (!(item.arrivalBy && item.departureAfter) ||
      item.overnight === (item.departureAfter < item.arrivalBy)) &&
    (!item.overnight || (!!item.arrivalBy && !!item.departureAfter &&
      item.departureAfter < item.arrivalBy)) &&
    ((item.arrivalBy === null) === (item.departureAfter === null)));
}

function validFinancialPreferences(value: unknown): value is FinancialPreferences {
  if (!isRecord(value)) return false;
  const fields: (keyof FinancialPreferences)[] = [
    "maximumMonthlyExpenditureMinor",
    "upfrontAffordabilityMinor",
    "monthlyContributionMinor",
    "monthlyBufferMinor",
  ];
  return fields.every(field => value[field] === null ||
    (Number.isSafeInteger(value[field]) && (value[field] as number) >= 0 &&
      (value[field] as number) <= 1_000_000_000)) &&
    !(typeof value.maximumMonthlyExpenditureMinor === "number" &&
      typeof value.monthlyBufferMinor === "number" &&
      value.monthlyBufferMinor > value.maximumMonthlyExpenditureMinor);
}

const fieldNames = Object.keys(preferenceFields) as PreferenceField[];
const operators = ["equals", "at_least", "at_most"] as const;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isField = (value: unknown): value is PreferenceField =>
  typeof value === "string" && fieldNames.includes(value as PreferenceField);
const isHouseholdType = (value: unknown): value is HouseholdType =>
  typeof value === "string" && householdTypes.includes(value as HouseholdType);

function validFieldValue(field: PreferenceField, value: unknown): value is PreferenceValue {
  const kind = preferenceFields[field].kind;
  if (kind === "number") return typeof value === "number" && Number.isFinite(value) && value >= 0;
  if (kind === "boolean") return typeof value === "boolean";
  return typeof value === "string" && value.trim().length > 0 && value.length <= 100;
}

export function validateHousingPreferences(
  hardConstraints: unknown,
  weightedPreferences: unknown,
): { ok: boolean; errors: string[]; hardConstraints: HardConstraint[]; weightedPreferences: WeightedPreference[] } {
  const errors: string[] = [];
  const constraints: HardConstraint[] = [];
  const preferences: WeightedPreference[] = [];

  if (!Array.isArray(hardConstraints) || hardConstraints.length > 40) {
    errors.push("Add no more than 40 hard constraints.");
  } else {
    for (const [index, raw] of hardConstraints.entries()) {
      if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id || raw.id.length > 64 ||
          !isField(raw.field) || !operators.includes(raw.operator as ConstraintOperator) ||
          !validFieldValue(raw.field as PreferenceField, raw.value) ||
          (raw.operator !== "equals" && preferenceFields[raw.field as PreferenceField].kind !== "number")) {
        errors.push(`Hard constraint ${index + 1} is invalid.`);
        continue;
      }
      constraints.push({
        id: raw.id,
        field: raw.field as PreferenceField,
        operator: raw.operator as ConstraintOperator,
        value: raw.value as PreferenceValue,
      });
    }
    if (new Set(constraints.map(item => item.id)).size !== constraints.length)
      errors.push("Hard constraint IDs must be unique.");
    for (const field of fieldNames) {
      const current = constraints.filter(item => item.field === field);
      const equals = current.filter(item => item.operator === "equals");
      const mins = current.filter(item => item.operator === "at_least");
      const maxes = current.filter(item => item.operator === "at_most");
      if (equals.some(item => item.value !== equals[0]?.value))
        errors.push(`${preferenceFields[field].label} has contradictory exact requirements.`);
      const minimum = Math.max(...mins.map(item => item.value as number), -Infinity);
      const maximum = Math.min(...maxes.map(item => item.value as number), Infinity);
      if (minimum > maximum ||
          (equals[0] && typeof equals[0].value === "number" &&
            (equals[0].value < minimum || equals[0].value > maximum)))
        errors.push(`${preferenceFields[field].label} has contradictory ranges.`);
      if (equals[0] && current.some(item => item.operator !== "equals" && item.value !== equals[0].value))
        errors.push(`${preferenceFields[field].label} exact and range requirements conflict.`);
    }
  }

  if (!Array.isArray(weightedPreferences) || weightedPreferences.length > 40) {
    errors.push("Add no more than 40 weighted preferences.");
  } else {
    for (const [index, raw] of weightedPreferences.entries()) {
      const range = isRecord(raw) && isRecord(raw.acceptableRange) ? raw.acceptableRange : undefined;
      if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id || raw.id.length > 64 ||
          !isField(raw.field) || !validFieldValue(raw.field as PreferenceField, raw.desiredValue) ||
          !Number.isInteger(raw.weight) || (raw.weight as number) < 1 || (raw.weight as number) > 5 ||
          !["match", "prefer_more", "prefer_less"].includes(String(raw.direction)) ||
          !["explicit", "inferred"].includes(String(raw.source)) ||
          (raw.direction !== "match" && preferenceFields[raw.field as PreferenceField].kind !== "number") ||
          (range && (
            preferenceFields[raw.field as PreferenceField].kind !== "number" ||
            typeof range.min !== "number" || !Number.isFinite(range.min) ||
            typeof range.max !== "number" || !Number.isFinite(range.max) ||
            range.min < 0 || range.min > range.max ||
            typeof raw.desiredValue !== "number" ||
            raw.desiredValue < range.min || raw.desiredValue > range.max
          ))) {
        errors.push(`Weighted preference ${index + 1} is invalid.`);
        continue;
      }
      preferences.push({
        id: raw.id,
        field: raw.field as PreferenceField,
        desiredValue: raw.desiredValue as PreferenceValue,
        weight: raw.weight as number,
        direction: raw.direction as WeightedPreference["direction"],
        ...(range ? { acceptableRange: { min: range.min as number, max: range.max as number } } : {}),
        source: raw.source as WeightedPreference["source"],
      });
    }
    if (new Set(preferences.map(item => item.id)).size !== preferences.length)
      errors.push("Weighted preference IDs must be unique.");
    if (new Set(preferences.map(item => item.field)).size !== preferences.length)
      errors.push("Use one weighted preference per field.");
  }

  return { ok: errors.length === 0, errors, hardConstraints: constraints, weightedPreferences: preferences };
}

export function normaliseHousingProfile(value: unknown): HousingProfile | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string" ||
      !isHouseholdType(value.householdType) || typeof value.onboardingCompleted !== "boolean" ||
      typeof value.isDefault !== "boolean" || !Number.isInteger(value.version) ||
      typeof value.updatedAt !== "string" ||
      (value.weeklyBudget !== null && (!Number.isInteger(value.weeklyBudget) ||
        (value.weeklyBudget as number) < 80 || (value.weeklyBudget as number) > 500)) ||
      !Array.isArray(value.preferredAreas) || value.preferredAreas.length > 5 ||
      value.preferredAreas.some(area => typeof area !== "string" || !area.trim() || area.length > 80))
    return null;
  const validated = validateHousingPreferences(value.hardConstraints, value.weightedPreferences);
  if (!validated.ok) return null;
  const destinationPreferences = value.destinationPreferences ?? [];
  const financialPreferences = value.financialPreferences ?? emptyFinancialPreferences;
  if (!validDestinationPreferences(destinationPreferences) ||
      !validFinancialPreferences(financialPreferences) ||
      (value.recommendationsEnabled !== undefined && typeof value.recommendationsEnabled !== "boolean") ||
      (value.feedbackProcessingAllowed !== undefined && typeof value.feedbackProcessingAllowed !== "boolean"))
    return null;
  return {
    id: value.id,
    name: value.name.trim().slice(0, 80),
    householdType: value.householdType,
    weeklyBudget: value.weeklyBudget as number | null,
    preferredAreas: [...new Set((value.preferredAreas as string[]).map(area => area.trim()))],
    hardConstraints: validated.hardConstraints,
    weightedPreferences: validated.weightedPreferences,
    destinationPreferences,
    financialPreferences,
    recommendationsEnabled: value.recommendationsEnabled !== false,
    feedbackProcessingAllowed: value.feedbackProcessingAllowed === true,
    onboardingCompleted: value.onboardingCompleted,
    isDefault: value.isDefault,
    version: value.version as number,
    updatedAt: value.updatedAt,
  };
}

export type ConstraintFact = PreferenceValue | null | undefined | { state: "not_applicable" };
export type ConstraintResult = { id: string; field: PreferenceField; status: "satisfied" | "violated" | "unknown" | "not_applicable" };

export function evaluateHardConstraints(
  constraints: HardConstraint[],
  facts: Partial<Record<PreferenceField, ConstraintFact>>,
): ConstraintResult[] {
  return constraints.map(constraint => {
    const fact = facts[constraint.field];
    if (isRecord(fact) && fact.state === "not_applicable")
      return { id: constraint.id, field: constraint.field, status: "not_applicable" };
    if (fact === null || fact === undefined || !validFieldValue(constraint.field, fact))
      return { id: constraint.id, field: constraint.field, status: "unknown" };
    const matched = constraint.operator === "equals" ? fact === constraint.value
      : constraint.operator === "at_least" ? (fact as number) >= (constraint.value as number)
      : (fact as number) <= (constraint.value as number);
    return { id: constraint.id, field: constraint.field, status: matched ? "satisfied" : "violated" };
  });
}

export function evaluateWeightedPreferences(
  preferences: WeightedPreference[],
  facts: Partial<Record<PreferenceField, ConstraintFact>>,
): { score: number | null; explicitCount: number; inferredCount: number } {
  let total = 0;
  let weights = 0;
  let explicitCount = 0;
  let inferredCount = 0;
  for (const preference of preferences) {
    const fact = facts[preference.field];
    if (fact === null || fact === undefined || (isRecord(fact) && fact.state === "not_applicable") ||
        !validFieldValue(preference.field, fact)) continue;
    const kind = preferenceFields[preference.field].kind;
    let score: number;
    if (kind !== "number" || preference.direction === "match") {
      score = fact === preference.desiredValue ? 1 : 0;
    } else if (preference.acceptableRange) {
      const { min, max } = preference.acceptableRange;
      score = (fact as number) >= min && (fact as number) <= max
        ? 1
        : preference.direction === "prefer_more"
          ? Math.max(0, Math.min(1, (fact as number) / Math.max(max, 1)))
          : Math.max(0, Math.min(1, (max - (fact as number)) / Math.max(max - min, 1)));
    } else {
      const satisfied = preference.direction === "prefer_more"
        ? (fact as number) >= (preference.desiredValue as number)
        : (fact as number) <= (preference.desiredValue as number);
      score = satisfied ? 1 : 0;
    }
    total += score * preference.weight;
    weights += preference.weight;
    if (preference.source === "explicit") explicitCount++;
    else inferredCount++;
  }
  return {
    score: weights ? Math.round((total / weights) * 100) / 100 : null,
    explicitCount,
    inferredCount,
  };
}
