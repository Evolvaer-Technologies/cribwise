"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { money, people, total, useFlatDemo } from "../flat-demo";

const colours = ["blue", "pink", "dark", "green"];
const activity = [
  [0, "Maya voted for The Mill", "2h ago"],
  [2, "Priya commented on Oak House, “Walking distance to the library!”", "5h ago"],
  [1, "Jonas added Victoria Court", "Yesterday"],
  [3, "Sam was invited to the group", "2 days ago"],
] as const;

function Chat() {
  const { messages, setMessages } = useFlatDemo();
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);
  return <section className="flat-chat yellow" aria-label="Housemate chat">
    <h3>Housemate chat · Demo</h3>
    <div role="log" ref={log}>
      <p>Oak House has a garden</p>
      <p className="blue">But The Mill is £818 cheaper</p>
      <p>Fair. Let’s vote!</p>
      {messages.map((message, i) => <p className="blue" key={i}>{message}</p>)}
    </div>
    <form onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const text = String(new FormData(form).get("message") ?? "").trim();
      if (!text) return;
      setMessages(current => [...current, text]);
      form.reset();
    }}>
      <input name="message" aria-label="Demo message" placeholder="Message your group…" maxLength={500} required />
      <button aria-label="Send demo message">↑</button>
    </form>
  </section>;
}

export function GroupBoard() {
  const { preferences, budgets, houses, choice, setChoice, votes, counts } = useFlatDemo();
  const [copyStatus, setCopyStatus] = useState("");
  const invite = useRef<HTMLDialogElement>(null);
  const voted = votes.filter(vote => vote !== null).length;
  const shortlist = [1, 0, ...houses.slice(2).map((_, i) => i + 2)];
  const cheapest = Math.min(...houses.map(total));

  async function copyDemo() {
    const url = new URL("/groups", window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Demo link copied. Votes and messages stay in this tab.");
    } catch {
      setCopyStatus(`Copy the demo link — ${url}`);
    }
  }

  return <>
    <section className="cream">
      <div className="cw-wrap flat-hero">
        <div>
          <p className="cw-kicker">My group · Demo</p>
          <h1>Flat 4B</h1>
          <p>Four housemates, {houses.length === 3 ? "three" : houses.length} shortlisted houses, one decision by Friday.</p>
          <div className="flat-actions">
            <button className="cw-pill blue" onClick={() => invite.current?.showModal()}>Invite a friend</button>
            <button className="cw-pill white" onClick={copyDemo}>Copy link</button>
          </div>
          <div role="status">{copyStatus}</div>
        </div>
        <a href="#shortlist" className="flat-progress white">
          <p className="cw-kicker">Decision progress</p>
          <strong className="display">{voted} of 4</strong>
          housemates have voted
          <progress aria-label="Housemates who voted" max={4} value={voted} />
        </a>
      </div>
    </section>
    <section className="cw-wrap flat-members">
      <p className="cw-kicker">Housemates</p>
      <h2>Who’s in.</h2>
      <ul>{people.map((person, i) => {
        const vote = votes[i];
        return <li key={person} className={colours[i]}>
          <span className="display">{person[0]}</span>
          <h3>{person}</h3>
          {i === 0 && preferences && !preferences.shareBudget ? "Budget private" : `Budget £${budgets[i]}/wk`}
          <div className="white">
            <small>{vote === null ? "Status" : "Voting for"}</small>
            <strong className={vote === null ? "pending" : ""}>{vote === null ? "Not voted yet" : houses[vote].name}</strong>
          </div>
        </li>;
      })}</ul>
      <p>Sample budgets. Your votes and chat stay in this tab until you reload.</p>
    </section>
    <section className="dark" id="shortlist">
      <div className="cw-wrap flat-shortlist">
        <p className="cw-kicker">Shortlist</p>
        <h2>{houses.length === 3 ? "The three contenders." : "The contenders."}</h2>
        <ul>{shortlist.map(i => {
          const house = houses[i];
          const colour = ["blue", "yellow", "pink"][i % 3];
          return <li key={i}>
            <span className={colour} />
            <Link href="/compare"><h3>{house.name}</h3>
              {total(house) === cheapest ? "Cheapest overall" : house.commute || house.area}
            </Link>
            <div><strong className="display">{money(total(house))}</strong>per person</div>
            <b className={colour}>{counts[i]} {counts[i] === 1 ? "vote" : "votes"}</b>
            <button className="cw-pill white" aria-label={`Vote for ${house.name} as Sam`} aria-pressed={choice === i}
              onClick={() => setChoice(choice === i ? null : i)}>{choice === i ? "Voted ✓" : "Vote"}</button>
          </li>;
        })}</ul>
      </div>
    </section>
    <section className="cw-wrap flat-latest">
      <p className="cw-kicker">Latest</p>
      <h2>What’s happening.</h2>
      <div>
        <ul aria-live="polite">
          {choice !== null && <li><span className="green" /><div>Sam voted for {houses[choice].name}<small>This session</small></div></li>}
          {activity.map(([id, text, time]) => <li key={id}><span className={colours[id]} /><div>{text}<small>{time}</small></div></li>)}
        </ul>
        <Chat />
      </div>
    </section>
    <dialog ref={invite} className="white" aria-labelledby="invite-heading">
      <h2 id="invite-heading">Invite a friend</h2>
      <p>Flat 4B is a demo. Use Copy link to show a friend the example. For a private invitation, open a group you own and create a single-use link.</p>
      <div className="flat-actions">
        <Link className="cw-pill blue" href="/groups?private=1">Private groups</Link>
        <button onClick={() => invite.current?.close()}>Close</button>
      </div>
    </dialog>
  </>;
}
