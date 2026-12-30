"use client";

import { ShareLink } from "./share-link";

import { rankCosts, weeklyTotal } from "@evolvaer/client/pricing";
import { VoteMeter } from "./vote-meter";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { ContributionPlanner } from "../contribution-planner";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { examples, money, people, total, useFlatDemo } from "../flat-demo";

const colours = ["blue", "pink", "dark", "green"];
const sections = [
  ["shortlist", "Shortlist", "M4 10 12 3l8 7v11h-6v-7h-4v7H4Z"],
  ["members", "Members", "M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 21a7 7 0 0 1 14 0M17 5a4 4 0 0 1 0 7m1 3q4 1 4 6"],
  ["chat", "Chat", "M3 4h18v13H9l-6 4ZM8 9h8m-8 4h5"],
  ["activity", "Activity", "M2 12h5l3-8 4 16 3-8h5"],
] as const;
const activityFilters = [
  ["all", "All"], ["vote", "Votes"], ["home", "Homes"], ["comment", "Comments"], ["invite", "Invites"],
] as const;
type ActivityFilter = typeof activityFilters[number][0];
const activityIcons = {
  vote: "M5 12l4 4L19 6",
  home: sections[0][2],
  comment: sections[2][2],
  invite: "M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 21a7 7 0 0 1 14 0M19 7v6m-3-3h6",
};
const activity = [
  { member: 0, kind: "vote", action: "voted for", home: examples[1], time: "2h ago" },
  { member: 2, kind: "comment", action: "commented on", home: examples[0], time: "5h ago" },
  { member: 1, kind: "home", action: "added", home: examples[2], time: "Yesterday" },
  { member: 3, kind: "invite", action: "was invited to the group", home: null, time: "2 days ago" },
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
  const [showLatest, setShowLatest] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  function jumpToLatest() {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    setShowLatest(false);
  }
  useEffect(jumpToLatest, [messages, expanded]);
  useEffect(() => {
    const panel = log.current;
    if (!expanded || !panel || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!showLatest) panel.scrollTop = panel.scrollHeight;
      else if (panel.scrollHeight <= panel.clientHeight) setShowLatest(false);
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [expanded, showLatest]);

  return (
    <section id="chat" className="flat-chat" aria-label="Housemate chat" data-expanded={expanded}
      onKeyDown={event => {
        if (event.key === "Escape" && expanded && toggle.current?.offsetWidth) {
          setExpanded(false);
          toggle.current.focus();
        }
      }}>
      <button ref={toggle} className="chat-toggle" aria-expanded={expanded}
        aria-label={expanded ? "Minimise chat" : "Housemate chat"}
        aria-describedby={!expanded && draft ? "chat-draft" : undefined}
        aria-controls="chat-content" onClick={() => setExpanded(!expanded)}>
        <svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 1-2Z"/>
          <path d="M7 9h10M7 13h6"/>
        </svg>
        Housemate chat
        {expanded ? <strong>Example</strong> : draft && <strong id="chat-draft">Draft</strong>}
        <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      <div id="chat-content">
        <p id="chat-hint">Only you can see this. Clears on reload.</p>
        <div className="conversation-window">
        <div role="log" aria-label="Example conversation" tabIndex={0} ref={log}
          onScroll={event => {
            const panel = event.currentTarget;
            setShowLatest(panel.scrollHeight - panel.clientHeight - panel.scrollTop > 48);
          }}>
          {[...exampleChat, ...messages.map(text => ({ sender: 3, text }))].map(({ sender, text }, i) => (
            <div className="flat-message" key={i} data-mine={sender === 3}>
              {sender !== 3 && <span className={colours[sender]} aria-hidden="true">{people[sender][0]}</span>}
              <div>
                <small>{i >= exampleChat.length ? "You · Sam" : people[sender] + " · Example"}</small>
                <p>{text}</p>
              </div>
            </div>
          ))}
        </div>
        {showLatest && <button className="chat-latest" type="button" onClick={() => {
          jumpToLatest();
          log.current?.focus({ preventScroll: true });
        }}>Latest ↓</button>}
        </div>
        {!draft && (
          <div className="flat-suggestions" role="group" aria-label="Suggested replies">
            {[
              ["Compare bills?", "M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6M9 12h4"],
              ["Book a viewing?", "M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16m-12 5 3 3 5-5"],
            ].map(([text, path]) => (
              <button type="button" key={text} onClick={() => {
                setDraft(text);
                input.current?.focus();
              }}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d={path} />
                </svg>
                {text}
              </button>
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
            placeholder="Message as Sam…"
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
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const timeline = choice === null ? activity : [
    { member: 3, kind: "vote" as const, action: "voted for", home: houses[choice], time: "This session" },
    ...activity,
  ];
  const visibleActivity = timeline.filter(event => filter === "all" || event.kind === filter);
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
  const [period, setPeriod] = useState<"weekly" | "contract">("contract");
  const cost = period === "weekly" ? weeklyTotal : total;
  const cheapest = rankCosts(houses, period)?.lowest;
  const highest = Math.max(...houses.map(cost));
  const highlight = choice ?? houses.indexOf(leaders[0]);

  async function copyDemo() {
    const url = new URL("/groups", window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Link copied. Votes and messages stay in this tab.");
    } catch {
      setCopyStatus(`Copy the link — ${url}`);
    }
  }

  const [slide, setSlide] = useState(0);
  const index = shortlist[slide % shortlist.length];
  const home = houses[index];
  const photo = examples.indexOf(home);

  return <>
    <section className="cw-wrap flat-cover" aria-label="Housemate group example">
      <div className="household-demo">
        <Image src="/landing/moving-day.webp" width={960} height={540} alt=""
          sizes="(max-width: 1400px) 92vw, 1248px" preload />
        <div className="demo-intro">
          <p className="cw-kicker">Housemate group</p>
          <h1>Find a home <em>together.</em></h1>
          <p>Shortlist homes, chat and vote with your housemates.</p>
          <div className="flat-actions">
            <Link className="cw-pill blue" href="/groups?private=1">My private groups →</Link>
            <a href="#shortlist">See shortlist ↓</a>
          </div>
        </div>
        <section className="demo-ballot" aria-label="Example vote as Sam">
          <strong>Flat 4B · Example</strong>
          <div className="demo-photo">
            {photo >= 0 ? <Image src={`/houses/${photo}.png`} width={560} height={300} sizes="320px" alt="" />
              : <span>Added this session</span>}
            <button type="button" aria-label="Previous example home"
              onClick={() => setSlide((indexInList) => (indexInList + shortlist.length - 1) % shortlist.length)}>←</button>
            <button type="button" aria-label="Next example home"
              onClick={() => setSlide((indexInList) => (indexInList + 1) % shortlist.length)}>→</button>
          </div>
          <div className="demo-caption" aria-live="polite">
            <strong>{home.name}</strong>
            <small>{money(weeklyTotal(home))}/wk per person with bills</small>
            <VoteMeter count={counts[index]} members={people.length}
              label={`${counts[index]} of ${people.length} votes`} />
          </div>
          <button type="button" className="cw-pill blue" aria-pressed={choice === index}
            onClick={() => setChoice(choice === index ? null : index)}>
            {choice === index ? "Undo Sam’s vote" : "Try voting as Sam"}
          </button>
        </section>
      </div>
    </section>
    <nav className="cw-wrap flat-jumps" aria-label="Group sections">
      {sections.map(([id, label, path]) => (
        <a key={id} href={"#" + id} onClick={() => setChatOpen(id === "chat")}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d={path} />
          </svg>
          {label}
        </a>
      ))}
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
                  <span key={person} className={colours[i]} aria-hidden="true" data-voted={votes[i] !== null} data-initial={person[0]} />
                ))}
              </a>
            </div>
            <a className="group-pick" href={"#group-home-" + highlight}>
              <span>{choice === null ? "See leading home" : "Sam’s pick"}</span>
              <strong>{houses[highlight].name} ↓</strong>
            </a>
            <div className="shortlist-period" role="group" aria-label="Compare costs per person">
              <strong>Cost per person</strong>
              <div>
                {(["weekly", "contract"] as const).map(value =>
                  <button key={value} type="button" aria-pressed={period === value}
                    onClick={() => setPeriod(value)}>{value === "weekly" ? "Weekly" : "Contract"}</button>)}
              </div>
            </div>
            <ul data-period={period}>{shortlist.map(i => {
              const house = houses[i];
              const photo = examples.indexOf(house);
              const amount = cost(house);
              const gap = cheapest === undefined ? null : Math.round(amount * 100) - Math.round(cheapest * 100);
              const bestLabel = period === "weekly" ? "Lowest weekly cost" : "Lowest contract total";
              const supporters = people.flatMap((name, member) =>
                votes[member] === i ? [{ name, member }] : [],
              );
              return <li id={"group-home-" + i} tabIndex={-1} key={i} data-selected={choice === i}>
                <Link href="/compare" aria-label={`Compare ${house.name}${photo < 0 ? " · Added to this session" : ""}${gap === 0 ? " · " + bestLabel : ""}`}>
                  <div className="flat-picture">
                    {photo >= 0 ? <Image src={`/houses/${photo}.png`} alt="" width={720} height={420}
                      sizes="(max-width: 650px) 88vw, 320px" /> : <span>Added this session</span>}
                    {gap === 0 && <b>{bestLabel}</b>}
                  </div>
                </Link>
                <div className="flat-details">
                  <div className="shortlist-name">
                    <h3><Link href="/compare">{house.name}</Link></h3>
                    {counts[i] === topVotes && topVotes > 0 && (
                      <span className="vote-lead">{leaders.length > 1 ? "Joint lead" : "Leading"}</span>
                    )}
                  </div>
                  <p>{house.area}{house.commute && ` · ${house.commute}`}</p>
                  <div className="flat-price">
                    <div><strong className="display">{money(weeklyTotal(house))}/wk</strong>Rent + bills</div>
                    <div><strong className="display">{money(total(house))}</strong>{house.weeks} weeks</div>
                  </div>
                  {gap !== null && <div className="shortlist-gap" data-best={gap === 0}>
                    <span aria-hidden="true"><i style={{ width: highest > 0 ? amount / highest * 100 + "%" : "0%" }} /></span>
                    {gap === 0 ? "Lowest price" : `+${money(gap / 100)}`} · {period === "weekly" ? "per week" : "full contract"}
                  </div>}
                </div>
                <div className="flat-vote">
                  <div className="flat-support">
                    <VoteMeter count={counts[i]} members={people.length}
                      label={`${counts[i]} of ${people.length} votes`} />
                    {supporters.length > 0 && <div className="shortlist-voters">
                      <span aria-hidden="true">{supporters.map(({ name, member }) =>
                        <b key={member} className={colours[member]}>{name[0]}</b>
                      )}</span>
                      <small>{supporters.map(({ name }) => name).join(", ")}</small>
                    </div>}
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
            <span className="activity-count" role="status">
              {visibleActivity.length} of {timeline.length} updates
            </span>
          </div>
          <div className="activity-filters" role="group" aria-label="Filter group activity">
            {activityFilters.map(([kind, label]) => {
              const count = kind === "all" ? timeline.length : timeline.filter(event => event.kind === kind).length;
              return <button type="button" key={kind} aria-pressed={filter === kind}
                aria-label={kind === "all" ? "All activity" : label + " only"}
                aria-describedby={`activity-count-${kind}`}
                onClick={() => setFilter(filter === kind ? "all" : kind)}>
                {label} <span id={`activity-count-${kind}`}>{count}</span>
              </button>;
            })}
          </div>
          <ul aria-live="polite" aria-label="Example updates">
            {visibleActivity.map(({ member, kind, home, action, time }) => {
              const photo = home ? examples.indexOf(home) : -1;
              const index = home ? houses.indexOf(home) : -1;
              const sessionVote = kind === "vote" && member === 3;
              return <li key={kind + member} className={sessionVote ? "session-vote" : undefined}>
                <span data-event={kind} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor"
                    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
                    <path d={activityIcons[kind]} />
                  </svg>
                </span>
                <a href={home ? (index < 0 ? "#shortlist" : "#group-home-" + index) : "#members"}>
                  <span>
                    <strong>{people[member]}</strong> {action}{home && <> <strong>{home.name}</strong></>}
                    {kind === "comment" && <q>Walking distance to the library!</q>}
                    <small>{sessionVote ? "Your demo vote" : "Example"} · {time} <span aria-hidden="true">↗</span></small>
                  </span>
                  {photo >= 0 && <Image src={`/houses/${photo}.png`} alt="" width={64} height={56} />}
                </a>
              </li>;
            })}
          </ul>
        </section>
      </div>
      <div className="flat-sidebar">
        <section className="flat-members" id="members" aria-labelledby="member-heading">
          <div className="flat-heading">
            <h2 id="member-heading">Housemates</h2>
            <a href="#shortlist">View votes ↑</a>
          </div>
          <div className="member-overview">
            <span>Example · Weekly rent and bills</span>
            <strong>{people.length === voted ? "Everyone voted" : `${people.length - voted} pending`}</strong>
          </div>
          <div role="status">{copyStatus}</div>
          <ul>{people.map((person, i) => {
            const vote = votes[i];
            const home = vote === null ? null : houses[vote];
            const photo = home ? examples.indexOf(home) : -1;
            const limit = i === 0 && hideBudget ? null : budgets[i];
            const weekly = home ? weeklyTotal(home) : null;
            const gap = limit === null || weekly === null ? null
              : Math.round(limit * 100) - Math.round(weekly * 100);
            const scale = limit === null || weekly === null ? 0 : Math.max(limit, weekly);
            return <li key={person} data-pending={vote === null}>
              <span aria-hidden="true" className={colours[i]}>{person[0]}</span>
              <h3>{person}{i === 3 && <small> Your role</small>}</h3>
              <p>{limit === null ? "Budget private" : `Budget ${money(limit)}/wk`}</p>
              {gap !== null && <small className="member-gap" data-over={gap < 0}>
                {gap === 0 ? "On budget" : money(Math.abs(gap) / 100) + (gap < 0 ? " over" : " left")}
              </small>}
              {gap !== null && weekly !== null && limit !== null && scale > 0 &&
                <div className="member-spend" aria-hidden="true" data-over={gap < 0}>
                  <div style={{ width: Math.min(limit, weekly) / scale * 100 + "%" }} />
                </div>}
              {home && weekly !== null ? (
                <a className="member-choice" href={"#group-home-" + vote}>
                  {photo >= 0 && <Image src={`/houses/${photo}.png`} alt="" width={80} height={64} />}
                  <span><small>Voted for</small><strong>{home.name}</strong></span>
                  <b>{money(weekly)}/wk</b>
                </a>
              ) : (
                <a className="member-choice" href="#shortlist">
                  <strong>Not voted yet</strong>
                  <b>See homes ↑</b>
                </a>
              )}
            </li>;
          })}</ul>
          <div className="flat-actions">
            <button className="cw-pill white" onClick={() => {
              setExampleUrl(new URL("/groups", window.location.origin).href);
              invite.current?.showModal();
            }}>Invite a friend</button>
            <button onClick={copyDemo}>Copy link</button>
          </div>
          <p>Sample budgets. Votes and chat reset on reload.</p>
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
      <div className="invite-preview">
        <Image src="/landing/moving-day.webp" alt="" width={480} height={240} sizes="380px" />
        <span>Example group</span>
        <h3>Flat 4B</h3>
      </div>
      <p>Share the example. Your votes and messages stay in this tab.</p>
      {exampleUrl && <ShareLink url={exampleUrl} example />}
      <Link className="invite-private" href="/groups?private=1">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v4"/>
        </svg>
        <span><strong>Private groups</strong>Create a single-use invite in a group you own.</span>
        <span aria-hidden="true">→</span>
      </Link>
    </dialog>
  </>;
}
