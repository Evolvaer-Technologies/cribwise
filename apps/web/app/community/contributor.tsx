import { useEffect, useId, useState } from "react";
import type { CommunityRepository, Entry } from "../../lib/community";
import { Icon } from "./post-media";

const roles = { renter: "Renter", landlord: "Landlord", agent: "Agent" };

export function Contributor({ author, mine, contributorRole, contributorVerified }: Pick<Entry,
  "author" | "mine" | "contributorRole" | "contributorVerified">) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const role = contributorRole && roles[contributorRole];
  const verified = !!role && contributorVerified === true;
  const name = <strong>{author}{mine ? " (you)" : ""}</strong>;
  const anonymous = author === "Anonymous";
  return <>
    {anonymous ? name : (
      <button type="button" className="contributor-name" aria-expanded={open}
        aria-controls={id} onClick={() => setOpen(!open)}>
        {name}<span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
    )}
    {role && (!anonymous || contributorRole !== "renter") &&
      <span className="contributor-role" data-verified={verified}>{role}{verified && " · Verified"}</span>}
    {!anonymous && <div className="contributor-preview" id={id} hidden={!open}>
      <span className="initial" aria-hidden="true">{author.slice(0, 1).toUpperCase()}</span>
      <div>
        <b>{author}</b>
        <div>{role ?? "Role unavailable"} · {verified ? "Verified role" :
          contributorVerified === false && role ? "Unverified role" : "Verification unavailable"}</div>
      </div>
      <small>Role checks don’t verify claims in a post.</small>
    </div>}
  </>;
}

type Impact = Awaited<ReturnType<CommunityRepository["impact"]>>;

export function MyImpact({ repo }: { repo: CommunityRepository }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <>
    <button className="impact-toggle" type="button" aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(!open)}>
      <Icon name="Popular" /> My impact
    </button>
    <div id={id} hidden={!open} className="impact-panel">
      {open && <ImpactCounts repo={repo} />}
    </div>
  </>;
}

function ImpactCounts({ repo }: { repo: CommunityRepository }) {
  const [data, setData] = useState<Impact | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    repo.impact(controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [repo, attempt]);

  if (failed) return <div role="alert">Impact unavailable. <button type="button"
    onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry</button></div>;
  if (!data) return <div role="status">Loading your impact…</div>;
  const metrics = [
    ["Helpful reactions", data.useful_reactions],
    ["Accepted observations", data.accepted_observations],
    ["Positive usefulness reports", data.user_reported_usefulness],
  ] as const;
  return <>
    <b>Only visible to you</b>
    <dl>{metrics.map(([label, count]) => <div key={label}>
      <dt>{label}</dt><dd>{count.toLocaleString("en-GB")}</dd>
    </div>)}</dl>
    {metrics.every(([, count]) => count === 0) && <p>No impact recorded yet.</p>}
  </>;
}
