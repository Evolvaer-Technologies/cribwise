import { convertPeriod, explainFact, moneyFromDecimal, type ExplanationFact } from "@evolvaer/contracts";
import { total, type House } from "../app/flat-demo";
import type { Topic } from "./comparison-question";

export function weeklyTotal(house: House) {
  return (Math.round(house.rent * 100) + Math.round(house.bills * 100)) / 100;
}

export function rankCosts(homes: House[], focus: "weekly" | "contract" | "deposit") {
  const cost = focus === "contract" ? total : focus === "weekly" ? weeklyTotal : (h: House) => h.deposit ?? Infinity;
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

const gbp = (value: number) => moneyFromDecimal(String(value), "GBP", 2);
export function comparisonFacts(home: House, focus: Exclude<Topic, "unsupported">): ExplanationFact[] {
  const source = (field: "rent" | "bills" | "deposit" | "weeks") =>
    ({ origin: home.origin, home: home.name, field });
  const evidence = [source("rent"), source("bills")];
  switch (focus) {
    case "weekly": {
      const amount = gbp(weeklyTotal(home));
      return [
        { topic: "weekly", amount, calculation: "Weekly rent plus extra bills", evidence },
        { topic: "monthly", amount: convertPeriod(amount, "week", "month"),
          calculation: "Weekly total converted to an average month", evidence },
      ];
    }
    case "contract":
      return [{ topic: "contract", amount: gbp(total(home)), evidence: [...evidence, source("weeks")],
        calculation: "Weekly total for " + home.weeks + " weeks" }];
    case "bills":
      return [{ topic: "bills", included: home.bills === 0 ? "included" : "excluded", evidence: [source("bills")] }];
    case "deposit":
      return [home.deposit === null ? { topic: "missing", field: "deposit" }
        : { topic: "deposit", amount: gbp(home.deposit), evidence: [source("deposit")] }];
    case "journey":
      return [{ topic: "missing", field: "commute" }];
    case "checks":
      return [];
  }
}

export function comparisonDetails(home: House, focus: Exclude<Topic, "unsupported">) {
  return comparisonFacts(home, focus).map(fact => explainFact(fact, "detailed"));
}
