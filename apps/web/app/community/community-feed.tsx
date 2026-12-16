"use client";

import { useFlatDemo } from "../flat-demo";
import { useEffect, useRef, useState } from "react";
import { examples, rooms, topics, type Question } from "./questions";

const filters = ["Latest", "Popular", "Unanswered", "My questions"];
const audiences = ["Everyone", "My group", "Other groups", "Rooms"];
const online = [128, 64, 41, 96];

function QuestionCard({ question: q, update }: { question: Question; update: (changes: Partial<Question>) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function reveal() {
      if (location.hash === `#question-${q.id}`) setOpen(true);
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [q.id]);
  const answers = q.answers + (q.replies?.length ?? 0);
  const scope = q.rooms.length ? `${q.rooms.length} room${q.rooms.length === 1 ? "" : "s"}` : q.audience;
  return <article id={`question-${q.id}`} tabIndex={-1} className="question">
    <header>
      <span className="initial" data-anonymous={q.author === "Anonymous" ? "" : undefined}>{q.author === "Anonymous" ? "?" : q.author[0]}</span>
      <div><strong>{q.author}</strong><small>{q.context}</small></div>
      <b className={q.rooms.length ? "pink" : q.audience === "Everyone" ? "yellow" : "blue"}>{scope}</b>
    </header>
    <h2>{q.title}</h2>
    {q.description && <p>{q.description}</p>}
    <div className="question-actions">
      <button aria-pressed={!!q.liked} aria-label={`Upvote, ${q.votes} votes`}
        onClick={() => update({ liked: !q.liked, votes: q.votes + (q.liked ? -1 : 1) })}>▲ {q.votes}</button>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>{answers} {answers === 1 ? "answer" : "answers"}</button>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Answer"}</button>
    </div>
    {open && <div className="responses">
      {q.rooms.length > 0 && <small>{q.rooms.join(" · ")}</small>}
      {q.sample && <p><b>Sample answer</b> {q.sample}</p>}
      {q.replies?.map((reply, i) => <p key={i}><b>You</b> {reply}</p>)}
      <form onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const reply = String(new FormData(form).get("reply")).trim();
        if (!reply) return;
        update({ replies: [...(q.replies ?? []), reply] });
        form.reset();
      }}>
        <textarea aria-label="Your answer" name="reply" placeholder="Write an answer…" maxLength={1200} required />
        <button className="cw-pill blue">Add answer</button>
      </form>
    </div>}
  </article>;
}

export function CommunityFeed() {
  const [questions, setQuestions] = useState(examples);
  const [filter, setFilter] = useState("Latest");
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("Everyone");
  const [selected, setSelected] = useState<string[]>([]);
  const { preferences } = useFlatDemo();
  const [override, setAnonymous] = useState<boolean | null>(null);
  const anonymous = override ?? preferences?.anonymous ?? true;
  const name = preferences?.name || (preferences ? "Renter" : "Maya Patel");
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const visible = questions.filter(q => {
    if (topic && !q.topics.includes(topic)) return false;
    if (filter === "My questions") return q.mine;
    if (filter === "Unanswered") return !q.answers && !q.replies?.length;
    return true;
  });
  if (filter === "Popular") visible.sort((a,b) => b.votes - a.votes);

  function chooseRooms(names: string[]) {
    setSelected(names);
    setAudience("Rooms");
    picker.current?.close();
    input.current?.focus();
  }

  function post() {
    const title = text.trim();
    if (!title) return input.current?.focus();
    const targets = audience === "Rooms" ? selected : [];
    const keywords = [/deposit/i, /guarantor/i, /44|51|contract/i, /bill|broadband/i, /commute|bus|travel/i];
    const question: Question = {
      id: questions.length + 1, title, description: "", mine: true, audience, rooms: targets,
      author: anonymous ? "Anonymous" : name, context: [preferences?.year, "Just now"].filter(Boolean).join(" · "),
      votes: 0, answers: 0, topics: topics.filter((_, i) => keywords[i].test(title)),
    };
    setQuestions([question, ...questions]);
    setText("");
    setFilter("Latest");
    setTopic("");
    setNotice("Question added to the demo feed. Only you can see it.");
  }

  return <>
    <section className="community-intro">
      <div className="cw-wrap">
        <p className="cw-kicker">Community</p>
        <h1>Ask the house-hunting crowd.</h1>
        <p>Explore sample conversations about homes, neighbourhoods and moving costs. Posts in this demo stay private.</p>
      </div>
    </section>
    <div className="cw-wrap">
      <form id="ask" className="composer" onSubmit={event => { event.preventDefault(); post(); }}>
        <header><span className="initial">{anonymous ? "?" : name[0]}</span><div><small>Posting as</small><strong>{anonymous ? "Anonymous" : name}</strong></div>
          <small>Demo · Nothing is shared or saved</small>
        </header>
        <textarea ref={input} aria-label="Your question" required maxLength={600} value={text}
          onChange={event => { setText(event.target.value); setNotice(""); }}
          placeholder="Is it worth paying £600 deposit for a house with a 44-week contract?" />
        <div className="post-options">
          <fieldset>
            <legend>Who can see this</legend>
            {audiences.map(name => <button type="button" key={name} aria-pressed={audience === name}
              onClick={() => name === "Rooms" ? picker.current?.showModal() : setAudience(name)}>
              {name === "Rooms" ? selected.length ? `Rooms (${selected.length})…` : "Pick rooms…" : name === "My group" ? "My group · Flat 4B" : name}
            </button>)}
          </fieldset>
          <div className="identity" role="group" aria-label="Display name">
            <button type="button" aria-pressed={anonymous} onClick={() => setAnonymous(true)}>Anonymous</button>
            <button type="button" aria-pressed={!anonymous} onClick={() => setAnonymous(false)}>My name</button>
          </div>
          <button className="cw-pill blue">Post question</button>
        </div>
        <div role="status">{notice}</div>
      </form>
      <div id="discussions" className="feed-tabs">
        {filters.map(name => <button key={name} aria-pressed={filter === name}
          onClick={() => { setFilter(name); setTopic(""); }}>{name}</button>)}
        {topic && <button onClick={() => setTopic("")}>#{topic} ×</button>}
      </div>
      <div className="community-grid">
        <section aria-label="Questions">
          {visible.map(q => <QuestionCard key={q.id} question={q} update={changes =>
            setQuestions(items => items.map(item => item.id === q.id ? {...item, ...changes} : item))} />)}
          {!visible.length && <div className="question empty"><h2>{filter === "My questions" ? "No questions of your own yet." : "No unanswered questions."}</h2>
            <button className="cw-pill blue" onClick={() => input.current?.focus()}>Ask a question</button></div>}
        </section>
        <aside>
          <section className="rooms">
            <p className="cw-kicker">Group rooms</p>
            <h2>Ask people outside your group.</h2>
            {rooms.map((room,i) => <button key={room} onClick={() => chooseRooms([room])}>
              <span />{room}<small>{online[i]} online · sample</small>
            </button>)}
          </section>
          <section className="yellow">
            <h3>How posting works</h3>
            <p>Anonymous hides your name and group on your question.</p>
            <p>My name shows {name}. This demo previews your audience without sending anything.</p>
          </section>
          <section className="trending">
            <h3>Trending topics</h3>
            {topics.map(name => <button key={name} aria-pressed={topic === name} onClick={() => {
              setFilter("Latest");
              setTopic(name === topic ? "" : name);
              document.querySelector(".feed-tabs")?.scrollIntoView();
            }}>#{name}</button>)}
          </section>
        </aside>
      </div>
    </div>
    <section className="blue community-end"><div className="cw-wrap">
      <h2>Got a question? Someone’s been there.</h2>
      <button className="cw-pill yellow" onClick={() => input.current?.focus()}>Ask the community</button>
    </div></section>
    <dialog onClose={event => event.currentTarget.querySelector("form")?.reset()} ref={picker} aria-labelledby="room-title">
      <h2 id="room-title">Pick one or more rooms</h2>
      <form key={selected.join()} onSubmit={event => {
        event.preventDefault();
        const names = new FormData(event.currentTarget).getAll("room").map(String);
        if (names.length) chooseRooms(names);
        else event.currentTarget.querySelector("input")?.focus();
      }}>
        {rooms.map(room => <label key={room}><input type="checkbox" name="room" value={room} defaultChecked={selected.includes(room)} />{room}</label>)}
        <button className="cw-pill blue">Apply</button>
        <button type="button" onClick={() => picker.current?.close()}>Cancel</button>
      </form>
    </dialog>
  </>;
}
