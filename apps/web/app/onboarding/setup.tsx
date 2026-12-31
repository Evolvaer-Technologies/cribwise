"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AreaMap } from "./area-map";
import { shortcuts, type Place } from "../../lib/area-search";
import { AddArea } from "../add-area";
import { areas, normalizeAreas, type Area } from "../../lib/areas";
import { useAccount } from "../account-session";
import { ThemeSwitch } from "../theme-switch";
import { defaults, profileLabels, minimum, maximum } from "./preferences";
import type { Profile } from "./profile";
import { GroupStep } from "./group-step";
import { useHousingProfiles } from "../housing-profiles";
import type { HouseholdType } from "../../lib/housing-preferences";

const steps = [
  ["Where are you looking?", "Pick up to five areas, or leave blank to explore everywhere.", "Areas"],
  ["Set your weekly limit", "Include rent and bills for one person.", "Budget"],
  ["Looking together?", "Invite housemates to compare homes and vote, or skip for now.", "Group"],
  ["Review your setup", "Check your search and choose how you appear.", "Privacy"],
];

export function Setup({ start }: { start: number }) {
  const { profile } = useAccount();
  const { loading, error, activeProfile } = useHousingProfiles();
  if (!profile || loading) return <p role="status">Loading preferences…</p>;
  if (error && !activeProfile) return <p role="alert">We couldn’t load your housing profile. Reload to try again or <Link href="/houses">browse Homes</Link>.</p>;
  return <SetupForm key={profile.userId ?? "guest"} start={start} saved={profile} />;
}

function SetupForm({ start, saved }: { start: number; saved: Profile }) {
  const router = useRouter();
  const { savePreferences } = useAccount();
  const { activeProfile, createProfile, updateProfile } = useHousingProfiles();
  const [step, setStep] = useState(start);
  const [reviewDraft, setReviewDraft] = useState<{ areas: Area[]; year: string; amount: string }>();
  const [selected, setSelected] = useState<Area[]>(activeProfile?.preferredAreas ?? saved.preferredAreas);
  const [draftArea, setDraftArea] = useState("");
  const [places, setPlaces] = useState<Place[]>(shortcuts);
  const initialBudget = activeProfile ? activeProfile.weeklyBudget : saved.preferences?.budget;
  const [profile, setProfile] = useState({ ...defaults, ...saved.preferences, budget: initialBudget ?? defaults.budget });
  const [amount, setAmount] = useState(initialBudget == null ? "" : String(initialBudget));
  const validAmount = Number.isInteger(Number(amount)) && Number(amount) >= minimum && Number(amount) <= maximum;
  const [groupReady, setGroupReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const display = profile.name.trim() || "Renter";
  const identity = profile.anonymous ? "Anonymous" : display;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  function edit(target: 1 | 2) {
    setReviewDraft({ areas: selected, year: profile.year, amount });
    setError("");
    setStep(target);
  }
  function back() {
    if (reviewDraft) {
      setSelected(reviewDraft.areas);
      setDraftArea("");
      setProfile({ ...profile, year: reviewDraft.year });
      setAmount(reviewDraft.amount);
      setReviewDraft(undefined);
      setStep(4);
    } else if (step === 1) router.replace("/onboarding");
    else setStep(step - 1);
  }

  function advance() {
    setError("");
    if (step === 1) {
      setSelected(normalizeAreas([...selected, draftArea]));
      setDraftArea("");
    }
    if (step === 2) {
      if (!validAmount) return;
      setProfile({ ...profile, budget: Number(amount) });
    }
    if (reviewDraft) {
      setReviewDraft(undefined);
      setStep(4);
    } else if (step === 4 && validAmount) void finish();
    else setStep(step + 1);
  }

  async function finish() {
    setBusy(true);
    setError("");
    let preferencesSaved = false;
    try {
      await savePreferences({ ...profile, name: profile.name.trim() }, selected);
      preferencesSaved = true;
      const householdType: HouseholdType = profile.year === "Sharing" ? "shared_household"
        : profile.year === "Renting with family" ? "family"
        : ["First year", "Second year", "Final year", "Postgraduate"].includes(profile.year) ? "student"
        : "individual";
      const input = {
        name: (activeProfile?.name ?? profile.name.trim()) || "My housing profile",
        householdType: activeProfile?.householdType ?? householdType,
        weeklyBudget: profile.budget,
        preferredAreas: selected,
        hardConstraints: activeProfile?.hardConstraints ?? [],
        weightedPreferences: activeProfile?.weightedPreferences ?? [],
        destinationPreferences: activeProfile?.destinationPreferences ?? [],
        financialPreferences: activeProfile?.financialPreferences ?? {
          maximumMonthlyExpenditureMinor: null,
          upfrontAffordabilityMinor: null,
          monthlyContributionMinor: null,
          monthlyBufferMinor: null,
        },
        recommendationsEnabled: activeProfile?.recommendationsEnabled ?? true,
        feedbackProcessingAllowed: activeProfile?.feedbackProcessingAllowed ?? false,
        onboardingCompleted: true,
      };
      if (activeProfile) await updateProfile(activeProfile, input);
      else await createProfile(input);
      router.replace("/houses");
    } catch {
      setError(preferencesSaved ? "Preferences updated, but your housing profile didn’t save. Check your settings and try again." :
        saved.userId ? "Couldn’t save to your account. Check your connection and try again." :
        "Couldn’t save your preferences. Allow site storage and try again.");
      setBusy(false);
    }
  }

  return <div className="setup" data-step={step}>
    <section className="setup-intro">
      <Link className="display" href="/">Kribwise</Link>
      <ol className="setup-progress" aria-label="Setup progress">
        {steps.map(([, , label], i) => <li key={label} aria-current={i + 1 === step ? "step" : undefined}
          data-filled={i < step}>{label}</li>)}
      </ol>
      <h1 ref={heading} tabIndex={-1}>{steps[step - 1][0]}</h1>
      <p>{steps[step - 1][1]}</p>
      {step === 1 && <AreaMap selected={selected} places={places} />}
      {step === 2 && <div className="setup-conversion" aria-live="polite">
        <span>Per week<strong>{validAmount ? "£" + Number(amount) : "—"}</strong></span>
        <span aria-hidden="true">→</span>
        <span>Est. monthly<strong>{validAmount ? "£" + Math.round(Number(amount) * 52 / 12) : "—"}</strong></span>
      </div>}
      {step === 3 && <div className="setup-friends">
        <Image src="/landing/plan-group.webp" alt="" fill sizes="(max-width:800px) 90vw, 38vw" />
      </div>}
      {step === 4 && <div className="setup-preview" aria-live="polite">
        <strong>Identity preview</strong>
        <div><b>{profile.anonymous ? "?" : display[0].toUpperCase()}</b>
          <div>{identity}<small>{profile.year || "Renter"}</small></div>
        </div>
        <dl className="setup-audience">
          <div><dt>Budget in Community</dt><dd>Hidden</dd></div>
          <div><dt>Budget in sample group</dt><dd>{profile.shareBudget ? "Visible" : "Hidden"}</dd></div>
        </dl>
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
          <AddArea key={selected.length === 5 ? "full" : "open"} selected={selected} onDraft={setDraftArea} onChange={setSelected} onPlace={place =>
            setPlaces(previous => [place, ...previous.filter(p => p.name !== place.name)])} />
          {selected.length > 0 && <div className="setup-areas" aria-label="Selected areas">
            {selected.map((area,i) => <button key={area} aria-label={`Remove ${area}`} aria-pressed="true"
              onClick={() => setSelected(selected.filter(value => value !== area))}>{i+1} · {area} ×</button>)}
          </div>}
          {selected.length < 5 && <details className="area-shortcuts">
            <summary>Manchester &amp; Salford suggestions</summary>
            <div className="setup-areas">{areas.filter(area => !selected.includes(area)).map(area =>
              <button key={area} onClick={() => { if (selected.length === 4) setDraftArea(""); setSelected([...selected, area]); }}>{area}</button>)}</div>
          </details>}
          <label>Profile label (optional)
            <select value={profile.year} onChange={e => setProfile({...profile, year:e.target.value})}>
              <option value="">Prefer not to say</option>
              {profileLabels.map(year => <option key={year}>{year}</option>)}
            </select>
          </label>
          <p>{saved.userId ? "Preferences will be saved to your account." : "Guest preferences stay in this tab."}</p>
        </>}
        {step === 2 && <div className="setup-limit">
          <h2>Your weekly budget</h2>
          <label className="setup-amount">Rent and bills per person (£)
            <input type="number" inputMode="numeric" min={minimum} max={maximum} step={1} value={amount}
              placeholder="Weekly amount" aria-invalid={!!amount && !validAmount} onChange={e => setAmount(e.target.value)} />
          </label>
          <input type="range" aria-label="Weekly budget in pounds" min={minimum} max={maximum}
            value={validAmount ? amount : profile.budget} onChange={e => setAmount(e.target.value)} />
          <div><span>£{minimum}</span><span>£{maximum}</span></div>
          {!amount ? <p>Choose a limit or browse without saving this setup.</p> : validAmount ? <p>Monthly estimate uses 52 weeks ÷ 12.</p>
            : <p role="alert">Enter a whole number from £{minimum} to £{maximum}.</p>}
          {!reviewDraft && <Link className="setup-skip" href="/houses" prefetch={false}>Browse without saving →</Link>}
        </div>}
        <div hidden={step !== 3}><GroupStep busy={busy} setBusy={setBusy} onReady={() => setGroupReady(true)} /></div>
        {step === 4 && <>
          <div className="setup-summary">
            <strong className="display">{activeProfile?.name || "My housing profile"}</strong>
            <small>{saved.userId ? "Your account" : "Guest · This tab"}</small>
          </div>
          <section className="setup-review" aria-label="Review your search">
            <button disabled={busy} onClick={() => edit(1)}><span>{selected.join(" · ") || "All areas"}</span> Edit areas</button>
            <button disabled={busy} onClick={() => edit(2)}><span>{validAmount ? "£" + profile.budget + " per week" : "No budget set"}</span> Edit budget</button>
          </section>
          {!validAmount && <Link className="setup-skip" href="/houses" prefetch={false}>Browse without saving →</Link>}
          <fieldset><legend>Community identity</legend>
            <div className="setup-identities">
              {[false,true].map(anonymous => <button key={String(anonymous)} disabled={busy} aria-pressed={anonymous === profile.anonymous}
                onClick={() => setProfile({...profile, anonymous})}>
                <b aria-hidden="true">{anonymous ? "?" : display[0].toUpperCase()}</b>
                <strong className="display">{anonymous ? "Stay anonymous" : "Show my name"}</strong>
              </button>)}
            </div>
          </fieldset>
          <p>Your label stays visible. Confirm your identity before posting.</p>
          <label>Display name (optional)
            <input disabled={busy} placeholder="Renter" maxLength={50} value={profile.name} onChange={e => setProfile({...profile,name:e.target.value})} />
          </label>
          <fieldset><legend>Budget in the sample group</legend>
            <div className="setup-visibility">{[false,true].map(shareBudget => <button key={String(shareBudget)} disabled={busy}
              aria-pressed={profile.shareBudget === shareBudget} onClick={() => setProfile({...profile,shareBudget})}>{shareBudget ? "Sample group" : "Only me"}</button>)}</div>
          </fieldset>
          <p>Applies in this browser. Private groups have separate sharing controls.</p>
          <p className="setup-next">{activeProfile?.recommendationsEnabled === false
            ? "Recommendations are off. Homes will open without profile matching."
            : "Next, explore Homes with your search preferences."}</p>
        </>}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="setup-actions">
        <button disabled={busy} onClick={back}>{reviewDraft ? "Cancel" : "Back"}</button>
        <button disabled={busy || ((step === 2 || step === 4) && !validAmount)} onClick={advance}>
          {reviewDraft ? "Return to review" : step === 4 ? busy ? "Saving…" : "Save and explore Homes" : step === 3 && !groupReady ? "Skip for now" : "Continue"}
        </button>
      </div>
    </section>
  </div>;
}
