import { useState } from "react";
import { optionSide, type LocalOption } from "../../../lib/local-comparisons";
import { parsePence } from "../../../lib/parse-pence";

const currency = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const moneyInput = (minor: number) => (minor / 100).toFixed(2);
const money = (minor: number) => currency.format(minor / 100);

export function CostPlanner({ options }: { options: LocalOption[] }) {
  const [weeklyBills, setWeeklyBills] = useState(() => options.map(() => ""));
  const [limit, setLimit] = useState("");
  const [contract, setContract] = useState(false);
  const budget = parsePence(limit);
  const estimates = options.map((home, index) => {
    const input = weeklyBills[index].trim();
    const bills = !input && home.bills === "included" ? 0 : parsePence(input);
    const rent = home.weeklyRent === null ? null : parsePence(String(home.weeklyRent));
    const weekly = rent === null || bills === null ? null : rent + bills;
    const weeks = contract ? home.contractWeeks : 1;
    const amount = weekly === null || weeks === null ? null : weekly * weeks;
    return { home, rent, bills, weekly, amount, weeks };
  });
  function updateBills(index: number, value: string) {
    setWeeklyBills(current => current.map((entry, i) => i === index ? value : entry));
  }
  const amounts = estimates.flatMap(item => item.amount === null ? [] : [item.amount]);
  const maximum = Math.max(0, ...amounts);
  const sameTerm = options.every(home => home.contractWeeks === options[0].contractWeeks);
  const complete = amounts.length === options.length;

  return <section className="cost-planner rent-planner" aria-labelledby="cost-planner-title">
    <p className="eyebrow">Plan your budget</p>
    <h2 id="cost-planner-title">Rent and bills estimate</h2>
    <p>Try different bills here. Your saved costs stay unchanged.</p>
    <label>Weekly limit including bills (£, optional)
      <input inputMode="decimal" value={limit} placeholder="No limit" onChange={event => setLimit(event.target.value)} />
    </label>
    {limit.trim() && budget === null && <p role="alert">Enter a non-negative limit with up to two decimal places.</p>}
    {budget !== null && <div className="limit-overview" role="status">
      <strong>{estimates.filter(({ weekly }) => weekly !== null && weekly <= budget).length} of {options.length} within your weekly limit</strong>
      <div className="limit-homes">
        {estimates.map(({ home, weekly }, index) => {
          const state = weekly === null ? "Unknown" : weekly > budget ? "Over" : weekly === budget ? "At limit" : "Under";
          return <span key={index} data-fit={state}>
            <b>{optionSide(index)} · {home.name}</b>{state}
          </span>;
        })}
      </div>
    </div>}
    <div className="rent-period" role="group" aria-label="Estimate period">
      <button aria-pressed={!contract} onClick={() => setContract(false)}>Weekly</button>
      <button aria-pressed={contract} onClick={() => setContract(true)}>Full contract</button>
    </div>
    <div className="cost-planner-grid">
      {estimates.map(({ home, rent, bills, weekly, amount, weeks }, index) =>
        <div className="cost-planner-option" key={index}>
          <strong>Option {optionSide(index)} · {home.name}</strong>
          <p>{home.bills === "included" ? "Bills included · enter extras only" :
            home.bills === "unknown" ? "Bills arrangement unknown" :
            home.bills === "partial" ? "Some bills included" : "Bills excluded"}</p>
          <label htmlFor={`extra-bills-${index}`}>Extra bills per week (£)<span className="sr-only"> for {home.name}</span></label>
          <div className="bill-adjust">
            <button type="button" aria-label={`Decrease bills for ${home.name} by £1`}
              disabled={bills === null || bills < 100}
              onClick={() => bills !== null && updateBills(index, moneyInput(bills - 100))}>−£1</button>
            <input id={`extra-bills-${index}`} inputMode="decimal" value={weeklyBills[index]}
              placeholder={home.bills === "included" ? "0" : "Unknown"}
              onChange={event => updateBills(index, event.target.value)} />
            <button type="button" aria-label={`Increase bills for ${home.name} by £1`}
              disabled={bills === null || parsePence(moneyInput(bills + 100)) === null}
              onClick={() => bills !== null && updateBills(index, moneyInput(bills + 100))}>+£1</button>
          </div>
          {weeklyBills[index].trim() && bills === null && <p role="alert">Enter £0 or more with up to two decimal places.</p>}
          <div aria-live="polite">
            {amount !== null && weeks !== null && rent !== null && bills !== null ? <>
              <p className="cost-planner-total">{money(amount)} {contract ? `over ${weeks} weeks` : "per week"}</p>
              <div className="rent-stack" aria-hidden="true">
                <i style={{ width: maximum ? rent * weeks / maximum * 100 + "%" : "0%" }} />
                <i style={{ width: maximum ? bills * weeks / maximum * 100 + "%" : "0%" }} />
              </div>
              <div className="rent-key"><span>Rent {money(rent * weeks)}</span><span>Extras {money(bills * weeks)}</span></div>
            </> : <p>{rent === null ? "Weekly rent missing" : bills === null ? "Add a bills estimate" : "Contract length missing"}</p>}
            {weekly !== null && budget !== null && <p className="rent-fit" data-over={weekly > budget}>
              {weekly === budget ? "At your weekly limit" :
                `${money(Math.abs(budget - weekly))} ${weekly > budget ? "over" : "under"} your weekly limit`}
            </p>}
          </div>
          <small>Deposit: {home.deposit === null ? "not provided" : currency.format(home.deposit)}</small>
        </div>)}
    </div>
    {complete && (!contract || sameTerm) && <p className="cost-planner-gap">
      {contract ? "Contract" : "Weekly"} difference · {money(maximum - Math.min(...amounts))}
    </p>}
    {contract && !sameTerm && <p>Contract lengths differ or are missing. Check the weeks alongside each total.</p>}
    <small>Estimates exclude deposits, one-off fees and unlisted costs. Confirm bills with each provider.</small>
  </section>;
}
