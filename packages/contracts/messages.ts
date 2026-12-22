import { z } from "zod";
import type { MarketResult } from "./markets";
const english = {
  rentWeekly: "Weekly rent",
  contractWeeks: "Contract weeks",
  contractRent: "Contract rent",
  averageMonthly: "Average monthly rent",
  unavailable: "Unavailable",
};
export type MessageKey = keyof typeof english;
const translation = z.partialRecord(
  z.enum(Object.keys(english) as [MessageKey, ...MessageKey[]]),
  z.string().trim().min(1).max(500),
);
export function translator(locale: string, catalogues: ReadonlyMap<string, unknown>) {
  const [tag] = Intl.getCanonicalLocales(locale);
  const preferred = translation.safeParse(catalogues.get(tag));
  const language = translation.safeParse(catalogues.get(tag.split("-")[0]));
  return (key: MessageKey): Exclude<MarketResult<string>, { status: "unavailable" }> => {
    const text = preferred.data?.[key] ?? language.data?.[key];
    if (text) return { status: "available", value: text };
    if (tag.split("-")[0] === "en") return { status: "available", value: english[key] };
    return { status: "limited", reason: "english_fallback", value: english[key] };
  };
}
