"use client";

import { ShareLink } from "./share-link";

import { VoteMeter } from "./vote-meter";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ContributionPlanner } from "../contribution-planner";

import Image from "next/image";
import { GroupHero } from "./group-hero";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { examples, money, people, total, useFlatDemo } from "../flat-demo";

const colours = ["blue", "pink", "dark", "green"];
const activity = [
  [0, "vote", "Maya voted for The Mill", "2h ago"],
  [2, "comment", "Priya commented on Oak House, “Walking distance to the library!”", "5h ago"],
  [1, "home", "Jonas added Victoria Court", "Yesterday"],
  [3, "invite", "Sam was invited to the group", "2 days ago"],
] as const;

const exampleChat = [
  { sender: 2, text: "Oak House has a garden" },
  { sender: 3, text: "But The Mill is £818 cheaper" },
  { sender: 2, text: "Fair. Let’s vote!" },
];

function Chat({ expanded, setExpanded }: {
  expanded: boolean;
  setExpanded: (open: boolean) => void;
}) {
  const { messages, setMessages } = useFlatDemo();
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, expanded]);

  return (
    <section id="chat" className="flat-chat" aria-label="Housemate chat" data-expanded={expanded}
      onKeyDown={event => {
        if (event.key === "Escape" && expanded && toggle.current?.offsetWidth) {
          setExpanded(false);
          toggle.current.focus();
        }
      }}>
      <button ref={toggle} className="chat-toggle" aria-expanded={expanded}
        aria-controls="chat-content" onClick={() => setExpanded(!expanded)}>
        <svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 1-2Z"/>
          <path d="M7 9h10M7 13h6"/>
        </svg>
        {expanded ? "Minimise chat" : "Housemate chat"}
        <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      <div id="chat-content">
        <header>
          <h2>Housemate chat</h2>
          <strong>Example</strong>
        </header>
        <p id="chat-hint">Only you see these messages. They clear on reload.</p>
        <div role="log" aria-label="Example conversation" tabIndex={0} ref={log}>
          {[...exampleChat, ...messages.map(text => ({ sender: 3, text }))].map(({ sender, text }, i) => (
            <div className="flat-message" key={i} data-mine={sender === 3}>
              {sender !== 3 && <span className={colours[sender]} aria-hidden="true">{people[sender][0]}</span>}
              <div>
                <small>{sender === 3 ? "You · Sam" : people[sender]}</small>
                <p>{text}</p>
              </div>
            </div>
          ))}
        </div>
        {!draft && (
          <div className="flat-suggestions" role="group" aria-label="Suggested replies">
            {["Compare bills?", "Book a viewing?"].map(text => (
              <button type="button" key={text} onClick={() => {
                setDraft(text);
                input.current?.focus();
              }}>{text}</button>
            ))}
          </div>
        )}
        <form onSubmit={event => {
          event.preventDefault();
          const text = draft.trim();
          if (!text) return;
          setMessages(current => [...current, text]);
          setDraft("");
          input.current?.focus();
        }}>
          <textarea
            ref={input}
            name="message"
            aria-label="Housemate message"
            aria-describedby="chat-hint"
            placeholder="Write a message…"
            maxLength={500}
            rows={1}
            required
            value={draft}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button aria-label="Send housemate message" disabled={!draft.trim()}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m3 4 18 8-18 8 3-8-3-8ZM6 12h14" />
            </svg>
          </button>
        </form>
        {draft.length >= 450 && <small role="status">{500 - draft.length} characters left</small>}
      </div>
    </section>
  );
}

export function GroupBoard() {
  const { hideBudget, budgets, houses, choice, setChoice, votes, counts } = useFlatDemo();
  const [votesOnly, setVotesOnly] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.("(min-width:961px)").matches && location.hash !== "#members") {
      setChatOpen(true);
    }
    function openLinkedChat() {
      if (location.hash === "#chat") setChatOpen(true);
      if (location.hash === "#members") setChatOpen(false);
    }
    openLinkedChat();
    window.addEventListener("hashchange", openLinkedChat);
    return () => window.removeEventListener("hashchange", openLinkedChat);
  }, []);
  const [exampleUrl, setExampleUrl] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const invite = useRef<HTMLDialogElement>(null);
  const voted = votes.filter(vote => vote !== null).length;
  const shortlist = [1, 0, ...houses.slice(2).map((_, i) => i + 2)];
  const topVotes = Math.max(...counts);
  const leaders = houses.filter((_, i) => counts[i] === topVotes);
  const cheapest = Math.min(...houses.map(total));

  async function copyDemo() {
    const url = new URL("/groups", window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Link copied. Votes and messages stay in this tab.");
    } catch {
      setCopyStatus(`Copy the link — ${url}`);
    }
  }

  return <>
    <GroupHero label="Housemate group" title="Flat 4B"
      description={`${people.length} housemates · ${houses.length} homes · Example votes and chat`}>
      <div className="flat-actions">
        <Link className="cw-pill blue" href="/groups?private=1">My private groups →</Link>
      </div>
    </GroupHero>
    <nav className="cw-wrap flat-jumps" aria-label="Group sections">
      <a href="#shortlist">Shortlist</a>
      <a href="#members">Members</a>
      <a href="#chat" onClick={() => setChatOpen(true)}>Chat</a>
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
            <div className="flat-tally">
              <div role="status">
                <strong>{leaders.length === 1 ? leaders[0].name + " leads" : "Tied for first"}</strong>
                <span>{leaders.length === 1
                  ? topVotes + " of " + voted + " votes"
                  : leaders.map(h => h.name).join(" and ") + " · " + topVotes + " votes each"}</span>
              </div>
              <a href="#members" aria-label="See housemate votes">
                {people.map((person, i) => (
                  <span key={person} className={colours[i]} aria-hidden="true" data-initial={person[0]} />
                ))}
              </a>
            </div>
            <ul>{shortlist.map(i => {
              const house = houses[i];
              const photo = examples.indexOf(house);
              return <li key={i} data-selected={choice === i}>
                <Link href="/compare" aria-label={`Compare ${house.name}${photo < 0 ? " · Added to this session" : ""}${total(house) === cheapest ? " · Lowest total" : ""}`}>
                  <div className="flat-picture">
                    {photo >= 0 ? <Image src={`/houses/${photo}.png`} alt="" width={720} height={420}
                      sizes="(max-width: 600px) 32vw, 200px" /> : <span>Added this session</span>}
                    {total(house) === cheapest && <b>Lowest total</b>}
                  </div>
                </Link>
                <div className="flat-details">
                  <h3><Link href="/compare">{house.name}</Link></h3>
                  <p>{house.area}{house.commute && ` · ${house.commute}`}</p>
                  {counts[i] === topVotes && topVotes > 0 && (
                    <span className="vote-lead">{leaders.length > 1 ? "Joint lead" : "Leading"}</span>
                  )}
                  <div className="flat-price"><strong className="display">{money(total(house))}</strong> per person · {house.weeks} weeks</div>
                </div>
                <div className="flat-vote">
                  <div className="flat-support">
                    <VoteMeter count={counts[i]} members={people.length}
                      label={counts[i] + (counts[i] === 1 ? " vote" : " votes")} />
                    {counts[i] > 0 && <small>{people.filter((_, member) => votes[member] === i).join(", ")}</small>}
                  </div>
                  <button className="cw-pill" aria-label={choice === i ? `Remove Sam’s vote for ${house.name}` : `Vote for ${house.name} as Sam`} aria-pressed={choice === i}
                    onClick={() => setChoice(choice === i ? null : i)}>{choice === i ? "Voted ✓" : "Vote"}</button>
                </div>
              </li>;
            })}</ul>
            <Link className="flat-compare" href="/compare">Compare rent and bills →</Link>
          </div>
        </section>
        <ExplanationPanel area="groups" basis="Flat 4B uses example votes and homes." />
        <ContributionPlanner size={people.length} homes={houses.map(h => ({ name: h.name, rent: h.rent, bills: h.bills, perPerson: true }))} />
        <section id="activity" className="flat-latest">
          <div className="flat-heading">
            <div>
              <p className="cw-kicker">Example timeline</p>
              <h2>Group activity</h2>
            </div>
            <button type="button" aria-pressed={votesOnly} onClick={() => setVotesOnly(!votesOnly)}>
              Votes only
            </button>
          </div>
          <ul aria-live="polite">
            {choice !== null && (
              <li className="session-vote">
                <span className="green" aria-hidden="true">S</span>
                <div>Sam voted for <strong>{houses[choice].name}</strong><small>This session</small></div>
              </li>
            )}
            {activity.map(([id, kind, text, time]) => votesOnly && kind !== "vote" ? null : (
              <li key={id}>
                <span className={colours[id]} aria-hidden="true">{people[id][0]}</span>
                <div>{text}<small>{time}</small></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="flat-sidebar">
        <section className="flat-members" id="members" aria-labelledby="member-heading">
          <div className="flat-heading">
            <h2 id="member-heading">Housemates</h2>
            <a href="#shortlist">View votes ↑</a>
          </div>
          <div role="status">{copyStatus}</div>
          <ul>{people.map((person, i) => {
            const vote = votes[i];
            return <li key={person} data-pending={vote === null}>
              <span aria-hidden="true" className={colours[i]}>{person[0]}</span>
              <h3>{person}</h3>
              <p>{i === 0 && hideBudget ? "Budget private" : `Budget £${budgets[i]}/wk`}</p>
              <div>
                {vote !== null && <small>Voting for</small>}
                <strong className={vote === null ? "pending" : ""}>{vote === null ? "Not voted yet" : houses[vote].name}</strong>
              </div>
            </li>;
          })}</ul>
          <div className="flat-actions">
            <button className="cw-pill white" onClick={() => {
              setExampleUrl(new URL("/groups", window.location.origin).href);
              invite.current?.showModal();
            }}>Invite a friend</button>
            <button onClick={copyDemo}>Copy link</button>
          </div>
          <p>Sample budgets. Your votes and chat stay in this tab until you reload.</p>
        </section>
        <Chat expanded={chatOpen} setExpanded={setChatOpen} />
      </div>
    </div>
    <dialog ref={invite} className="flat-invite" aria-labelledby="invite-heading"
      onClose={() => setExampleUrl("")}>
      <div className="flat-heading">
        <h2 id="invite-heading">Invite a friend</h2>
        <button type="button" aria-label="Close" onClick={() => invite.current?.close()}>×</button>
      </div>
      <h3>Share the example</h3>
      <p>Friends can explore Flat 4B. Your votes and messages stay in this tab.</p>
      {exampleUrl && <ShareLink url={exampleUrl} example />}
      <h3>Invite a housemate</h3>
      <p>Open a group you own to create a private, single-use link.</p>
      <Link className="cw-pill" href="/groups?private=1">Private groups →</Link>
    </dialog>
  </>;
}
