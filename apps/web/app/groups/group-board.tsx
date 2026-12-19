"use client";

import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ContributionPlanner } from "../contribution-planner";

import Image from "next/image";
import { GroupHero } from "./group-hero";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { examples, money, people, total, useFlatDemo } from "../flat-demo";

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
  return <section id="chat" className="flat-chat cream" aria-label="Housemate chat">
    <h2>Housemate chat · Demo</h2>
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
      <input name="message" aria-label="Demo message" placeholder="Write a demo message…" maxLength={500} required />
      <button aria-label="Send demo message">↑</button>
    </form>
  </section>;
}

export function GroupBoard() {
  const { hideBudget, budgets, houses, choice, setChoice, votes, counts } = useFlatDemo();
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
    <GroupHero label="Groups · Demo" title="Flat 4B"
      description={`${people.length} housemates · ${houses.length} homes · Simulated votes and chat`}>
      <div className="flat-actions">
        <Link className="cw-pill blue" href="/groups?private=1">My private groups →</Link>
      </div>
    </GroupHero>
    <div className="cw-wrap"><ExplanationPanel area="groups" basis="Flat 4B uses simulated votes and example homes." /></div>
    <nav className="cw-wrap flat-jumps" aria-label="Group sections">
      <a href="#shortlist">Shortlist</a>
      <a href="#chat">Chat</a>
      <a href="#members">Members</a>
      <a href="#activity">Activity</a>
    </nav>
    <div className="cw-wrap flat-board">
      <div>
        <section id="shortlist" aria-labelledby="shortlist-title">
          <div className="flat-shortlist">
            <div className="flat-heading">
              <div>
                <p className="cw-kicker">Voting as Sam</p>
                <h2 id="shortlist-title">Your shortlist</h2>
              </div>
              <div className="flat-progress">
                <strong aria-live="polite">{voted} of {people.length} voted</strong>
                <progress aria-label="Housemates who voted" max={people.length} value={voted} />
              </div>
            </div>
            <ul>{shortlist.map(i => {
              const house = houses[i];
              const photo = examples.indexOf(house);
              return <li key={i} data-selected={choice === i}>
                <Link href="/compare" aria-label={`Compare ${house.name}${photo < 0 ? " · Added to demo" : ""}${total(house) === cheapest ? " · Lowest total" : ""}`}>
                  <div className="flat-picture">
                    {photo >= 0 ? <Image src={`/houses/${photo}.png`} alt="" width={720} height={420}
                      sizes="(max-width: 600px) 32vw, 200px" /> : <span>Added to demo</span>}
                    {total(house) === cheapest && <b>Lowest total</b>}
                  </div>
                </Link>
                <div className="flat-details">
                  <h3><Link href="/compare">{house.name}</Link></h3>
                  <p>{house.area}{house.commute && ` · ${house.commute}`}</p>
                  <div className="flat-price"><strong className="display">{money(total(house))}</strong> per person · {house.weeks} weeks</div>
                </div>
                <div className="flat-vote">
                  <b>{counts[i]} {counts[i] === 1 ? "vote" : "votes"}</b>
                  <button className="cw-pill" aria-label={choice === i ? `Remove Sam’s vote for ${house.name}` : `Vote for ${house.name} as Sam`} aria-pressed={choice === i}
                    onClick={() => setChoice(choice === i ? null : i)}>{choice === i ? "Voted ✓" : "Vote"}</button>
                </div>
              </li>;
            })}</ul>
            <Link className="flat-compare" href="/compare">Compare rent and bills →</Link>
          </div>
        </section>
        <ContributionPlanner size={people.length} homes={houses.map(h => ({ name: h.name, rent: h.rent, bills: h.bills, perPerson: true }))} />
        <section id="activity" className="flat-latest">
          <h2>Group activity</h2>
          <div>
            <ul aria-live="polite">
              {choice !== null && <li><span className="green" aria-hidden="true">S</span><div>Sam voted for {houses[choice].name}<small>This session</small></div></li>}
              {activity.map(([id, text, time]) => <li key={id}><span className={colours[id]} aria-hidden="true">{people[id][0]}</span><div>{text}<small>{time}</small></div></li>)}
            </ul>
          </div>
        </section>
      </div>
      <div>
        <Chat />
        <section className="flat-members" id="members" aria-labelledby="member-heading">
          <div className="flat-heading">
            <h2 id="member-heading">Housemates</h2>
          </div>
          <div role="status">{copyStatus}</div>
          <ul>{people.map((person, i) => {
            const vote = votes[i];
            return <li key={person}>
              <span aria-hidden="true" className={colours[i]}>{person[0]}</span>
              <h3>{person}</h3>
              <p>{i === 0 && hideBudget ? "Budget private" : `Budget £${budgets[i]}/wk`}</p>
              <div>
                <small>{vote === null ? "Status" : "Voting for"}</small>
                <strong className={vote === null ? "pending" : ""}>{vote === null ? "Not voted yet" : houses[vote].name}</strong>
              </div>
            </li>;
          })}</ul>
          <div className="flat-actions">
            <button className="cw-pill white" onClick={() => invite.current?.showModal()}>Invite a friend</button>
            <button onClick={copyDemo}>Copy demo link</button>
          </div>
          <p>Sample budgets. Your votes and chat stay in this tab until you reload.</p>
        </section>
      </div>
    </div>
    <dialog ref={invite} className="white" aria-labelledby="invite-heading">
      <h2 id="invite-heading">Invite a friend</h2>
      <p>Flat 4B is a demo. Use Copy demo link to show a friend the example. For a private invitation, open a group you own and create a single-use link.</p>
      <div className="flat-actions">
        <Link className="cw-pill blue" href="/groups?private=1">Private groups</Link>
        <button onClick={() => invite.current?.close()}>Close</button>
      </div>
    </dialog>
  </>;
}
