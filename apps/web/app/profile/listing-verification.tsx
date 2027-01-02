"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase-browser";
import { claimSummary, type ClaimSummary } from "../account/claim-summary";
import { useRefreshContributor } from "../account/role";
import { contributorProfile, type ContributorProfile } from "./contributor-role";
import { publicHttps, publishedListings, reference, type VerificationListing } from "./verification-listings";

const steps = ["Find listing", "Evidence", "Review"];
const status = { unverified: "Not verified", pending: "Pending review", verified: "Verified", rejected: "Rejected", revoked: "Revoked" };

function Offer({ row }: { row: VerificationListing }) {
  return <div className="claim-offer">
    <strong>{row.name} · {row.area}</strong>
    <span>{row.beds} bed · {row.weeks} weeks · {row.move}</span>
    <small>Ref · {row.id.slice(-8)}</small>
    <a href={row.listing_url} target="_blank" rel="noopener noreferrer">View on {row.source} ↗</a>
  </div>;
}

export function ListingVerification({ account, profile, claims, onChange }: {
  account: string; profile: ContributorProfile; claims: ClaimSummary | null;
  onChange: (profile: ContributorProfile, claims: ClaimSummary) => void;
}) {
  const refresh = useRefreshContributor();
  const [rows, setRows] = useState<VerificationListing[]>();
  const [limit, setLimit] = useState(5);
  const [search, setSearch] = useState("");
  const [listing, setListing] = useState<VerificationListing>();
  const [review, setReview] = useState(false);
  const [evidence, setEvidence] = useState("");
  const [legalName, setLegalName] = useState("");
  const [registration, setRegistration] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const step = review ? 2 : listing ? 1 : 0;
  const query = search.trim().toLowerCase();
  const matches = rows?.filter(row => [row.name, row.area, row.id].join(" ").toLowerCase().includes(query)) ?? [];
  const eligible = profile.verificationStatus === "unverified" && claims?.total === 0;
  useEffect(() => {
    if (listing || rows) title.current?.focus();
  }, [step, rows, listing]);

  async function load(id?: string) {
    setBusy(true);
    setError("");
    try {
      const found = await publishedListings(id);
      if (id && !found.length) setError("No published listing matches that reference.");
      else if (id) setListing(found[0]);
      else setRows(found);
    } catch { setError("Listings are unavailable. Try again shortly."); }
    finally { setBusy(false); }
  }

  async function send() {
    if (!supabase || !eligible || !listing || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const { data: session } = await supabase.auth.getSession();
      if (session.session?.user.id !== account) {
        setError("Your account changed. Reload your profile before continuing.");
        return;
      }
      const current = await supabase.rpc("cribwise_contributor_profile");
      const latest = contributorProfile(current.data);
      if (current.error || latest?.role !== profile.role || latest?.verificationStatus !== "unverified" ||
          claimSummary(current.data)?.total !== 0) {
        setError("We couldn’t confirm eligibility. Reload your profile before submitting.");
        return;
      }
      const { data, error: failure } = await supabase.rpc("cribwise_request_contributor_verification", {
        p_listing_id: listing.id, p_evidence: evidence.trim(), p_legal_name: legalName.trim() || null,
        p_registration_number: registration.trim() || null, p_document: null,
      });
      const updated = contributorProfile(data);
      const summary = claimSummary(data);
      if (failure || !updated || updated.role !== profile.role || updated.verificationStatus !== "pending" ||
          !summary?.pending || !data.claims.some((item: { listingId: string; status: string }) =>
            item.listingId === listing.id && item.status === "pending")) throw new Error();
      setEvidence(""); setLegalName(""); setRegistration("");
      onChange(updated, summary);
      refresh();
    } catch {
      setError("We couldn’t confirm submission. Check your connection and retry. We’ll check for existing requests first.");
    } finally { locked.current = false; setBusy(false); }
  }

  return <section className="profile-verification verify-flow" aria-labelledby="verification-title">
    <h2 id="verification-title">Existing listing claim review</h2>
    <p>This process concerns existing catalogue claims and does not provide an identity-verification badge.</p>
    <p role="status">Contributor review · {status[profile.verificationStatus]}</p>
    {!eligible ? <p>{!claims ? "Claim history unavailable. Reload your profile to retry." :
      claims.pending ? "A listing claim is awaiting review. No further submission is needed." :
      "New requests are unavailable for this account. Existing claims are unchanged."}</p> : <>
      <ol>{steps.map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined}>
        {index + 1}. {label}</li>)}</ol>
      <h3 ref={title} tabIndex={-1}>{steps[step]}</h3>
      {!listing ? <>
        {!rows ? <button className="cw-pill blue" disabled={busy} onClick={() => load()}>
          {busy ? "Loading…" : "Find a published listing"}</button> : <>
          <label>Listing name, area or reference
            <input type="search" maxLength={100} value={search} disabled={busy} onChange={e => {
              setSearch(e.target.value); setLimit(5); setError("");
            }} />
          </label>
          <p role="status">{matches.length ? "Showing " + Math.min(matches.length, limit) + " of " + matches.length + " matches. Narrow your search if needed." :
            "No matches here. Try another area or paste the full listing reference."}</p>
          {matches.slice(0, limit).map(row => <div className="verify-option" key={row.id}>
            <Offer row={row} />
            <button disabled={busy} aria-label={`Select ${row.name}, ${row.area}, ${row.beds} bed, ${row.weeks} weeks, ref ${row.id.slice(-8)}`} onClick={() => { setListing(row); setError(""); }}>Select</button>
          </div>)}
          {matches.length > limit && <button onClick={() => setLimit(limit + 5)}>Show more listings</button>}
          {!matches.length && reference.test(query) && <button disabled={busy} onClick={() => load(query)}>Check exact reference</button>}
        </>}
      </> : <>
        <Offer row={listing} />
        {review ? <>
          <p>Confirm this is the exact listing you {profile.role === "agent" ? "represent" : "own"}.</p>
          <div className="verify-proof"><strong>Evidence URL</strong> {evidence.trim()}
            {legalName && <p>Organisation · {legalName}</p>}
            {registration && <p>Registration · {registration}</p>}
          </div>
          <button className="cw-pill blue" disabled={busy} onClick={send}>{busy ? "Submitting…" : "Request verification"}</button>
        </> : <form onSubmit={event => {
          event.preventDefault();
          if (!publicHttps(evidence.trim()) || /[?#]/.test(evidence)) {
            setError("Use a public HTTPS link without credentials, query parameters or fragments."); return;
          }
          if ([legalName, registration].some(value => value.trim().length === 1)) {
            setError("Use at least two characters for each optional field or leave it blank."); return;
          }
          setError(""); setReview(true);
        }}>
          <p>{profile.role === "agent" ? "Link to public evidence that you represent this listing." : "Link to public evidence connecting you to this property."} Keep tenant details and private files out. Uploads are unavailable.</p>
          <label>Evidence URL<input type="url" required maxLength={500} placeholder="https://…" value={evidence} onChange={e => setEvidence(e.target.value)} /></label>
          <label>Legal entity name (optional)<input maxLength={160} value={legalName} onChange={e => setLegalName(e.target.value)} /></label>
          <label>Registration number (optional)<input maxLength={80} value={registration} onChange={e => setRegistration(e.target.value)} /></label>
          <button className="cw-pill blue">Review request →</button>
        </form>}
        <button disabled={busy} onClick={() => {
          setError("");
          if (review) setReview(false);
          else { setListing(undefined); setEvidence(""); setLegalName(""); setRegistration(""); }
        }}>{review ? "Edit evidence" : "Change listing"}</button>
      </>}
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
