import { privateInput } from "./data-origin";

export type LocalOption = {
  name: string;
  area: string;
  weeklyRent: number | null;
  deposit: number | null;
  bills: "included" | "excluded" | "partial" | "unknown";
  internet: "included" | "available" | "unavailable" | "unknown";
  roomType: string;
  contractWeeks: number | null;
  commuteMinutes: number | null;
  commuteMode: "walk" | "cycle" | "transit" | "drive" | "unknown";
  pros: string;
  concerns: string;
  reviewedByUser: boolean;
  sourceUrl?: string;
  images?: string[];
};

export type ComparisonSnapshot = {
  id: string;
  createdAt: string;
  profileId: string | null;
  profileVersion: number | null;
  engineVersion: string;
  normalisationVersion: string;
  evidenceReferences: string[];
  tradeoffDecision: "clear_leader" | "tradeoff" | "insufficient_evidence";
  nonDominatedIds: string[];
  results: {
    candidateId: string;
    label: string;
    suitabilityScore: number | null;
    constraints: { field: string; status: string }[];
    evidenceCoverage: {
      covered: number;
      relevant: number;
      missing: string[];
      conflicting: string[];
      stale: string[];
    };
  }[];
  scenario?: {
    version: string;
    assumptions: {
      candidateId: string;
      rentChangeWeekly: number;
      utilitiesWeekly: number | null;
      commuteChangeMinutes: number;
      occupancy: number;
      weeklyCostPerPerson: number | null;
      monthlyCostPerPersonMinor: number | null;
      commuteMinutes: number | null;
      suitabilityScore: number | null;
    }[];
    priorityWeights: { preferenceId: string; weight: number }[];
    tradeoffDecision: "clear_leader" | "tradeoff" | "insufficient_evidence";
  };
};

// Keep existing A/B decisions readable and extend the labels to AA, AB, ...
export function optionSide(index: number): string {
  let label = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label;
  }
  return label;
}

export type LocalComparison = {
  origin: "user_private";
  id: string;
  title: string;
  destination: string;
  createdAt: string;
  options: LocalOption[];
  decision?: { side: string; note: string; savedAt: string };
  history?: ComparisonSnapshot[];
};



function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeOption(value: unknown): LocalOption | null {
  if (!isRecord(value) || typeof value.name !== "string" || !value.name.trim()) return null;
  const bills = ["included", "excluded", "partial"].includes(String(value.bills))
    ? value.bills as LocalOption["bills"]
    : "unknown";

  return {
    name: value.name.slice(0, 100),
    area: typeof value.area === "string" ? value.area.slice(0, 100) : "",
    weeklyRent: typeof value.weeklyRent === "number" && Number.isFinite(value.weeklyRent) && value.weeklyRent >= 0
      ? value.weeklyRent : null,
    deposit: typeof value.deposit === "number" && Number.isFinite(value.deposit) && value.deposit >= 0
      ? value.deposit : null,
    bills,
    internet: ["included", "available", "unavailable"].includes(String(value.internet))
      ? value.internet as LocalOption["internet"] : "unknown",
    roomType: typeof value.roomType === "string" ? value.roomType.slice(0, 100) : "",
    contractWeeks: typeof value.contractWeeks === "number" && Number.isInteger(value.contractWeeks) &&
      value.contractWeeks > 0 && value.contractWeeks <= 104 ? value.contractWeeks : null,
    commuteMinutes: typeof value.commuteMinutes === "number" && Number.isInteger(value.commuteMinutes) &&
      value.commuteMinutes >= 0 && value.commuteMinutes <= 240 ? value.commuteMinutes : null,
    commuteMode: ["walk", "cycle", "transit", "drive"].includes(String(value.commuteMode))
      ? value.commuteMode as LocalOption["commuteMode"] : "unknown",
    pros: typeof value.pros === "string" ? value.pros.slice(0, 600) : "",
    concerns: typeof value.concerns === "string" ? value.concerns.slice(0, 600) : "",
    reviewedByUser: value.reviewedByUser === true,
    sourceUrl: typeof value.sourceUrl === "string" && value.sourceUrl.length <= 2_000 && /^https?:\/\//i.test(value.sourceUrl)
      ? value.sourceUrl : undefined,
    images: Array.isArray(value.images) ? value.images.filter((image): image is string =>
      typeof image === "string" && image.length <= 2_000 && /^https?:\/\//i.test(image)).slice(0, 8) : [],
  };
}

function validStringArray(value: unknown, maximum: number): value is string[] {
  return Array.isArray(value) && value.length <= maximum &&
    value.every(item => typeof item === "string" && item.length <= 300);
}

function normalizeSnapshot(value: unknown): ComparisonSnapshot | null {
  if (!isRecord(value) || typeof value.id !== "string" || value.id.length > 100 ||
      typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt)) ||
      !(value.profileId === null || (typeof value.profileId === "string" && value.profileId.length <= 100)) ||
      !(value.profileVersion === null || (typeof value.profileVersion === "number" &&
        Number.isInteger(value.profileVersion) && value.profileVersion > 0)) ||
      typeof value.engineVersion !== "string" || value.engineVersion.length > 80 ||
      typeof value.normalisationVersion !== "string" || value.normalisationVersion.length > 80 ||
      !validStringArray(value.evidenceReferences, 300) ||
      !["clear_leader", "tradeoff", "insufficient_evidence"].includes(String(value.tradeoffDecision)) ||
      !validStringArray(value.nonDominatedIds, 100) ||
      !Array.isArray(value.results) || value.results.length < 2 || value.results.length > 100) return null;

  const results = value.results.flatMap((raw): ComparisonSnapshot["results"] => {
    if (!isRecord(raw) || typeof raw.candidateId !== "string" ||
        typeof raw.label !== "string" || raw.label.length > 100 ||
        !(raw.suitabilityScore === null ||
          (typeof raw.suitabilityScore === "number" && Number.isFinite(raw.suitabilityScore) &&
            raw.suitabilityScore >= 0 && raw.suitabilityScore <= 100)) ||
        !Array.isArray(raw.constraints) ||
        !raw.constraints.every(item => isRecord(item) && typeof item.field === "string" &&
          item.field.length <= 80 && typeof item.status === "string" && item.status.length <= 40) ||
        !isRecord(raw.evidenceCoverage) ||
        !Number.isInteger(raw.evidenceCoverage.covered) || !Number.isInteger(raw.evidenceCoverage.relevant) ||
        (raw.evidenceCoverage.covered as number) < 0 ||
        (raw.evidenceCoverage.relevant as number) < (raw.evidenceCoverage.covered as number) ||
        !validStringArray(raw.evidenceCoverage.missing, 100) ||
        !validStringArray(raw.evidenceCoverage.conflicting, 100) ||
        !validStringArray(raw.evidenceCoverage.stale, 100)) return [];
    return [{
      candidateId: raw.candidateId,
      label: raw.label,
      suitabilityScore: raw.suitabilityScore as number | null,
      constraints: raw.constraints.map(item => ({
        field: String((item as Record<string, unknown>).field),
        status: String((item as Record<string, unknown>).status),
      })),
      evidenceCoverage: {
        covered: raw.evidenceCoverage.covered as number,
        relevant: raw.evidenceCoverage.relevant as number,
        missing: raw.evidenceCoverage.missing,
        conflicting: raw.evidenceCoverage.conflicting,
        stale: raw.evidenceCoverage.stale,
      },
    }];
  });
  if (results.length !== value.results.length) return null;

  let scenario: ComparisonSnapshot["scenario"];
  if (value.scenario !== undefined) {
    if (!isRecord(value.scenario) || typeof value.scenario.version !== "string" ||
        value.scenario.version.length > 80 ||
        !Array.isArray(value.scenario.assumptions) || value.scenario.assumptions.length !== results.length ||
        !Array.isArray(value.scenario.priorityWeights) || value.scenario.priorityWeights.length > 40 ||
        !value.scenario.priorityWeights.every(item => isRecord(item) &&
          typeof item.preferenceId === "string" && typeof item.weight === "number" &&
          Number.isFinite(item.weight) && item.weight >= 1 && item.weight <= 10) ||
        !["clear_leader", "tradeoff", "insufficient_evidence"].includes(String(value.scenario.tradeoffDecision)))
      return null;
    const assumptions = value.scenario.assumptions.flatMap((raw): NonNullable<ComparisonSnapshot["scenario"]>["assumptions"] => {
      if (!isRecord(raw) || typeof raw.candidateId !== "string" || raw.candidateId.length > 300 ||
          typeof raw.rentChangeWeekly !== "number" || !Number.isFinite(raw.rentChangeWeekly) ||
          !(raw.utilitiesWeekly === null || (typeof raw.utilitiesWeekly === "number" &&
            Number.isFinite(raw.utilitiesWeekly) && raw.utilitiesWeekly >= 0)) ||
          typeof raw.commuteChangeMinutes !== "number" || !Number.isFinite(raw.commuteChangeMinutes) ||
          !Number.isInteger(raw.occupancy) || (raw.occupancy as number) < 1 || (raw.occupancy as number) > 20 ||
          !(raw.weeklyCostPerPerson === null || (typeof raw.weeklyCostPerPerson === "number" &&
            Number.isFinite(raw.weeklyCostPerPerson) && raw.weeklyCostPerPerson >= 0)) ||
          !(raw.monthlyCostPerPersonMinor === null || (typeof raw.monthlyCostPerPersonMinor === "number" &&
            Number.isFinite(raw.monthlyCostPerPersonMinor) && raw.monthlyCostPerPersonMinor >= 0)) ||
          !(raw.commuteMinutes === null || (typeof raw.commuteMinutes === "number" &&
            Number.isFinite(raw.commuteMinutes) && raw.commuteMinutes >= 0)) ||
          !(raw.suitabilityScore === null || (typeof raw.suitabilityScore === "number" &&
            Number.isFinite(raw.suitabilityScore) && raw.suitabilityScore >= 0 && raw.suitabilityScore <= 100))) return [];
      return [{
        candidateId: raw.candidateId,
        rentChangeWeekly: raw.rentChangeWeekly,
        utilitiesWeekly: raw.utilitiesWeekly as number | null,
        commuteChangeMinutes: raw.commuteChangeMinutes,
        occupancy: raw.occupancy as number,
        weeklyCostPerPerson: raw.weeklyCostPerPerson as number | null,
        monthlyCostPerPersonMinor: raw.monthlyCostPerPersonMinor as number | null,
        commuteMinutes: raw.commuteMinutes as number | null,
        suitabilityScore: raw.suitabilityScore as number | null,
      }];
    });
    if (assumptions.length !== value.scenario.assumptions.length) return null;
    scenario = {
      version: value.scenario.version,
      assumptions,
      priorityWeights: value.scenario.priorityWeights.map(item => ({
        preferenceId: String((item as Record<string, unknown>).preferenceId),
        weight: Number((item as Record<string, unknown>).weight),
      })),
      tradeoffDecision: value.scenario.tradeoffDecision as NonNullable<ComparisonSnapshot["scenario"]>["tradeoffDecision"],
    };
  }

  return {
    id: value.id,
    createdAt: value.createdAt,
    profileId: value.profileId,
    profileVersion: value.profileVersion as number | null,
    engineVersion: value.engineVersion,
    normalisationVersion: value.normalisationVersion,
    evidenceReferences: value.evidenceReferences,
    tradeoffDecision: value.tradeoffDecision as ComparisonSnapshot["tradeoffDecision"],
    nonDominatedIds: value.nonDominatedIds,
    results,
    ...(scenario ? { scenario } : {}),
  };
}

export function normalizeLocalComparisons(stored: unknown): LocalComparison[] {
    if (!Array.isArray(stored)) return [];
    return stored.flatMap((item): LocalComparison[] => {
      if (!isRecord(item) || !privateInput(item) || typeof item.id !== "string" || typeof item.title !== "string" ||
        typeof item.createdAt !== "string" || !Array.isArray(item.options) || item.options.length < 2) {
        return [];
      }
      if (!item.options.every(privateInput) || (item.decision && !privateInput(item.decision))) return [];
      const options = item.options.map(normalizeOption);
      if (!options.every((option): option is LocalOption => option !== null)) return [];
      const rawDecision = isRecord(item.decision) ? item.decision : null;
      const decision: LocalComparison["decision"] = rawDecision && typeof rawDecision.side === "string" &&
        options.some((_, index) => optionSide(index) === rawDecision.side) &&
        typeof rawDecision.note === "string" && typeof rawDecision.savedAt === "string"
        ? { side: rawDecision.side, note: rawDecision.note.slice(0, 1_000), savedAt: rawDecision.savedAt }
        : undefined;
      const history = item.history === undefined ? [] :
        Array.isArray(item.history) && item.history.length <= 20
          ? item.history.map(normalizeSnapshot)
          : null;
      if (history === null || history.some(snapshot => snapshot === null)) return [];
      return [{
        origin: "user_private",
        id: item.id,
        title: item.title.slice(0, 160),
        destination: typeof item.destination === "string" ? item.destination.slice(0, 100) : "",
        createdAt: item.createdAt,
        options,
        decision,
        history: history as ComparisonSnapshot[],
      }];
    });
}
