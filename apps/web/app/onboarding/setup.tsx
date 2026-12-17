"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AreaMap } from "./area-map";
import { shortcuts, type Place } from "../../lib/area-search";
import { AddArea } from "../add-area";
import { areas, type Area } from "../../lib/areas";
import { useFlatDemo } from "../flat-demo";
import { ThemeSwitch } from "../theme-switch";
import { defaults, profileLabels } from "./preferences";
import type { Profile } from "./profile";
import { GroupStep } from "./group-step";

const steps = [
  ["Where are you looking?", "Choose up to five areas or leave this blank to explore everywhere."],
  ["What can you actually afford?", "Set a weekly limit per person, including rent and bills. You can change it in Budget."],
  ["House hunting is better with friends.", "Add your housemates to share shortlists, compare costs and vote together."],
  ["How do you want to show up?", "Use this identity in the community. You can change it on each question or revisit Preferences."],
];

export function Setup({ start }: { start: number }) {
  const { profile } = useFlatDemo();
  if (!profile) return <p role="status">Loading preferences…</p>;
  return <SetupForm key={profile.userId ?? "guest"} start={start} saved={profile} />;
}

function SetupForm({ start, saved }: { start: number; saved: Profile }) {
  const router = useRouter();
  const { budgets, setBudget, savePreferences } = useFlatDemo();
  const [step, setStep] = useState(start);
  const [selected, setSelected] = useState<Area[]>(saved.preferredAreas);
  const [places, setPlaces] = useState<Place[]>(shortcuts);
  const [profile, setProfile] = useState({ ...defaults, ...saved.preferences, budget: budgets[0] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const display = profile.name.trim() || "Renter";
  const identity = profile.anonymous ? "Anonymous" : display;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  async function finish() {
    setBusy(true);
    setError("");
    try {
      await savePreferences({ ...profile, name: profile.name.trim() }, selected);
      setBudget(null);
      router.push("/houses");
    } catch {
      setError(saved.userId ? "Couldn’t save to your account. Check your connection and try again." :
        "Couldn’t save your preferences. Allow site storage and try again.");
      setBusy(false);
    }
  }

  return <div className="setup" data-step={step}>
    <section className="setup-intro">
      <Link className="display" href="/">Kribwise</Link>
      <div className="setup-progress" aria-hidden="true">{steps.map(([title],i) => <span key={title} data-filled={i < step} />)}</div>
      <strong>Step {step} of 4</strong>
      <h1 ref={heading} tabIndex={-1}>{steps[step - 1][0]}</h1>
      <p>{steps[step - 1][1]}</p>
      {step === 1 && <AreaMap selected={selected} places={places} />}
      {step === 3 && <div className="setup-friends">
        <div aria-hidden="true"><span /><span /><span /><span /></div>
        Your group is only visible to people you invite.
      </div>}
      {step === 4 && <div className="setup-preview">
        <strong>Preview</strong>
        <div><b>{profile.anonymous ? "?" : display[0].toUpperCase()}</b>
          <div>{identity}<small>{profile.year || "Renter"}</small></div>
        </div>
        Is it worth paying £600 deposit with a 44-week contract?
      </div>}
    </section>
    <section className="setup-panel" aria-label="Your preferences">
      <ThemeSwitch />
      <div className="setup-content">
        {step === 1 && <>
          <div className="area-heading">
            <h2>Choose your areas</h2>
            <span aria-live="polite">{selected.length} / 5</span>
          </div>
          <AddArea selected={selected} onChange={setSelected} onPlace={place =>
            setPlaces(previous => [place, ...previous.filter(p => p.name !== place.name)])} />
          {selected.length > 0 && <div className="setup-areas" aria-label="Selected areas">
            {selected.map((area,i) => <button key={area} aria-label={`Remove ${area}`} aria-pressed="true"
              onClick={() => setSelected(selected.filter(value => value !== area))}>{i+1} · {area} ×</button>)}
          </div>}
          {selected.length < 5 && <details className="area-shortcuts">
            <summary>Manchester &amp; Salford suggestions</summary>
            <div className="setup-areas">{areas.filter(area => !selected.includes(area)).map(area =>
              <button key={area} onClick={() => setSelected([...selected, area])}>{area}</button>)}</div>
          </details>}
          <label>Profile label (optional)
            <select value={profile.year} onChange={e => setProfile({...profile, year:e.target.value})}>
              <option value="">Prefer not to say</option>
              {profileLabels.map(year => <option key={year}>{year}</option>)}
            </select>
          </label>
          <p>{saved.userId ? "Preferences will be saved to your account." : "Guest preferences clear when you close or refresh this tab."}</p>
        </>}
        {step === 2 && <div className="setup-limit">
          <h2>Your weekly budget</h2>
          <output className="display">£{profile.budget}</output> per week
          <input type="range" aria-label="Weekly budget in pounds" min="80" max="200" value={profile.budget}
            onChange={e => setProfile({...profile, budget:e.target.valueAsNumber})} />
          <div><span>£80</span><span>£200</span></div>
        </div>}
        <div hidden={step !== 3}><GroupStep busy={busy} setBusy={setBusy} /></div>
        {step === 4 && <>
          <fieldset><legend>Default for community posts</legend>
            <div className="setup-identities">
              {[false,true].map(anonymous => <button key={String(anonymous)} aria-pressed={anonymous === profile.anonymous}
                onClick={() => setProfile({...profile, anonymous})}>
                <b>{anonymous ? "?" : display[0].toUpperCase()}</b>
                <strong className="display">{anonymous ? "Stay anonymous" : "Show my name"}</strong>
                <span>{anonymous ? "Others see “Anonymous” and your profile label, if provided." : `Others see ${display} and your profile label, if provided.`}</span>
              </button>)}
            </div>
          </fieldset>
          <label>Display name
            <input placeholder="Maya P." maxLength={50} value={profile.name} onChange={e => setProfile({...profile,name:e.target.value})} />
          </label>
          <fieldset><legend>Budget visibility</legend>
            <div className="setup-visibility">{[false,true].map(shareBudget => <button key={String(shareBudget)}
              aria-pressed={profile.shareBudget === shareBudget} onClick={() => setProfile({...profile,shareBudget})}>{shareBudget ? "My group" : "Only me"}</button>)}</div>
          </fieldset>
          <p>{profile.shareBudget ? "Shown in the group demo on this browser." : "Hidden from the group demo."} Never shown in Community.</p>
        </>}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="setup-actions">
        <button disabled={busy} onClick={() => step === 1 ? router.push("/") : setStep(step-1)}>Back</button>
        <button disabled={busy} onClick={() => step === 4 ? finish() : setStep(step+1)}>{step === 4 ? "Finish and find houses" : "Continue"}</button>
      </div>
    </section>
  </div>;
}
