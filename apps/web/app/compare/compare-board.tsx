"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { examples, money, people, total, useFlatDemo, type House } from "../flat-demo";

const rows: [string, (house: House) => string][] = [
  ["Rent per week", h => money(h.rent)],
  ["Bills per week", h => h.bills ? money(h.bills) : "Included"],
  ["Deposit", h => h.deposit === null ? "Unknown" : money(h.deposit)],
  ["Contract length", h => h.weeks + " weeks"],
  ["Commute to campus", h => h.commute || "Unknown"],
  ["True cost per person", h => money(total(h))],
];

export function CompareBoard() {
  const { houses, setHouses, choice, setChoice, votes, counts, reset } = useFlatDemo();
  const add = useRef<HTMLDialogElement>(null);
  const vote = useRef<HTMLDialogElement>(null);
  const highest = Math.max(...counts);
  const winners = houses.filter((_, i) => counts[i] === highest);
  const favourite = winners.length === 1 ? winners[0] : null;
  const cheapest = houses.reduce((best, h) => total(h) < total(best) ? h : best);
  const extras = houses.length > examples.length;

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
    <HouseBreakdown houses={houses} favourite={favourite} />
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
      <p>This demo vote stays in this tab until you reload. Your group won’t receive it.</p>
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

const views = ["Bar chart", "Pie chart", "Table"] as const;

function CostCharts({ houses, pie }: { houses: House[]; pie: boolean }) {
  const maximum = Math.max(...houses.map(total));
  return <div className="cost-charts">
    <div className="cost-key"><span>Rent</span><span>Extra bills</span></div>
    <div className={pie ? "cost-pies" : "cost-bars"}>
      {houses.map((house, index) => {
        const amount = total(house);
        const rent = Math.round(house.rent * 100) * house.weeks / 100;
        const share = amount ? 100 * rent / amount : 0;
        const rentShare = Math.round(share * 10) / 10;
        return <figure key={index}>
          <figcaption><strong>{house.name}</strong> · {house.weeks} weeks</figcaption>
          {pie ? <div aria-hidden="true" className="cost-pie" style={{
            background: amount ? `conic-gradient(var(--rent) ${share}%, var(--bills) 0)` : "var(--rule)"
          }} /> : <div className="cost-track" aria-hidden="true">
            <div style={{ width: (maximum ? amount / maximum * 100 : 0) + "%" }}>
              <div style={{ width: share + "%" }} />
            </div>
          </div>}
          <b className="display">{money(amount)}</b>
          <div className="cost-parts">
            <span>Rent {money(rent)}{pie && amount > 0 && ` · ${rentShare}%`}</span>
            <span>{house.bills ? `Bills ${money(amount - rent)}` : "Bills included"}
              {pie && amount > 0 && ` · ${(100 - rentShare).toFixed(1).replace(/\.0$/, "")}%`}</span>
          </div>
        </figure>;
      })}
    </div>
  </div>;
}

export function HouseBreakdown({ houses, favourite }: { houses: House[]; favourite?: House | null }) {
  const [view, setView] = useState<typeof views[number]>("Bar chart");
  return (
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
        <div className="cost-switch" role="group" aria-label="Cost breakdown view">
          {views.map(label => <button key={label} aria-pressed={view === label}
            onClick={() => setView(label)}>{label}</button>)}
        </div>
        {view !== "Table" ? <CostCharts houses={houses} pie={view === "Pie chart"} /> :
        <div className="cost-scroll" role="region" aria-label="Compare costs across houses" tabIndex={0}>
          <table>
            <thead><tr><td />{houses.map((h,i) => <th key={i} scope="col">{h.name}</th>)}</tr></thead>
            <tbody>{rows.map(([label, value]) => <tr key={label}>
              <th scope="row">{label}</th>
              {houses.map((h,i) => <td key={i}>{value(h)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>}
        <p className="cost-note">Totals include rent and bills per person for the full contract. Deposits are separate.</p>
      </section>
    </div>
  );
}
