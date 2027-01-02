"use client";

import Link from "next/link";
import { useDrafts, type Draft, type Room } from "../drafts";
import { useState } from "react";
import { VoiceInput } from "../../community/voice-input";
import { suggestListingDetails } from "../../../lib/professional-listing-dictation";
import "../../listing-message.css";
import "./listing-preview.css";

export function ListingPreview({draft}:{draft?:Draft}) {
  const store = useDrafts();
  const [saved,setSaved] = useState<Draft>();
  const [id] = useState(()=>draft?.id ?? crypto.randomUUID());
  const [mode, setMode] = useState<"manual" | "kriby">("manual");
  const [kind, setKind] = useState<Draft["kind"]>(draft?.kind ?? "whole");
  const [title, setTitle] = useState(draft?.title ?? "");
  const [area, setArea] = useState(draft?.area ?? "");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [rents, setRents] = useState(draft?.rents ?? { whole: "", room: "" });
  const [rooms, setRooms] = useState<Room[]>(draft?.rooms ?? [{ id: 1, name: "", rent: "" }, { id: 2, name: "", rent: "" }]);
  const [nextRoom, setNextRoom] = useState(()=>Math.max(...rooms.map(room=>room.id))+1);
  const [words, setWords] = useState("");
  const [listening, setListening] = useState(false);
  const [suggestions, setSuggestions] = useState<ReturnType<typeof suggestListingDetails>>();
  const [status, setStatus] = useState("");
  const rent = kind === "rooms" ? "" : rents[kind];

  function setRent(value: string) {
    if (kind !== "rooms") setRents(current => ({ ...current, [kind]: value }));
  }

  function changeRoom(id: number, patch: Partial<Pick<Room, "name" | "rent">>) {
    setRooms(current => current.map(room => room.id === id ? { ...room, ...patch } : room));
  }

  return <div className="cw-wrap professional-listing-preview">
    <h1 className="display">Prepare a listing · Preview</h1>
    <p role="status"><strong>Preview only.</strong> {store ? "Drafts stay in this tab until refresh, sign-out or role change. Only listing fields are kept." : "Nothing is saved or published."} Photo uploads and enquiries are not available here.</p>
    <div role="group" aria-label="How to enter listing details" className="listing-preview-modes">
      <button type="button" aria-pressed={mode === "manual"} disabled={listening} onClick={() => setMode("manual")}>Enter manually</button>
      <button type="button" aria-pressed={mode === "kriby"} disabled={listening} onClick={() => setMode("kriby")}>Describe to Kriby</button>
    </div>
    {mode === "kriby" && <section aria-labelledby="listing-kriby-title">
      <h2 id="listing-kriby-title">Describe your listing</h2>
      <p>Type or dictate using your browser’s language settings. Kriby can suggest labelled titles and areas and an explicit numeric monthly rent from English text. Check every suggestion and enter other details yourself. Avoid personal information in your description.</p>
      <label>What would you like to list?
        <textarea maxLength={600} rows={4} readOnly={listening} value={words} onChange={event => {
          setWords(event.target.value); setSuggestions(undefined); setStatus("");
        }} placeholder="Title: Oak House; Area: Bristol; £1,200 per month" />
      </label>
      <div className="listing-send">
        <VoiceInput subject="home description" value={words} onChange={value => {
          setWords(value); setSuggestions(undefined); setStatus("");
        }} listening={listening} setListening={setListening} />
        <button type="button" className="cw-pill blue" disabled={listening || !words.trim()} onClick={() => {
          setSuggestions(suggestListingDetails(words, kind === "rooms"));
          setStatus(kind === "rooms" ? "Enter the rent for each room separately." : "");
        }}>Check suggestions</button>
      </div>
      <p>Text is checked on this device. Your browser may send audio to its speech service; review the transcript before using it.</p>
      {suggestions && <div aria-live="polite">
        {suggestions.title && <p>Suggested title: {suggestions.title}.{" "}
          <button type="button" disabled={!!title.trim()} onClick={() => {
            if (suggestions.title) setTitle(suggestions.title);
            setStatus("Suggested title added. Check it before continuing.");
          }}>Use suggested title</button>
          {!!title.trim() && " Clear the existing title first to use this suggestion."}
        </p>}
        {suggestions.area && <p>Suggested area: {suggestions.area}.{" "}
          <button type="button" disabled={!!area.trim()} onClick={() => {
            if (suggestions.area) setArea(suggestions.area);
            setStatus("Suggested area added. Check it before continuing.");
          }}>Use suggested area</button>
          {!!area.trim() && " Clear the existing area first to use this suggestion."}
        </p>}
        {suggestions.monthlyRent && <p>Suggested rent: £{suggestions.monthlyRent} per month. Check the amount and whether it applies to the selected property or room.{" "}
          <button type="button" disabled={!!rent.trim()} onClick={() => {
            if (suggestions.monthlyRent) setRent(suggestions.monthlyRent);
            setStatus("Suggested rent added. Check it before continuing.");
          }}>Use suggested rent</button>
          {!!rent.trim() && " Clear the existing rent first if you want to use this suggestion."}
        </p>}
        {!suggestions.title && !suggestions.area && !suggestions.monthlyRent && !status && <p>No unambiguous suggestions found. Enter details manually.</p>}
      </div>}
      <button type="button" disabled={!words.trim() || !!description.trim() || listening} onClick={() => {
        setDescription(words); setStatus("Description copied. Review and edit it below.");
      }}>Use text as description</button>
      {!!description.trim() && <p>Clear the existing description first to use this text.</p>}
      {status && <p role="status">{status}</p>}
    </section>}
    <section aria-labelledby="listing-fields-title">
      <h2 id="listing-fields-title">Listing details</h2>
      <label>Listing title<input maxLength={80} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Area<input maxLength={100} value={area} onChange={event => setArea(event.target.value)} /></label>
      <label>Listing type<select value={kind} onChange={event => {
        const value = event.target.value;
        if (value === "whole" || value === "room" || value === "rooms") {
          setKind(value); setSuggestions(undefined); setStatus("");
        }
      }}>
        <option value="whole">Whole property</option>
        <option value="room">Individual room</option>
        <option value="rooms">Multiple rooms in one property</option>
      </select></label>
      {kind !== "rooms" ? <label>Monthly rent (£) {kind === "whole" ? "for the property" : "for the room"}
        <input type="number" min="0.01" max="9999999.99" step="0.01" inputMode="decimal" value={rent} onChange={event => setRent(event.target.value)} />
      </label> : <fieldset>
        <legend>Rooms and monthly rents</legend>
        {rooms.map((room, index) => <div key={room.id} className="listing-preview-room">
          <label>Room {index + 1} name<input maxLength={80} value={room.name} onChange={event => changeRoom(room.id, { name: event.target.value })} /></label>
          <label>Room {index + 1} monthly rent (£)<input type="number" min="0.01" max="9999999.99" step="0.01" inputMode="decimal"
            value={room.rent} onChange={event => changeRoom(room.id, { rent: event.target.value })} /></label>
          {rooms.length > 2 && <button type="button" onClick={() => setRooms(current => current.filter(item => item.id !== room.id))}>Remove room {index + 1}</button>}
        </div>)}
        <button type="button" disabled={rooms.length >= 20} onClick={() => {
          setRooms(current => [...current, { id: nextRoom, name: "", rent: "" }]); setNextRoom(current => current + 1);
        }}>Add another room</button>
      </fieldset>}
      <label>Description<textarea maxLength={600} rows={5} value={description} onChange={event => setDescription(event.target.value)} /></label>
      {store && <div className="listing-draft">
        <button type="button" disabled={listening || !title.trim()} onClick={()=>{
          const next = {id,kind,title,area,description,rents,rooms};
          store.save(next);
          setSaved(next);
        }}>{draft || saved ? "Update draft" : "Keep draft in this tab"}</button>
        {!title.trim() && <small>Add a title to keep a draft.</small>}
        {saved && <p role="status">{saved.title===title && saved.area===area && saved.kind===kind &&
          saved.description===description && saved.rooms===rooms && saved.rents===rents ? "Draft kept in this tab." : "Changes not yet kept."}</p>}
        <Link href="/#drafts">Back to dashboard →</Link>
      </div>}
      <p>Publication is not available in this preview. No details are sent to Kribwise.</p>
    </section>
  </div>;
}
