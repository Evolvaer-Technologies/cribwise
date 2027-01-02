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
  return <section className="claim-panel" aria-labelledby="claims-title">
    <div className="claim-account">
      <span>Existing contributor review</span>
      <strong data-state={verification}>{labels[verification]}</strong>
    </div>
    <h2 id="claims-title">Existing listing claims</h2>
    <p>This review relates to existing listing claims; it is not an identity-verification badge.</p>
    {!claims ? <div>
      <p role="status">Claim totals are unavailable.</p>
      <button type="button" className="cw-pill blue" onClick={() => location.reload()}>Retry</button>
    </div> : <>
      {claims.total ? <>
        <div className="claim-chart" aria-hidden="true">
          {claimStates.map(state => claims[state] > 0 &&
            <span key={state} data-state={state} style={{ flex: claims[state] }} />)}
        </div>
        <ul aria-label="Claims by review status">
          {claimStates.map(state => <li key={state} data-state={state}>
            {labels[state]} <strong>{claims[state]}</strong>
          </li>)}
        </ul>
        <details>
          <summary>What does verification cover?</summary>
          <p>Each claim is reviewed separately. Listing management authority is unavailable here.</p>
        </details>
      </> : <p>{start ? "No claims yet for existing catalogue listings." : "No listing claims to display."}</p>}
      <Link href="/profile#verification-title" className="cw-pill blue">
        {attention ? "Check review" : pending ? "Review request" : start ? "Review existing claims" : "Account details"} →
      </Link>
    </>}
  </section>;
}
