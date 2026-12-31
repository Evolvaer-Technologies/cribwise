"use client";

import { useExperience, useRefreshContributor } from "../account/role";
import { PartnerPrivacy } from "../partners/services";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { money } from "../flat-demo";
import { useAccount } from "../account-session";
import { defaults, minimum, maximum, profileLabels } from "../onboarding/preferences";
import type { Profile } from "../onboarding/profile";
import { AddArea } from "../add-area";
import { normalizeAreas } from "../../lib/areas";
import { AreaMap } from "../onboarding/area-map";
import { shortcuts, type Place } from "../../lib/area-search";
import { supabase } from "../../lib/supabase-browser";
import { HousingProfileManager } from "./housing-profile-manager";
import { useHousingProfiles } from "../housing-profiles";
import { ContributorRole, contributorProfile, type ContributorProfile } from "./contributor-role";

const sections = {
  details: "Personal details",
  areas: "Preferred areas",
  budget: "Weekly budget",
  privacy: "Privacy",
};
type Section = keyof typeof sections;

const icons = {
  details: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0",
  areas: "M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  budget: "M18 7a5 5 0 0 0-10 0v8q0 3-3 5h14M5 12h10",
  privacy: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6",
};

function monthlyEstimate(weekly: number) {
  return "About " + money(Math.round(weekly * 52 / 12)) + " per month";
}

function ProfileIcon({ section }: { section: Section }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[section]} />
  </svg>;
}

export function ProfileOverview({ editBudget }: { editBudget: boolean }) {
  const { profile } = useAccount();
  if (!profile) return <p className="cw-wrap" role="status">Loading profile…</p>;
  return <Overview key={profile.userId ?? "guest"} profile={profile} editBudget={editBudget} />;
}

function Overview({ profile, editBudget }: { profile: Profile; editBudget: boolean }) {
  const role = useExperience();
  const refreshContributor = useRefreshContributor();
  const renter = role === "renter";
  const { activeProfile } = useHousingProfiles();
  const trigger = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<Section | null>(renter && editBudget ? "budget" : null);
  const [notice, setNotice] = useState("");
  const [verification, setVerification] = useState<ContributorProfile>();
  const [contributorError, setContributorError] = useState(false);
  const [listingId, setListingId] = useState("");
  const [evidence, setEvidence] = useState("");
  const [legalName, setLegalName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("");
  useEffect(() => {
    if (!profile.userId || !supabase) return;
    void supabase.rpc("cribwise_contributor_profile").then(({ data, error }) => {
      const result = contributorProfile(data);
      if (error || !result) setContributorError(true);
      else setVerification(result);
    }, () => setContributorError(true));
  }, [profile.userId]);
  const [deleteEmail, setDeleteEmail] = useState("");
  const [deletionStatus, setDeletionStatus] = useState("");
  const prefs = profile.preferences ?? defaults;
  const name = prefs.name || (renter ? "Renter" : role === "agent" ? "Property agent" : role === "landlord" ? "Landlord" : "My account");
  useEffect(() => {
    if (verification && location.hash === "#verification-title") document.getElementById("verification-title")?.scrollIntoView();
  }, [verification]);
  const areas = activeProfile?.preferredAreas ?? profile.preferredAreas;
  const budget = activeProfile ? activeProfile.weeklyBudget : prefs.budget;
  const values = {
    details: [name, prefs.year || "No profile label"],
    areas: areas.length ? areas : ["All areas"],
    budget: budget === null ? ["Not set", "Per person · bills included"] :
      [money(budget), monthlyEstimate(budget), "Per person · bills included"],
    privacy: [prefs.anonymous ? "Sample posts · Anonymous" : "Sample posts · Fictional renter",
      prefs.shareBudget ? "Sample group · Budget visible" : "Sample group · Budget hidden"],
  };

  function close(saved: boolean) {
    if (saved && editing) setNotice(sections[editing] + (profile.userId ? " saved." : " saved for this visit."));
    setEditing(null);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    if (editBudget && location.search) window.history.replaceState(null, "", "/profile");
  }

  return <div className="cw-wrap profile-body">
    <section className="profile-banner">
      <Image alt="" src="/landing/moving-day.webp" fill sizes="(max-width: 960px) 94vw, 928px" priority />
      <span className="display" aria-hidden="true">{name[0].toUpperCase()}</span>
      <div>
        <p className="cw-kicker">{profile.userId ? "My profile" : "Guest profile"}</p>
        <h1>{name}</h1>
        {profile.email && <p>{profile.email}</p>}
        {!profile.userId && <p>Changes last for this visit. <Link href="/login">Log in</Link></p>}
      </div>
    </section>
    {renter && activeProfile && <section className="profile-plan" aria-label="Active housing profile">
      <div>
        <span>Active housing profile</span>
        <strong>{activeProfile.name}</strong>
      </div>
      <a href="#preference-dashboard-title" data-enabled={activeProfile.recommendationsEnabled}>
        Recommendations {activeProfile.recommendationsEnabled ? "on" : "paused"}
        <span aria-hidden="true">↓</span>
      </a>
      {profile.userId && <a href="#preference-dashboard-title" data-enabled={activeProfile.feedbackProcessingAllowed}>
        Activity suggestions {activeProfile.feedbackProcessingAllowed ? "on" : "off"}
        <span aria-hidden="true">↓</span>
      </a>}
    </section>}
    {profile.userId && verification && <ContributorRole account={profile.userId} profile={verification} onChange={setVerification} />}
    {profile.userId && (contributorError || !supabase) && <p role="status">Community role information is temporarily unavailable.</p>}
    {profile.userId && verification && verification.role !== "renter" && (
      <section className="profile-verification" aria-labelledby="verification-title">
        <h2 id="verification-title">Landlord or agent verification</h2>
        <p>Status: <strong>{verification?.verificationStatus === "verified" ? "Verified" :
          verification?.verificationStatus === "pending" ? "Pending review" :
          verification?.verificationStatus === "rejected" ? "Rejected" :
          verification?.verificationStatus === "revoked" ? "Revoked" : "Not verified"}</strong></p>
        {verification?.verificationStatus !== "verified" && (
          <form onSubmit={async event => {
            event.preventDefault();
            if (!supabase || !listingId || !evidence) {
              setVerificationStatus("Add an evidence URL.");
              return;
            }
            setVerificationStatus("Submitting…");
            const { data, error } = await supabase.rpc("cribwise_request_contributor_verification", {
              p_listing_id: listingId,
              p_evidence: evidence || null,
              p_legal_name: legalName || null,
              p_registration_number: registrationNumber || null,
              p_document: null,
            });
            const result = contributorProfile(data);
            if (error || !result) {
              setVerificationStatus("Unable to submit verification. Please try again.");
            } else {
              setVerification(result);
              refreshContributor();
              setVerificationStatus("Verification request submitted.");
            }
          }}>
            <label>Published listing ID
              <input value={listingId} onChange={event => setListingId(event.target.value)}
                required pattern="[0-9a-fA-F-]{36}" placeholder="Listing UUID" />
            </label>
            <label>Evidence URL
              <input type="url" value={evidence} onChange={event => setEvidence(event.target.value)}
                pattern="https://.*" placeholder="https://…" />
            </label>
            <label>Legal entity name
              <input value={legalName} onChange={event => setLegalName(event.target.value)}
                maxLength={160} placeholder="Registered company or organisation" />
            </label>
            <label>Company or registration number
              <input value={registrationNumber} onChange={event => setRegistrationNumber(event.target.value)}
                maxLength={80} placeholder="Official registration number" />
            </label>
            <p>Document uploads are temporarily unavailable.</p>
            <button type="submit" className="cw-pill blue">Request verification</button>
          </form>
        )}
        {verificationStatus && <p role="status">{verificationStatus}</p>}
      </section>
    )}
    {renter && <>
    <div className="profile-heading">
      <h2>Preferences</h2>
      <a href="#housing-profiles-title">Housing profiles ↓</a>
    </div>
    <p role="status">{notice}</p>
    <div className="profile-grid">
      {(Object.keys(sections) as Section[]).map(section => <section key={section} data-section={section}>
        <div>
          <ProfileIcon section={section} />
          <h3>{sections[section]}</h3>
          <button aria-label={`Edit ${sections[section].toLowerCase()}`} onClick={event => {
            trigger.current = event.currentTarget;
            setNotice("");
            setEditing(section);
          }} aria-haspopup="dialog">Edit</button>
        </div>
        <ul>{values[section].map((value, index) => <li key={index}>{value}</li>)}</ul>
      </section>)}
    </div>
    </>}
    <div className="profile-links">
      {renter ? <>
      <Link className="cw-pill blue" href="/compare">Compare homes →</Link>
      <Link href="/houses">Browse houses</Link>
      <Link href={profile.userId ? "/groups?private=1" : "/groups"}>{profile.userId ? "Private groups" : "Groups"}</Link>
      {profile.userId && process.env.NEXT_PUBLIC_LIVING_ENABLED === "true" && <Link href="/my-home">My Home</Link>}
      <Link href="/saved">Saved</Link>
      </> : <Link href="/">Back to workspace</Link>}
      {profile.userId && <Link href="/notifications">Notifications</Link>}
      {profile.userId && <Link href="/developers">Developer portal</Link>}
      {profile.userId && process.env.NEXT_PUBLIC_RELOCATION_ENABLED === "true" &&
        <Link href="/relocation">Relocation</Link>}
    </div>
    {profile.userId && <PartnerPrivacy />}
    {renter && <HousingProfileManager />}
    {profile.userId && (
      <section className="profile-account-lifecycle" aria-labelledby="account-lifecycle-title">
        <h2 id="account-lifecycle-title">Account deletion</h2>
        <p>You have 24 hours to cancel before your account and private data can be permanently deleted. Export anything you need before continuing.</p>
        <form onSubmit={async (event) => {
          event.preventDefault();
          if (!supabase || deleteEmail !== profile.email) {
            setDeletionStatus("Enter the email address shown above to confirm.");
            return;
          }
          const { error } = await supabase.rpc("request_cribwise_account_deletion", {
            p_confirm_email: deleteEmail,
          });
          setDeletionStatus(error ? error.message : "Deletion requested. You have 24 hours to cancel.");
        }}>
          <label>Confirm account email
            <input type="email" value={deleteEmail} onChange={e => setDeleteEmail(e.target.value)} required />
          </label>
          <button type="submit" className="cw-pill">Request account deletion</button>
        </form>
        {deletionStatus && <p role="status">{deletionStatus}</p>}
        <button type="button" className="cw-pill" onClick={async () => {
          if (!supabase) {
            setDeletionStatus("Account deletion is unavailable in this preview.");
            return;
          }
          const { error } = await supabase.rpc("cancel_cribwise_account_deletion");
          setDeletionStatus(error ? error.message : "Pending account deletion cancelled.");
        }}>Cancel pending deletion</button>
      </section>
    )}
    {editing && <Editor section={editing} profile={profile} close={close} />}
  </div>;
}

function Editor({ section, profile, close }: { section: Section; profile: Profile; close: (saved: boolean) => void }) {
  const { savePreferences } = useAccount();
  const { activeProfile, updateProfile } = useHousingProfiles();
  const dialog = useRef<HTMLDialogElement>(null);
  const prefs = profile.preferences ?? defaults;
  const [selected, setSelected] = useState(activeProfile?.preferredAreas ?? profile.preferredAreas);
  const [budgetDraft, setBudgetDraft] = useState(String(activeProfile ? activeProfile.weeklyBudget ?? "" : prefs.budget));
  const [anonymous, setAnonymous] = useState(prefs.anonymous);
  const [sharing, setSharing] = useState(prefs.shareBudget);
  const weekly = Number(budgetDraft);
  const valid = Number.isInteger(weekly) && weekly >= minimum && weekly <= maximum;
  const [pending, setPending] = useState("");
  const [places, setPlaces] = useState<Place[]>(shortcuts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const next = { ...prefs };
    if (section === "details") {
      next.name = String(fields.get("name")).trim();
      next.year = String(fields.get("label"));
    }
    if (section === "budget") next.budget = Number(fields.get("budget"));
    if (section === "privacy") {
      next.anonymous = fields.has("anonymous");
      next.shareBudget = fields.has("shareBudget");
    }
    setBusy(true);
    setError(false);
    try {
      const areas = section === "areas" ? normalizeAreas([...selected, pending]) : profile.preferredAreas;
      if (activeProfile && (section === "areas" || section === "budget")) {
        await updateProfile(activeProfile, {
          name: activeProfile.name,
          householdType: activeProfile.householdType,
          weeklyBudget: section === "budget" ? next.budget : activeProfile.weeklyBudget,
          preferredAreas: section === "areas" ? areas : activeProfile.preferredAreas,
          hardConstraints: activeProfile.hardConstraints,
          weightedPreferences: activeProfile.weightedPreferences,
          destinationPreferences: activeProfile.destinationPreferences,
          financialPreferences: activeProfile.financialPreferences,
          recommendationsEnabled: activeProfile.recommendationsEnabled,
          feedbackProcessingAllowed: activeProfile.feedbackProcessingAllowed,
          onboardingCompleted: activeProfile.onboardingCompleted,
        });
      }
      await savePreferences(next, areas);
      close(true);
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="edit-title" onCancel={event => {
    event.preventDefault();
    if (!busy) close(false);
  }}>
    <h2 id="edit-title">Edit {sections[section].toLowerCase()}</h2>
    <form onSubmit={save}>
      <fieldset disabled={busy}>
        {section === "details" && <>
          <label>Display name<input name="name" maxLength={50} defaultValue={prefs.name} placeholder="Renter" /></label>
          <label>Profile label<select name="label" defaultValue={prefs.year}>
            <option value="">Prefer not to say</option>
            {profileLabels.map(label => <option key={label}>{label}</option>)}
          </select></label>
        </>}
        {section === "areas" && <>
          <AreaMap selected={selected} places={places} />
          <p>{selected.length} of 5 selected. Leave blank to see all areas.</p>
          <AddArea selected={selected} onChange={setSelected} onDraft={setPending}
            onPlace={place => setPlaces(previous => [place, ...previous.filter(p => p.name !== place.name)])} />
          <div className="profile-chips">{selected.map((area,i) =>
            <button key={area} type="button" aria-label={`Remove ${area}`} onClick={() => setSelected(selected.filter(s => s !== area))}>
              {i + 1} · {area} ×
            </button>)}</div>
        </>}
        {section === "budget" && <div className="profile-budget">
          <label>Weekly rent and bills per person (£)
            <input name="budget" value={budgetDraft} onChange={event => setBudgetDraft(event.target.value)}
              type="number" min={minimum} max={maximum} required />
          </label>
          <input type="range" aria-label="Adjust weekly budget" min={minimum} max={maximum}
            value={budgetDraft || minimum} onChange={event => setBudgetDraft(event.target.value)} />
          <div><span>£{minimum}</span><span>£{maximum}</span></div>
          <p className="profile-estimate" role="status">{valid ? monthlyEstimate(weekly) :
            "Enter a whole number from £" + minimum + " to £" + maximum + "."}</p>
        </div>}
        {section === "privacy" && <>
          <legend>Sample settings</legend>
          <label className="profile-option">
            <input type="checkbox" name="anonymous" checked={anonymous}
              onChange={event => setAnonymous(event.target.checked)} />
            <span>Post anonymously by default
              <small>{anonymous ? "Sample posts show Anonymous." : "Sample posts use a fictional renter."}</small>
            </span>
          </label>
          <label className="profile-option">
            <input type="checkbox" name="shareBudget" checked={sharing}
              onChange={event => setSharing(event.target.checked)} />
            <span>Show budget in the sample group
              <small>{sharing ? "Budget sharing is on for this preview." : "Your limit is hidden in this preview."}</small>
            </span>
          </label>
          <p>For live posts, choose your identity when posting. Manage budget sharing inside each private group.</p>
        </>}
      </fieldset>
      {error && <p role="alert">Couldn’t save your changes. Please try again.</p>}
      <div className="profile-links">
        <button disabled={busy} type="button" onClick={() => close(false)}>Cancel</button>
        <button disabled={busy} className="cw-pill blue">{busy ? "Saving…" : "Save changes"}</button>
      </div>
    </form>
  </dialog>;
}
