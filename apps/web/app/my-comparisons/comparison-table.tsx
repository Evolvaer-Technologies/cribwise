import type { LocalComparison, LocalOption } from "../../lib/local-comparisons";

const currency = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });

export function contractRent(option: LocalOption) {
  return option.weeklyRent !== null && option.contractWeeks !== null
    ? option.weeklyRent * option.contractWeeks : null;
}

const money = (amount: number | null) => amount === null ? "Unknown" : currency.format(amount);

export function ComparisonTable({ comparison, compact = false }: {
  comparison: Pick<LocalComparison, "title" | "options" | "destination">;
  compact?: boolean;
}) {
  const { options, destination } = comparison;
  const rows: [string, (option: LocalOption) => string][] = [
    ["Weekly rent", option => money(option.weeklyRent)],
    ["Contract", option => option.contractWeeks === null ? "Unknown" : `${option.contractWeeks} weeks`],
    ["Total rent", option => money(contractRent(option))],
  ];
  if (!compact) {
    rows.push(
      ["Bills", option => ({ included: "Included", excluded: "Extra", partial: "Partly included", unknown: "Unknown" })[option.bills]],
      ["Deposit", option => money(option.deposit)],
      ["Room", option => option.roomType || "Unknown"],
    );
    if (destination) rows.push([`To ${destination}`, option => {
      const mode = { walk: "Walk", cycle: "Cycle", drive: "Drive", transit: "Public transport", unknown: "" }[option.commuteMode];
      return option.commuteMinutes === null ? "Unknown" : [mode, `${option.commuteMinutes} min`].filter(Boolean).join(" · ");
    }]);
  }
  return (
    <div className="rent-scroll" tabIndex={options.length > 2 ? 0 : undefined}>
    <table style={options.length > 2 ? { minWidth: (options.length + 1) * 9 + "rem" } : undefined} className="rent-grid" aria-label={`Costs for ${comparison.title}`}>
      <thead><tr>
        <th scope="col">Place</th>
        {options.map((option, index) => <th scope="col" key={index}>
          {option.name}
          {option.area && <small>{option.area}</small>}
        </th>)}
      </tr></thead>
      <tbody>{rows.map(([label, value]) => <tr key={label}>
        <th scope="row">{label}</th>
        {options.map((option, index) => <td key={index}>{value(option)}</td>)}
      </tr>)}</tbody>
    </table>
    </div>
  );
}
