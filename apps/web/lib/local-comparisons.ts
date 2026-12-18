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
      return [{ origin: "user_private", id: item.id, title: item.title.slice(0, 160), destination: typeof item.destination === "string" ? item.destination.slice(0, 100) : "", createdAt: item.createdAt, options, decision }];
    });
}
