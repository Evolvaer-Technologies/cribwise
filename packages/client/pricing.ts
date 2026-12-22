type Price = { rent: number; bills: number; weeks: number; deposit?: number | null };
export const total = <T extends Price>(house: T) => (Math.round(house.rent * 100) + Math.round(house.bills * 100)) * house.weeks / 100;

export function weeklyTotal<T extends Price>(house: T) {
  return (Math.round(house.rent * 100) + Math.round(house.bills * 100)) / 100;
}

export function rankCosts<T extends Price>(homes: T[], focus: "weekly" | "contract" | "deposit") {
  const cost = focus === "contract" ? total : focus === "weekly" ? weeklyTotal : (h: T) => h.deposit ?? Infinity;
  const ranked = homes.filter(h => Number.isFinite(cost(h))).sort((a,b) => cost(a) - cost(b));
  if (!ranked.length) return null;
  const first = ranked[0];
  const lowest = cost(first);
  const winners = ranked.filter(h => cost(h) === lowest);
  const next = ranked.find(h => cost(h) > lowest);
  const alternate = focus === "weekly" ? total : weeklyTotal;
  const other = ranked.reduce((best,h) => alternate(h) < alternate(best) ? h : best);
  const difference = alternate(first) - alternate(other);
  const weeks = Math.abs(first.weeks - other.weeks);
  return { first, lowest, winners, next, gap: next ? cost(next) - lowest : null, other, difference, weeks };
}
