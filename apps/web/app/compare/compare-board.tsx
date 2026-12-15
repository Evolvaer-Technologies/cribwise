"use client";

import Link from "next/link";
import { useRef, useState } from "react";

type House = {
  name: string;
  area: string;
  rent: number;
  bills: number;
  deposit: number | null;
  weeks: number;
  commute: string;
};

const examples: House[] = [
  { name: "Oak House", area: "Fallowfield, Manchester", rent: 142, bills: 0, deposit: 250, weeks: 51, commute: "12 min walk" },
  { name: "The Mill", area: "Salford Quays", rent: 128, bills: 18, deposit: 600, weeks: 44, commute: "24 min bus" },
  { name: "Victoria Court", area: "Headingley, Leeds", rent: 135, bills: 0, deposit: 300, weeks: 51, commute: "9 min walk" },
];
const people = ["Maya", "Jonas", "Priya", "Sam"];
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });
const money = (n: number) => gbp.format(n);
const total = (house: House) => (Math.round(house.rent * 100) + Math.round(house.bills * 100)) * house.weeks / 100;
const rows: [string, (house: House) => string][] = [
  ["Rent per week", h => money(h.rent)],
  ["Bills per week", h => h.bills ? money(h.bills) : "Included"],
  ["Deposit", h => h.deposit === null ? "Unknown" : money(h.deposit)],
  ["Contract length", h => h.weeks + " weeks"],
  ["Commute to campus", h => h.commute || "Unknown"],
  ["True cost per person", h => money(total(h))],
];

export function CompareBoard() {
  const [houses, setHouses] = useState(examples);
  const [choice, setChoice] = useState<number | null>(null);
  const add = useRef<HTMLDialogElement>(null);
  const vote = useRef<HTMLDialogElement>(null);
  const votes = [1, 1, 0, choice];
  const counts = houses.map((_, i) => votes.filter(v => v === i).length);
  const highest = Math.max(...counts);
  const winners = houses.filter((_, i) => counts[i] === highest);
  const favourite = winners.length === 1 ? winners[0] : null;
  const cheapest = houses.reduce((best, h) => total(h) < total(best) ? h : best);
  const extras = houses.length > examples.length;

  function reset() {
    setHouses(examples);
    setChoice(null);
  }

  return <>
    <section className="cream">
      <div className="cw-wrap compare-intro">
        <div>
          <p className="cw-kicker">Compare · Flat 4B · Demo</p>
          <h1>{extras ? houses.length : "Three"} houses.<br />One honest answer.</h1>
          <p>Real cost per person across the whole contract, not just the weekly rent on the listing.</p>
          <div className="compare-actions">
            <button className="cw-pill white" onClick={() => add.current?.showModal()}>+ Add a listing</button>
            {(extras || choice !== null) && <button onClick={reset}>Reset demo</button>}
          </div>
        </div>
        <a className="white group-progress" href="#votes">
          <p className="cw-kicker">Your group</p>
          <div className="cw-dots">{people.map(person => <i key={person} />)}</div>
          <strong className="display">{choice === null ? 3 : 4} of 4 have voted</strong>
          {choice === null ? "Sam still needs to pick" : "Everyone has voted"}
        </a>
      </div>
    </section>
    <div className="cw-wrap compare-body">
      <section className="house-cards" aria-label="Homes under consideration">
        {houses.map((h, i) => <article className={["blue","yellow","pink"][i % 3]} key={i}>
          <div className="skyline"><span /><span /><span />
            {favourite === h && <b>Group favourite</b>}
          </div>
          <h2>{h.name}</h2>
          <div>{h.area}</div>
          <strong className="display">{money(total(h))}</strong>
          <small>true cost per person · {money(h.rent)}/wk rent</small>
          <b>{h.commute || "Commute unknown"}</b>
          <small>{h.bills ? `Bills +${money(h.bills)}/wk` : "Bills included"}</small>
        </article>)}
      </section>
      <section className="line-items">
        <p className="cw-kicker">Line by line</p>
        <h2>Where the money actually goes.</h2>
        <div className="cost-scroll" role="region" aria-label="Compare costs across houses" tabIndex={0}>
          <table>
            <thead><tr><td />{houses.map((h,i) => <th key={i} scope="col">{h.name}</th>)}</tr></thead>
            <tbody>{rows.map(([label, value]) => <tr key={label}>
              <th scope="row">{label}</th>
              {houses.map((h,i) => <td key={i}>{value(h)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <p>Totals include rent and bills for the full contract. Deposits are shown separately.</p>
      </section>
    </div>
    <section className="dark" id="votes">
      <div className="cw-wrap vote-board">
        <div>
          <p className="cw-kicker">Group votes</p>
          <h2 aria-live="polite">{favourite ? `${favourite.name} is winning.` : "It’s a tie."}</h2>
          <p>{favourite ? `${highest} of 4 votes for ${favourite.name}.` : winners.map(h => h.name).join(" and ") + " have two votes each."} {cheapest.name} costs {money(total(cheapest))} over the contract, the lowest total.</p>
          <button className="cw-pill yellow" onClick={() => vote.current?.showModal()}>{choice === null ? "Cast my vote" : "Change my vote"}</button>
        </div>
        <ul>{people.map((person,i) => {
          const index = votes[i];
          return <li key={person}><div><i />{person}</div>
            <strong className="display" data-leader={index !== null && houses[index] === favourite}>
              {index === null ? "Waiting…" : houses[index].name}
            </strong>
          </li>;
        })}</ul>
      </div>
    </section>
    <dialog ref={vote} aria-labelledby="vote-heading">
      <h2 id="vote-heading">Vote as Sam</h2>
      <p>This demo vote stays on this page. Your group won’t receive it.</p>
      {houses.map((h,i) => <button className="vote-pick" key={i} aria-pressed={choice === i}
        onClick={() => { setChoice(i); vote.current?.close(); }}>{h.name} · {money(total(h))}</button>)}
      <button onClick={() => vote.current?.close()}>Cancel</button>
    </dialog>
    <dialog ref={add} aria-labelledby="add-heading">
      <h2 id="add-heading">Add a listing</h2>
      <p>Try a house in this demo until you reload. To import links and save two places, <Link href="/create">create a comparison</Link>.</p>
      <form onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const field = (key: string) => String(data.get(key) ?? "").trim();
        setHouses([...houses, {
          name: field("name"), area: field("area"), rent: Number(field("rent")),
          weeks: Number(field("weeks")), bills: Number(field("bills")),
          deposit: field("deposit") ? Number(field("deposit")) : null, commute: field("commute"),
        }]);
        form.reset();
        add.current?.close();
      }}>
        <label>House name<input name="name" required pattern=".*\S.*" maxLength={80} /></label>
        <label>Area<input name="area" required pattern=".*\S.*" maxLength={80} /></label>
        <label>Weekly rent per person (£)<input name="rent" required type="number" min="0" step=".01" max="100000" /></label>
        <label>Weekly bills per person (£)<input name="bills" required type="number" min="0" step=".01" max="100000" placeholder="0 if included" /></label>
        <label>Contract weeks<input name="weeks" required type="number" min="1" max="104" /></label>
        <label>Deposit (£, optional)<input name="deposit" type="number" min="0" max="100000" step=".01" /></label>
        <label>Commute (optional)<input name="commute" maxLength={60} placeholder="15 min walk" /></label>
        <div className="compare-actions"><button className="cw-pill blue">Add house</button>
          <button type="button" onClick={() => add.current?.close()}>Cancel</button></div>
      </form>
    </dialog>
  </>;
}
