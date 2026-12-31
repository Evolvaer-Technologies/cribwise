"use client";

import { IntentLink } from "./intentions/entry";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { describeHome } from "../lib/kriby-home";
import { VoiceInput } from "./community/voice-input";
import { emptyOption } from "./create/draft";
import { useLibrary } from "./library";

type Home = ReturnType<typeof describeHome>;

export function KribyGuide({ close }: { close: () => void }) {
  const { work, busy, signedIn } = useLibrary();
  const path = usePathname();
  const router = useRouter();
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [first, setFirst] = useState<Home>();
  const [candidate, setCandidate] = useState<Home>();
  const [showFields, setShowFields] = useState(false);
  const [editing, setEditing] = useState(false);

  function goToBuilder() {
    close();
    if (path !== "/create") router.push("/create");
  }

  if (!work.ready) return <p role="status">Loading your workspace…</p>;
  if (work.draft) return <div className="kriby-guide">
        <IntentLink label="Describe your housing intention" close={close}/>
    <h2>Continue your comparison</h2>
    <p>You already have a draft. Finish it or discard it in Draft settings before starting another.</p>
    <button className="kriby-next" onClick={goToBuilder}>Resume comparison</button>
  </div>;

  function confirm(home: Home) {
    if (!first || editing) {
      setFirst(home);
      setEditing(false);
      setCandidate(undefined);
      if (!editing) setText("");
      return;
    }
    if (busy || work.draft) return;
    work.startGuidedDraft([first, home].map((fields, key) => ({ ...emptyOption, ...fields, key, images: [] })));
    goToBuilder();
  }

  return <div className="kriby-guide">
        <IntentLink label="Describe your housing intention" close={close}/>
    {first && !editing && <div className="kriby-first">
      <strong>{first.name}</strong>
      {!candidate && <button disabled={listening} onClick={() => { setCandidate(first); setShowFields(true); setEditing(true); }}>Edit first home</button>}
    </div>}
    <h2 aria-live="polite">{candidate ? "Does this look right?" : first ? "What about the second home?" : "Tell me about your first home"}</h2>
    {candidate ? <form autoComplete="off" onSubmit={event => { event.preventDefault(); confirm(candidate); }}>
      <div className="kriby-check">
        <strong>{candidate.name || "Add a home name"}</strong>
        <p>{candidate.weeklyRent ? "£" + candidate.weeklyRent + " per person per week" : "Weekly rent unknown"}</p>
        <p>{candidate.contractWeeks ? candidate.contractWeeks + " weeks" : "Contract length unknown"}</p>
        <p>{candidate.deposit ? "£" + candidate.deposit + " deposit" : "Deposit unknown"}</p>
      </div>
      <details open={showFields} onToggle={event => setShowFields(event.currentTarget.open)}>
        <summary>Edit details</summary>
        <label>Home name<input required pattern=".*\S.*" maxLength={100} value={candidate.name}
          onChange={e => setCandidate({ ...candidate, name: e.target.value })} /></label>
        <label>Weekly rent per person (£)<input type="number" inputMode="decimal" min="0" max="100000" step="0.01" value={candidate.weeklyRent}
          onChange={e => setCandidate({ ...candidate, weeklyRent: e.target.value })} /></label>
        <label>Contract length (weeks)<input type="number" inputMode="numeric" min="1" max="104" value={candidate.contractWeeks}
          onChange={e => setCandidate({ ...candidate, contractWeeks: e.target.value })} /></label>
        <label>Deposit (£)<input type="number" inputMode="decimal" min="0" max="100000" step="0.01" value={candidate.deposit}
          onChange={e => setCandidate({ ...candidate, deposit: e.target.value })} /></label>
      </details>
      {first && !editing && <p>{signedIn ? "Review before saving to your account." : "Guest comparisons clear on refresh."}</p>}
      <button className="kriby-next" disabled={busy || !candidate.name.trim()}>{editing ? "Update first home" : first ? "Review comparison" : "Confirm first home"}</button>
      {!editing && <button type="button" onClick={() => setCandidate(undefined)}>Edit description</button>}
    </form> : <>
      <p>Try “Oak House, £140 a week for 44 weeks, £300 deposit”. A name alone is fine.</p>
      <label>Home description<textarea rows={3} maxLength={600} readOnly={listening} value={text}
        onChange={event => setText(event.target.value)} placeholder="Type here or tap the mic" /></label>
      <div className="kriby-input">
        <VoiceInput subject="home description" value={text} onChange={setText} listening={listening} setListening={setListening} />
        <button className="kriby-next" disabled={!text.trim() || listening} onClick={() => {
          const suggested = describeHome(text);
          setShowFields(!suggested.name);
          setCandidate(suggested);
        }}>Check details</button>
      </div>
      <p>Kriby reads your text on this device. Leave out personal details and passwords.</p>
    </>}
  </div>;
}
