import Link from "next/link";
import type { ContributorProfile } from "../profile/contributor-role";
import { claimStates, type Claim, type ClaimSummary } from "./claim-summary";

export type DashboardData = {
  verification: ContributorProfile["verificationStatus"];
  claims: ClaimSummary | null;
  records?: Claim[];
};

const labels = {
  unverified: "Not verified", pending: "Pending", verified: "Verified", rejected: "Rejected", revoked: "Revoked",
};

export function ClaimPanel({ verification, claims }: DashboardData) {
  const attention = verification === "revoked" || verification === "rejected" ||
    !!claims?.rejected || !!claims?.revoked;
  const pending = verification === "pending" || !!claims?.pending;
  const start = verification === "unverified" && claims?.total === 0;
  let offset = 0;
  return <section className="claim-panel" aria-labelledby="claims-title">
    <div className="claim-account">
      <span>Contributor review</span>
      <strong data-state={verification}>{labels[verification]}</strong>
    </div>
    <h2 id="claims-title">Listing claims</h2>
    {!claims ? <div>
      <p role="status">Claim totals are unavailable.</p>
      <button type="button" className="cw-pill blue" onClick={() => location.reload()}>Retry</button>
    </div> : <>
      {claims.total > 0 ? <div className="claim-breakdown">
        <div className="claim-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" strokeWidth="10">
            <circle cx="50" cy="50" r="44" stroke="currentColor" opacity=".14"/>
            {claimStates.map(state=>{
              if (!claims[state]) return null;
              const length = 100 * claims[state] / claims.total;
              const start = offset;
              offset += length;
              return <circle key={state} data-state={state} cx="50" cy="50" r="44"
                pathLength="100" stroke="var(--signal)" strokeDasharray={length+" 100"} strokeDashoffset={-start}/>;
            })}
          </svg>
          <span><strong>{claims.total}</strong>Total</span>
        </div>
        <ul aria-label="Claims by review status">
          {claimStates.map(state => <li key={state} data-state={state}>
            {labels[state]} <strong>{claims[state]}</strong>
          </li>)}
        </ul>
      </div> : <div className="claim-empty">
        <svg viewBox="0 0 64 56" width="64" height="56" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
          <path d="M5 50V13L31 4v46m0-32h15v9M2 50h31M13 20h8m-8 9h8m-8 9h8"/>
          <circle cx="45" cy="38" r="10"/><path d="M52 45l8 8"/>
        </svg>
        <p>No claims yet. Find a published listing you let or represent to request a review.</p>
      </div>}
      <details>
        <summary>What does verification cover?</summary>
        <p>A reviewed claim is not an identity-verification badge. Listing management authority is unavailable here.</p>
      </details>
      <Link href="/profile#verification-title" className="cw-pill blue">
        {attention ? "Check review" : pending ? "Review request" : start ? "Find a listing" : "Account details"} →
      </Link>
    </>}
  </section>;
}
