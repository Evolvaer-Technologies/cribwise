"use client";
import { useExperience } from "../account/role";
import { ReplyForm, ReplyToggle } from "./reply-form";
import { VoiceInput } from "./voice-input";

import { FeedEmpty } from "./feed-empty";
import { FeedHeader, FeedSearch } from "./feed-header";
import { ExplanationPanel } from "../intelligence/explanation-panel";

import { Icon, PhotoTile, photoTypes, maxPhotos } from "./post-media";
import Image from "next/image";
import { useFlatDemo } from "../flat-demo";
import { useEffect, useRef, useState } from "react";
import { examples, rooms, topics, type Question } from "./questions";

const filters = ["Latest", "Popular", "Unanswered", "My posts", "Saved"] as const;
const audiences = ["Everyone", "My group", "Other groups", "Rooms"];


function QuestionCard({ question: q, update }: { question: Question; update: (changes: Partial<Question>) => void }) {
  const [reply, setReply] = useState("");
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
    <span className="initial" data-anonymous={q.author === "Anonymous"}>{q.author === "Anonymous" ? <Icon name="My posts" /> : q.author[0]}</span>
    <div>
      <header><strong>{q.author}</strong><small>{q.context}</small>
        {scope !== "Everyone" && <small className="scope">{scope}</small>}
      </header>
      {q.title && <h2>{q.title}</h2>}
      {q.description && <p>{q.description}</p>}
      {q.photos?.length ? <div className="post-photos">
        {q.photos.map((file,i) => <PhotoTile key={i} file={file} index={i} />)}
      </div> : null}
      {q.id === 2 && <Image src="/houses/0.png" alt="Oak House exterior" width={720} height={420} sizes="(max-width:600px) 85vw, 560px" />}
      <div className="question-actions">
        <ReplyToggle unsent={!!reply.trim()} count={answers} open={open} toggle={() => setOpen(!open)} />
        <button aria-pressed={!!q.liked} aria-label={`Like, ${q.votes} likes`}
          onClick={() => update({ liked: !q.liked, votes: q.votes + (q.liked ? -1 : 1) })}><Icon name="Like" /> {q.votes}</button>
        <button aria-label="Save post" aria-pressed={!!q.bookmarked} onClick={() => update({ bookmarked: !q.bookmarked })}><Icon name="Saved" /></button>
      </div>
    {open && <div className="responses">
      {q.rooms.length > 0 && <small>{q.rooms.join(" · ")}</small>}
      {q.sample && <p><b>Sample answer</b> {q.sample}</p>}
      {q.replies?.map((reply, i) => <p key={i}><b>You</b> {reply}</p>)}
      <ReplyForm
        value={reply}
        onChange={setReply}
        audience="Example thread · Only in this tab"
        onReply={() => {
          update({ replies: [...(q.replies ?? []), reply.trim()] });
          setReply("");
        }}
      />
    </div>}
    </div>
  </article>;
}

export function CommunityFeed({live = false}: {live?:boolean} = {}) {
  const [questions, setQuestions] = useState(examples);
  const [filter, setFilter] = useState("Latest");
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("");
  const renter = useExperience() === "renter";
  const [audience, setAudience] = useState("Everyone");
  const [selected, setSelected] = useState<string[]>([]);
  const { anonymous: defaultAnonymous } = useFlatDemo();
  const [override, setAnonymous] = useState<boolean | null>(null);
  const anonymous = override ?? defaultAnonymous;
  const name = "Maya Patel";
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const visible = questions.filter(q => {
    if (![q.title, q.description, q.author, q.context, ...q.topics, ...q.rooms].join(" ").toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (filter === "Saved" && !q.bookmarked) return false;
    if (topic && !q.topics.includes(topic)) return false;
    if (filter === "My posts") return q.mine;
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

  const photoInput = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [checking, setChecking] = useState(false);
  const [photoError, setPhotoError] = useState("");

  async function attach(files: File[]) {
    if (!files.length) return;
    setPhotoError("");
    if (photos.length + files.length > maxPhotos) {
      setPhotoError("Choose up to four photos per post.");
      return;
    }
    setChecking(true);
    try {
      for (const file of files) {
        if (!photoTypes.includes(file.type) || file.size > 10 * 1024 * 1024) {
          setPhotoError("Choose JPEG, PNG, WebP or AVIF photos up to 10 MB each.");
          return;
        }
        const image = new window.Image();
        image.src = URL.createObjectURL(file);
        try {
          await image.decode();
        } finally {
          URL.revokeObjectURL(image.src);
        }
      }
      setPhotos(current => [...current, ...files]);
    } catch {
      setPhotoError("Couldn’t open one of those photos. Try another file.");
    } finally {
      setChecking(false);
    }
  }

  function post() {
    const title = text.trim();
    if (listening || checking || (!title && !photos.length)) return input.current?.focus();
    const targets = audience === "Rooms" ? selected : [];
    const keywords = [/deposit/i, /guarantor/i, /44|51|contract/i, /bill|broadband/i, /commute|bus|travel/i, /mov(e|ing)|dates/i];
    const question: Question = {
      origin: "demo", id: questions.length + 1, title, photos, description: "", mine: true, audience, rooms: targets,
      author: anonymous ? "Anonymous" : name, context: "Just now",
      votes: 0, answers: 0, topics: topics.filter((_, i) => keywords[i].test(title)),
    };
    setQuestions([question, ...questions]);
    setSearch("");
    setPhotos([]);
    setPhotoError("");
    setText("");
    setFilter("Latest");
    setTopic("");
    setNotice("Post added to the example feed. Only you can see it.");
  }

  return <>
    <div className="community-grid">
      <FeedHeader context="Example · Posts, votes and replies stay in this tab.">
        {renter && <button className="room-preview" disabled={listening} onClick={() => picker.current?.showModal()}>
          Group rooms · Preview
        </button>}
        {live && <a href="/community">Back to community</a>}
      </FeedHeader>
      <FeedSearch search={search} onSearch={setSearch} topic={topic} onTopic={setTopic} topics={topics} />
      <nav className="feed-tabs" aria-label="Community feeds">
        {filters.map(label => <button key={label} aria-pressed={filter === label}
          onClick={() => { setFilter(label); setTopic(""); setSearch(""); }}>
          <Icon name={label} />{label}</button>)}
        <button className="cw-pill blue" onClick={() => input.current?.focus()}>Post</button>
      </nav>
      <div className="timeline">
        <form id="ask" className="composer" onSubmit={event => { event.preventDefault(); post(); }}>
          <span className="initial" data-anonymous={anonymous}>{anonymous ? <Icon name="My posts" /> : name[0]}</span>
          <div>
            <div className="post-privacy">
              <select aria-label="Post as" value={anonymous ? "Anonymous" : name} onChange={e => setAnonymous(e.target.value === "Anonymous")}>
                <option>Anonymous</option><option>{name}</option>
              </select>
              <select aria-label="Audience" disabled={listening} value={audience} onChange={e => e.target.value === "Rooms" ? picker.current?.showModal() : setAudience(e.target.value)}>
                {(renter ? audiences : ["Everyone"]).map(label => <option key={label} value={label}>{label === "My group" ? "Flat 4B" : label}</option>)}
              </select>
            </div>
            <textarea ref={input} aria-label="Your post" readOnly={listening} maxLength={600} value={text}
              onChange={event => { setText(event.target.value); setNotice(""); }}
              placeholder="Ask a question or share a tip…" />
            <input type="file" hidden multiple ref={photoInput} accept={photoTypes.join(",")} onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              setNotice("");
              void attach(files);
            }} />
            {photos.length > 0 && <div className="post-photos">
              {photos.map((file,i) => <PhotoTile key={i} file={file} index={i} remove={() => {
                setPhotos(current => current.filter((_,index) => index !== i));
                setPhotoError("");
              }} />)}
            </div>}
            {photoError && <small role="alert">{photoError}</small>}
            {checking && <small role="status">Checking photos…</small>}
            {text.length >= 500 && <small className="post-remaining" role="status">{600 - text.length} characters left</small>}
            <div className="post-options">
              <button type="button" className="add-photo" aria-label="Add photos" title="Add up to four photos" disabled={checking || photos.length >= maxPhotos} onClick={() => photoInput.current?.click()}><Icon name="Photo" /></button>
              <VoiceInput value={text} onChange={setText} listening={listening} setListening={setListening} />
              <button className="cw-pill blue" disabled={listening || checking || (!text.trim() && !photos.length)}>Post</button>
            </div>
            {audience === "Rooms" && <button className="edit-rooms" disabled={listening} type="button" onClick={() => picker.current?.showModal()}>Edit rooms · {selected.join(", ")}</button>}
            <div role="status">{notice}</div>
          </div>
        </form>
        <div id="discussions">
          {topic && <button onClick={() => setTopic("")}>#{topic} ×</button>}
        </div>
        <section aria-label="Questions">
          {visible.map(q => <QuestionCard key={q.id} question={q} update={changes =>
            setQuestions(items => items.map(item => item.id === q.id ? {...item, ...changes} : item))} />)}
          {!visible.length && <FeedEmpty tab={filter} filtered={!!(search || topic)}
            clear={() => { setTopic(""); setSearch(""); }}
            latest={() => { setFilter("Latest"); setTopic(""); setSearch(""); }}
            compose={() => input.current?.focus()} />}
        </section>
      </div>
      <aside>
        <section className="trending">
          <h2>Trending topics</h2>
          {topics.map((label,i) => <button key={label} aria-pressed={topic === label} onClick={() => {
            setFilter("Latest");
            setSearch("");
            setTopic(label === topic ? "" : label);
            document.getElementById("discussions")?.scrollIntoView();
          }}><small>{i + 1}</small> #{label.replaceAll(" ", "")}</button>)}
        </section>
        <details><summary>How posting works</summary>
          <p>Choose Anonymous or post as the fictional renter {name}.</p>
          <p>This example previews your audience. Posts, replies, likes and bookmarks disappear on refresh.</p>
        </details>
        <ExplanationPanel area="community" basis="This feed contains example posts, votes and replies." />
      </aside>
    </div>
    {renter && <dialog className="room-picker" onClose={event => event.currentTarget.querySelector("form")?.reset()} ref={picker} aria-labelledby="room-title">
      <h2 id="room-title">Group rooms</h2>
      <p>Pick one or more example rooms for your post. Nothing is shared outside this tab.</p>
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
    </dialog>}
  </>;
}
