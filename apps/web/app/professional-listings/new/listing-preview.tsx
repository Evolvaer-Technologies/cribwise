"use client";

import Link from "next/link";
import { useDrafts, type Draft, type Room } from "../drafts";
import { emptyTerms, validTerms, OfferTerms, PropertyFeatures, TermsReview, type Features } from "./terms";
import { ListingPhotos } from "./photos";
import { useRef, useState } from "react";
import { VoiceInput } from "../../community/voice-input";
import { suggestListingDetails } from "../../../lib/professional-listing-dictation";
import "../../listing-message.css";
import "./listing-preview.css";

const steps = ["Type","Details","Rent","Photos","Review"];
const types = [
  ["whole","Whole property","One rent for the entire home","M3 11 12 3l9 8v10H3zM9 21v-8h6v8"],
  ["room","Individual room","A single room in a shared home","M3 20h18M6 20V4h12v16M14 12h1"],
  ["rooms","Multiple rooms","Set a rent for each room","M2 4h20v16H2zM12 4v16M2 12h10M16 9h2m-2 5h2"],
] as const;

function validRent(value:string) {
  return /^\d{1,7}(?:\.\d{1,2})?$/.test(value) && /[1-9]/.test(value);
}

function price(value:string) {
  if (!value) return "Rent missing";
  if (!validRent(value)) return "Check monthly rent";
  const [whole,fraction] = value.split(".");
  return "£"+Number(whole).toLocaleString("en-GB")+(fraction ? "."+fraction.padEnd(2,"0") : "")+" / month";
}

export function ListingPreview({draft}:{draft?:Draft}) {
  const store = useDrafts();
  const [step,setStep] = useState(draft ? 1 : 0);
  const [tenantView,setTenantView] = useState(false);
  const [photos,setPhotos] = useState<File[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  function go(index:number) {
    setTenantView(false);
    setStep(index);
    heading.current?.focus();
    heading.current?.scrollIntoView?.({block:"start"});
  }
  const [saved,setSaved] = useState<Draft>();
  const [id] = useState(()=>draft?.id ?? crypto.randomUUID());
  const [mode, setMode] = useState<"manual" | "kriby">("manual");
  const [kind, setKind] = useState<Draft["kind"]>(draft?.kind ?? "whole");
  const [title, setTitle] = useState(draft?.title ?? "");
  const [area, setArea] = useState(draft?.area ?? "");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [features,setFeatures] = useState<Features>(draft?.features ?? {amenities:[],pets:"",smoking:""});
  const [terms,setTerms] = useState<Draft["terms"]>(draft?.terms ?? {whole:emptyTerms,room:emptyTerms});
  const [rents, setRents] = useState(draft?.rents ?? { whole: "", room: "" });
  const [rooms, setRooms] = useState<Room[]>(draft?.rooms ?? [{ id: 1, name: "", rent: "", terms: emptyTerms }, { id: 2, name: "", rent: "", terms: emptyTerms }]);
  const [nextRoom, setNextRoom] = useState(()=>Math.max(...rooms.map(room=>room.id))+1);
  const [words, setWords] = useState("");
  const [listening, setListening] = useState(false);
  const [suggestions, setSuggestions] = useState<ReturnType<typeof suggestListingDetails>>();
  const [status, setStatus] = useState("");
  const rent = kind === "rooms" ? "" : rents[kind];

  const missing = [!title.trim() && "title", !area.trim() && "area", !description.trim() && "description"].filter(Boolean);
  const offers = kind==="rooms" ? rooms : [{rent,terms:terms[kind]}];
  const issues = offers.flatMap((offer,index)=>{
    const fields = [!validRent(offer.rent) && "rent", !validTerms(offer.terms) && "terms"].filter(Boolean);
    if (!fields.length) return [];
    return [(kind==="rooms" ? "Room "+(index+1)+" · " : "")+fields.join(" and ")];
  });
  const checks = [
    {label:"Details", hint:missing.length ? "Add "+missing.join(", ") : ""},
    {label:"Rent", hint:issues.length ? "Check "+issues.join(", ") : ""},
    {label:"Photos", hint:photos.length ? "" : "Add a cover photo"},
  ];
  const complete = checks.filter(check=>!check.hint).length;

  function setRent(value: string) {
    if (kind !== "rooms") setRents(current => ({ ...current, [kind]: value }));
  }

  function changeRoom(id: number, patch: Partial<Pick<Room, "name" | "rent" | "terms">>) {
    setRooms(current => current.map(room => room.id === id ? { ...room, ...patch } : room));
  }

  return <div className="landing"><div className="cw-wrap professional-listing-preview">
    <div className="listing-top">
      <h1 className="display" ref={heading} tabIndex={-1}>Prepare a listing · Preview</h1>
      <p>{store ? "Drafts clear on refresh, sign-out or role change." : "Nothing is saved or published."}</p>
    </div>
    <nav className="listing-steps" aria-label="Listing steps">
      {steps.map((name,index)=><button key={name} type="button" disabled={listening}
        aria-current={step===index ? "step" : undefined} onClick={()=>go(index)}>
        <span aria-hidden="true">{index+1}</span><b>{name}</b>
      </button>)}
    </nav>
    {step===0 && <section>
      <h2>What are you letting?</h2>
      <div className="listing-types" role="group" aria-label="Listing type">
        {types.map(([value,label,hint,path])=><button type="button" key={value} aria-pressed={kind===value}
          onClick={()=>{setKind(value);setSuggestions(undefined);setStatus("");}}>
          <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={path}/></svg>
          <strong>{label}</strong><span>{hint}</span>
        </button>)}
      </div>
    </section>}
    {step===1 && <section>
    <h2>Describe the property</h2>
    <div role="group" aria-label="How to enter listing details" className="listing-preview-modes">
      <button type="button" aria-pressed={mode === "manual"} disabled={listening} onClick={() => setMode("manual")}>Enter manually</button>
      <button type="button" aria-pressed={mode === "kriby"} disabled={listening} onClick={() => setMode("kriby")}>Describe to Kriby</button>
    </div>
    {mode === "kriby" && <div className="listing-assist">
      <p>Type or dictate in English. Check each suggestion before applying it. Leave out personal details.</p>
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
    </div>}
      <label>Listing title<input maxLength={80} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Area<input maxLength={100} value={area} onChange={event => setArea(event.target.value)} /></label>
      <label>Description<textarea maxLength={600} rows={5} value={description} onChange={event => setDescription(event.target.value)} /></label>
      <PropertyFeatures value={features} change={setFeatures}/>
    </section>}
    {step===2 && <section>
      <h2>{kind==="rooms" ? "Price each room" : "Set the monthly rent"}</h2>
      {kind !== "rooms" ? <><label>Monthly rent (£) {kind === "whole" ? "for the property" : "for the room"}
        <input type="number" min="0.01" max="9999999.99" step="0.01" inputMode="decimal" value={rent} onChange={event => setRent(event.target.value)} />
      </label>
      <OfferTerms label={kind==="room" ? "Room" : "Property"} value={terms[kind]}
        change={next=>setTerms({...terms,[kind]:next})}/>
      </> : <fieldset>
        <legend>Rooms and monthly rents</legend>
        {rooms.map((room, index) => <div key={room.id} className="listing-preview-room">
          <label>Room {index + 1} name<input maxLength={80} value={room.name} onChange={event => changeRoom(room.id, { name: event.target.value })} /></label>
          <label>Room {index + 1} monthly rent (£)<input type="number" min="0.01" max="9999999.99" step="0.01" inputMode="decimal"
            value={room.rent} onChange={event => changeRoom(room.id, { rent: event.target.value })} /></label>
          <OfferTerms label={"Room "+(index+1)} value={room.terms} change={next=>changeRoom(room.id,{terms:next})}/>
          {rooms.length > 2 && <button type="button" onClick={() => setRooms(current => current.filter(item => item.id !== room.id))}>Remove room {index + 1}</button>}
        </div>)}
        <button type="button" disabled={rooms.length >= 20} onClick={() => {
          setRooms(current => [...current, { id: nextRoom, name: "", rent: "", terms: emptyTerms }]); setNextRoom(current => current + 1);
        }}>Add another room</button>
      </fieldset>}
      <p>Use a positive amount with up to two decimal places.</p>
    </section>}
    {step===3 && <section>
      <h2>Show the space</h2>
      <ListingPhotos files={photos} change={setPhotos}/>
    </section>}
    {step===4 && <section className="listing-review">
      <div className="listing-preview-modes" role="group" aria-label="Preview mode">
        <button type="button" aria-pressed={!tenantView} onClick={()=>setTenantView(false)}>Draft review</button>
        <button type="button" aria-pressed={tenantView} onClick={()=>setTenantView(true)}>Tenant preview</button>
      </div>
      {tenantView ? <TenantPreview {...{title,area,description,kind,features,rooms,terms,rents,photos}}/> : <>
      <h2>Review your draft</h2>
      <div className="draft-checks">
        <strong>Preview checklist · {complete} of {checks.length} complete</strong>
        <div aria-hidden="true" className="check-meter">
          {checks.map(check=><span key={check.label} data-complete={!check.hint}/>)}
        </div>
        {checks.map(({label,hint},index)=><button key={label} type="button" onClick={()=>go(index+1)}>
          <span aria-hidden="true" data-complete={!hint}>{hint ? "!" : "✓"}</span>
          <span><b>{label}</b>{" "}<small>{hint || "Complete"}</small></span>{" "}
          <b>Edit<span aria-hidden="true"> →</span></b>
        </button>)}
      </div>
      <ListingPhotos files={photos}/>
      <p>{types.find(([value])=>value===kind)?.[1]} · {area.trim() || "Area missing"}</p>
      <h3>{title.trim() || "Title missing"}</h3>
      <SharedFeatures features={features}/>
      {kind==="rooms" ? rooms.map((room,index)=><div key={room.id}>
        <div className="review-rent">
        <span>{room.name.trim() || "Room "+(index+1)}</span><strong>{price(room.rent)}</strong>
        </div>
        <TermsReview value={room.terms}/>
      </div>) : <><strong>{price(rent)}</strong><TermsReview value={terms[kind]}/></>}
      <p>{description.trim() || "No description entered"}</p>
      <p>Nothing is published. Photos are excluded from drafts.</p>
      </>}
    </section>}
    <div className="listing-controls">
      {step>0 && <button type="button" data-back disabled={listening} onClick={()=>go(step-1)}>← Back</button>}
      {step<4 && <button type="button" disabled={listening} onClick={()=>go(step+1)}>Next · {steps[step+1]} →</button>}
    </div>
      {store && <div className="listing-draft">
        <button type="button" disabled={listening || !title.trim()} onClick={()=>{
          const next = {id,kind,title,area,description,rents,rooms,features,terms};
          store.save(next);
          setSaved(next);
        }}>{draft || saved ? "Update draft" : "Keep draft in this tab"}</button>
        {!title.trim() && <small>Add a title to keep a draft.</small>}
        {saved && <p role="status">{saved.title===title && saved.area===area && saved.kind===kind &&
          saved.features===features && saved.terms===terms && saved.description===description && saved.rooms===rooms && saved.rents===rents ? "Draft kept in this tab." : "Changes not yet kept."}</p>}
        <Link href="/#drafts">Back to dashboard →</Link>
      </div>}

  </div></div>;
}


function SharedFeatures({features}:{features:Features}) {
  return <>
      {features.amenities.length>0 && <ul className="review-features" aria-label="Shared amenities">
        {features.amenities.map(item=><li key={item}>{item}</li>)}
      </ul>}
      {features.pets && <p>Pets · {features.pets}</p>}
      {features.smoking && <p>Indoor smoking · {features.smoking}</p>}
  </>;
}

function TenantPreview({title,area,description,kind,features,rooms,terms,rents,photos}:Omit<Draft,"id"> & {photos:File[]}) {
  const [selected,setSelected] = useState(0);
  const offer = kind==="rooms" ? rooms[selected] : {rent:rents[kind],terms:terms[kind]};
  return <article className="tenant-preview" aria-label="Private tenant preview">
    <p className="cw-kicker">Private preview · Unpublished</p>
    {photos.length ? <ListingPhotos files={photos}/> : <div className="tenant-placeholder">No photos yet</div>}
    <h2>{title.trim() || "Untitled property"}</h2>
    <p>{area.trim() || "Location unavailable"} · {types.find(([value])=>value===kind)?.[1]}</p>
    {kind==="rooms" && <label>Choose a room
      <select value={selected} onChange={event=>setSelected(Number(event.target.value))}>
        {rooms.map((room,index)=><option key={room.id} value={index}>
          {room.name.trim() || "Room "+(index+1)}
        </option>)}
      </select>
    </label>}
    <div aria-live="polite" aria-atomic="true">
      <strong className="tenant-price">{validRent(offer.rent) ? price(offer.rent) : "Rent unavailable"}</strong>
      <TermsReview value={offer.terms} preview/>
    </div>
    {description.trim() && <p className="tenant-description">{description.trim()}</p>}
    <SharedFeatures features={features}/>
  </article>;
}
