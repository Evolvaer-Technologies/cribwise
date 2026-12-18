type Period = "weekly" | "monthly";
type Basis = "room" | "property" | "person" | "unknown";
export type ListingPrice = { amount: number; period: Period; basis: Basis };

const room = /\b(?:per[- ]room|each room)\b|\/room\b/i;
const property = /\b(?:(?:whole|entire|per)[- ](?:property|house|flat|apartment|home))\b/i;
const person = /\b(?:per person|pppw|pppcm|pp)\b/i;

function records(value: unknown): Record<string, unknown>[] {
  return (Array.isArray(value) ? value : [value]).filter(
    (v) => v && typeof v === "object" && !Array.isArray(v),
  );
}

export function listingPrice(text: string, listings: Record<string, unknown>[]) {
  const values = new Map<string, { amount: number; period: Period }>();
  const bases = new Set<Basis>();
  let ambiguous = false;
  function add(amount: number, period: Period, context: string) {
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 999999 ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6
    )
      return;
    if (room.test(context)) bases.add("room");
    if (property.test(context)) bases.add("property");
    if (person.test(context)) bases.add("person");
    values.set(period + amount, { amount, period });
  }
  const clean = text.replace(/\s+/g, " ");
  const pattern =
    /(?:£|\bGBP ) *(\d{1,3}(?:,\d{3})+|\d{1,6})(\.\d{1,2})? *(?:(?:per |\/)(?:room|person|property) *)?(\/ *(?:week|month)|per (?:week|(?:calendar )?month)|weekly|monthly|pppw|pppcm|pw|pcm|pm)\b/gi;
  if (
    /\b(?:from|starting at|up to|minimum|between) *:? *(?:£|GBP)|£[\d,.]+ *(?:pw|pcm|per week|per month)? *(?:(?:[-–—]|to) *£?\d|(?:or|and) *£\d)/i.test(
      clean,
    )
  )
    ambiguous = true;
  for (const match of clean.matchAll(pattern)) {
    const before = clean.slice(Math.max(0, match.index - 48), match.index);
    const after = clean.slice(match.index + match[0].length, match.index + match[0].length + 48);
    if (
      /(?:deposit|bills|utilities|fee) *(?::|of)? *$/i.test(before) ||
      /^ *(?:extra )?(?:bills|deposit|fee)\b(?! (?:included|excluded|not included))/i.test(after)
    )
      continue;
    add(
      Number(match[1].replaceAll(",", "") + (match[2] ?? "")),
      /week|pw$/i.test(match[3]) ? "weekly" : "monthly",
      before + match[0] + after,
    );
  }
  for (const listing of listings) {
    const context = [listing.name, listing.description]
      .filter((v) => typeof v === "string")
      .join(" ")
      .slice(0, 240);
    for (const offer of records(listing.offers)) {
      if (offer.lowPrice !== undefined || offer.highPrice !== undefined) {
        ambiguous = true;
        continue;
      }
      for (const spec of records(offer.priceSpecification ?? offer)) {
        const unit = String(spec.unitText ?? spec.unitCode ?? offer.unitText ?? "");
        const currency = String(spec.priceCurrency ?? offer.priceCurrency ?? "").toUpperCase();
        const raw = spec.price ?? offer.price;
        if (currency !== "GBP" || !/^\d+(?:\.\d{1,2})?$/.test(String(raw))) continue;
        const weekly = /\b(week|weekly|wek)\b/i.test(unit);
        const monthly = /\b(month|monthly|mon)\b/i.test(unit);
        if (weekly && monthly) ambiguous = true;
        if (weekly !== monthly) add(Number(raw), weekly ? "weekly" : "monthly", unit + " " + context);
      }
    }
  }
  if (ambiguous || values.size > 1 || bases.size > 1) return { ambiguous: true };
  const value = values.values().next().value;
  if (!value) return {};
  const price: ListingPrice = { ...value, basis: bases.values().next().value ?? "unknown" };
  return {
    price,
    weeklyRent: price.period === "weekly" && price.basis !== "property" ? price.amount : undefined,
  };
}
