"use client";

import { useLibrary } from "../library";

import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { contractRent } from "./comparison-table";
import "./dashboard.css";
import Image from "next/image";
import Link from "next/link";
import { privateInput } from "../../lib/data-origin";
import { normalizeLocalComparisons, optionSide, type LocalComparison } from "../../lib/local-comparisons";

const currency = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0 });

function PreviewPhoto({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <small>Photo unavailable</small>;
  return <Image src={src} alt={name} width={320} height={180} unoptimized
    referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

function ShortlistStatus({ comparison }: { comparison: LocalComparison }) {
  const reviewed = comparison.options.filter(home => home.reviewedByUser).length;
  const chosen = comparison.options.find((_, i) => optionSide(i) === comparison.decision?.side);
  return <div className="draft-status">
    <Link className="decision-shortcut" href={`/my-comparisons/${comparison.id}#decision-title`}>
      <span>{chosen ? `Chosen · ${chosen.name}` : "Still deciding"}</span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 12h16m-7-7 7 7-7 7" />
      </svg>
    </Link>
    <div className="shortlist-review">
      {reviewed} of {comparison.options.length} reviewed
      <progress aria-label="Homes reviewed" value={reviewed} max={comparison.options.length} />
    </div>
  </div>;
}

function HomeRows({ options, decision }: Pick<LocalComparison, "options" | "decision">) {
  const [contract, setContract] = useState(false);
  const [photos, setPhotos] = useState(false);
  const amounts = options.map(home => contract ? contractRent(home) : home.weeklyRent);
  const known = amounts.filter((n): n is number => n !== null).map(value => Math.round(value * 100));
  const highest = Math.max(0, ...known);
  const lowest = known.length === options.length && known.length > 1 ? Math.min(...known) : null;
  const hasPhotos = options.some(home => home.images?.some(url => url.startsWith("https://")));
  return <>
    <div className="shortlist-switch" role="group" aria-label="Compare rent">
      <button aria-pressed={!contract} onClick={() => setContract(false)}>Weekly rent</button>
      <button aria-pressed={contract} onClick={() => setContract(true)}>Contract rent</button>
    </div>
    {hasPhotos && <button className="shortlist-preview" aria-pressed={photos}
      onClick={() => setPhotos(!photos)}>{photos ? "Hide photos" : "Show listing photos"}</button>}
    <dl className="shortlist-rows" aria-live="polite">
      {options.map((home, index) => {
        const side = optionSide(index);
        const amount = amounts[index];
        const minor = amount === null ? null : Math.round(amount * 100);
        const gap = minor === null || lowest === null ? null : minor - lowest;
        const photo = photos && home.images?.find(url => url.startsWith("https://"));
        return <div key={side} data-chosen={decision?.side === side}>
          <dt>
            {photo && <PreviewPhoto key={photo} src={photo} name={home.name} />}
            <b>{side}</b>{home.name}
            {decision?.side === side && <span aria-label="Chosen">✓ Chosen</span>}
          </dt>
          <dd className="saved-home-facts">
            {home.area && <span>{home.area}</span>}
            <span>{{ included: "Bills included", excluded: "Bills extra", partial: "Some bills included", unknown: "Bills unknown" }[home.bills]}</span>
            {home.commuteMinutes !== null && <span>{home.commuteMinutes} min commute</span>}
          </dd>
          <dd className="saved-rent">
            <strong>{amount === null ? "Rent unknown" : currency.format(amount) + (contract ? "" : "/week")}</strong>
            <span>{home.contractWeeks === null ? "Length unknown" : home.contractWeeks + (home.contractWeeks === 1 ? " week" : " weeks")}</span>
            {minor !== null && highest > 0 && <span className="shortlist-track" aria-hidden="true">
              <i style={{ width: minor / highest * 100 + "%" }} />
            </span>}
            {gap !== null && <small data-lowest={gap === 0}>
              {highest === lowest ? "Same rent" : gap === 0 ? "Lowest rent" :
                `+${currency.format(gap / 100)} ${contract ? "over the contract" : "per week"}`}
            </small>}
          </dd>
        </div>;
      })}
    </dl>
  </>;
}

function WelcomeHomes() {
  return <svg className="welcome-homes" viewBox="0 0 240 132" aria-hidden="true">
    <circle cx="177" cy="36" r="28" fill="#ffda51" />
    <path d="M26 114V60L83 17l57 43v54" fill="#304ffe" />
    <path d="M12 65 83 11l71 54" fill="none" stroke="#8596ff" strokeWidth="10" strokeLinecap="round" />
    <path d="M48 114V78h24v36M92 68h22v21H92z" fill="#fff" />
    <path d="M121 114V75l43-33 43 33v39" fill="#ff79a8" />
    <path d="M115 76l49-38 49 38" fill="none" stroke="#12121b" strokeWidth="7" strokeLinecap="round" />
    <path d="M153 114V93a11 11 0 0 1 22 0v21" fill="#12121b" />
    <path d="M15 114h211" stroke="#219c70" strokeWidth="7" strokeLinecap="round" />
  </svg>;
}

export function MyComparisons({ example }: { example?: ReactNode }) {
  const library = useLibrary();
  const { comparisons, ready, signedIn } = library;
  const { draft } = library.work;
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [decisionFilter, setDecisionFilter] = useState<"all" | "open" | "decided">("all");
  const [reviewFilter, setReviewFilter] = useState<"all" | "needs-review" | "reviewed">("all");
  const importInput = useRef<HTMLInputElement>(null);

  async function duplicate(comparison: LocalComparison) {
    try {
      const copy: LocalComparison = {
        ...comparison,
        id: crypto.randomUUID(),
        title: `Copy of ${comparison.title}`.slice(0, 160),
        createdAt: new Date().toISOString(),
        decision: undefined,
      };
      await library.save(copy);
      setMessage("Comparison copied. The new copy has no saved decision.");
    } catch {
      setMessage("Could not copy the comparison.");
    }
  }

  async function remove(id: string) {
    try {
      await library.remove(id);
      setConfirmDelete(null);
      setMessage("Comparison removed.");
    } catch {
      setMessage("Could not remove the comparison.");
    }
  }

  async function downloadBackup() {
    if (!signedIn) return;
    const records = await library.forExport().catch(() => null);
    if (!records) return setMessage("Sign in again to export your comparisons.");
    const data = JSON.stringify({ origin: "user_private", format: "cribwise-comparisons-v1", comparisons: records }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `kribwise-comparisons-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setMessage("Backup downloaded. Keep the file somewhere you can find it later.");
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !signedIn) return;
    if (file.size > 1_000_000) {
      setMessage("This backup is too large. Choose a file under 1 MB.");
      return;
    }
    try {
      const raw: unknown = JSON.parse(await file.text());
      if (!privateInput(raw) || !raw || typeof raw !== "object" || !("format" in raw) || raw.format !== "cribwise-comparisons-v1" ||
        !("comparisons" in raw) || !Array.isArray(raw.comparisons) || raw.comparisons.length > 200) {
        throw new Error("This is not a Kribwise comparisons backup.");
      }
      const restored = normalizeLocalComparisons(raw.comparisons);
      if (restored.length !== raw.comparisons.length || !restored.length) {
        throw new Error("The backup contains incomplete comparisons.");
      }
      await library.restore(restored);
      setMessage(`${restored.length} comparison${restored.length === 1 ? "" : "s"} restored as new copies.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "This backup could not be restored.");
    }
  }

  const search = query.trim().toLocaleLowerCase("en-GB");
  const matches = comparisons.filter(comparison => !search ||
    [comparison.title, ...comparison.options.flatMap(option => [option.name, option.area])]
      .some(value => value.toLocaleLowerCase("en-GB").includes(search)));
  const visibleComparisons = matches.filter((comparison) => {
    if (decisionFilter === "open" && comparison.decision) return false;
    if (decisionFilter === "decided" && !comparison.decision) return false;
    const reviewed = comparison.options.filter((option) => option.reviewedByUser).length;
    if (reviewFilter === "needs-review" && reviewed === comparison.options.length) return false;
    if (reviewFilter === "reviewed" && reviewed !== comparison.options.length) return false;
    return true;
  });
  const decidedCount = matches.filter(comparison => comparison.decision).length;
  const needsReview = matches.filter(item => item.options.some(option => !option.reviewedByUser)).length;

  function resetFilters() {
    setQuery("");
    setDecisionFilter("all");
    setReviewFilter("all");
  }

  return (
    <section className="cw-wrap content dashboard shortlist-dashboard">
      <header className="dashboard-heading">
        <Image src="/landing/plan-examples.webp" alt="" fill preload sizes="(max-width:1100px) 92vw, 1088px" />
        <div>
          <p className="eyebrow">{signedIn ? "Private to your account" : "Guest session"}</p>
          <h1>My comparisons</h1>
          {draft && <p className="draft-step">Draft · Step {draft.step + 1} of 4 · {["Places", "Costs", "Journey", "Review"][draft.step]}</p>}
        </div>
        <Link className="button" href="/create">{draft ? "Resume comparison" : "+ New comparison"}</Link>
      </header>
      {ready && !signedIn && <p className="guest-notice">Refreshing or closing this tab clears guest comparisons. <Link href="/login">Log in</Link> or <Link href="/signup">create an account</Link> before starting to save and export.</p>}
      {!ready && !library.failed && <p role="status">Loading comparisons…</p>}
      {ready && comparisons.length === 0 && <div className="welcome" data-preview={!draft && !!example}>
        <div className="welcome-guide">
          <WelcomeHomes />
          <h2>{draft ? "Pick up where you left off" : "Which homes are on your list?"}</h2>
          {draft ? <p>Resume your draft above. Your finished comparison will appear here.</p> :
            <ol>
              <li>Add two names or listing links.</li>
              <li>Compare rent, bills and travel.</li>
              <li>Choose a home when you’re ready.</li>
            </ol>}
          {draft || !example ? <Link href="/c/demo">See a worked example →</Link> :
            <Link className="button" href="/create">Start with two homes →</Link>}
        </div>
        {!draft && example && <div className="welcome-example">
          <strong>Example · Not saved</strong>
          <p>Adjust the bills to see which contract costs less.</p>
          {example}
        </div>}
      </div>}
      {comparisons.length > 0 && <div className="dashboard-counts" aria-label="Quick filters">
        {([
          [search ? "All matches" : "All comparisons", matches.length, "all", "all"],
          ["Still deciding", matches.length - decidedCount, "open", "all"],
          ["Needs review", needsReview, "all", "needs-review"],
          ["Decided", decidedCount, "decided", "all"],
        ] as const).map(([label, count, decision, review]) => (
          <button key={label} type="button"
            aria-pressed={decisionFilter === decision && reviewFilter === review}
            onClick={() => { setDecisionFilter(decision); setReviewFilter(review); }}>
            <strong>{count}</strong>{label}
          </button>
        ))}
      </div>}
      {signedIn && ready && <details className="backup-tools">
        <summary>Back up or restore comparisons</summary>
        <p>Download a private copy of your account comparisons. Restoring adds copies and keeps existing comparisons.</p>
      <div className="backup-actions">
        <button type="button" onClick={downloadBackup} disabled={!comparisons.length}>Download backup</button>
        <button type="button" onClick={() => importInput.current?.click()}>Restore backup</button>
        <input ref={importInput} type="file" accept=".json,application/json" onChange={importBackup} aria-label="Choose a Kribwise comparisons backup" />
      </div>
      </details>}
      {message && <p role="status">{message}</p>}
      {comparisons.length > 0 && <div className="library-controls">
        <label>Search your comparisons
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try a place, area or question" />
        </label>
        <label>Decision status
          <select value={decisionFilter} onChange={(event) => setDecisionFilter(event.target.value as "all" | "open" | "decided")}>
            <option value="all">All</option>
            <option value="open">Open</option>
            <option value="decided">Decided</option>
          </select>
        </label>
        <label>Detail review
          <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value as typeof reviewFilter)}>
            <option value="all">All reviews</option>
            <option value="needs-review">Pending</option>
            <option value="reviewed">Reviewed</option>
          </select>
        </label>
      </div>}
      {comparisons.length > 0 && <div className="results-heading">
        <p role="status">Showing {visibleComparisons.length} of {comparisons.length}</p>
        {(search || decisionFilter !== "all" || reviewFilter !== "all") &&
          <button type="button" onClick={resetFilters}>Clear filters</button>}
      </div>}
      {comparisons.length > 0 && !visibleComparisons.length && <h2>No matching comparisons</h2>}
      <ul className="dashboard-list">
        {visibleComparisons.map((comparison) => (
          <li key={comparison.id} data-decided={!!comparison.decision}>
            <ShortlistStatus comparison={comparison} />
            <h2><Link href={`/my-comparisons/${comparison.id}`}>{comparison.title} →</Link></h2>
            <HomeRows options={comparison.options} decision={comparison.decision} />
            {comparison.decision?.note && <details className="saved-reason">
              <summary>Why I chose this home</summary>
              <p>{comparison.decision.note}</p>
            </details>}
            <div className="draft-actions">
              <Link className="open-shortlist" href={`/my-comparisons/${comparison.id}`}>Open comparison</Link>
              <Link href={`/my-comparisons/${comparison.id}/edit`}>Edit</Link>
              <details className="manage-shortlist" onToggle={e => {
                if (!e.currentTarget.open && confirmDelete === comparison.id) setConfirmDelete(null);
              }}>
                <summary>More</summary>
                <button type="button" disabled={library.busy} onClick={() => duplicate(comparison)}>Make a copy</button>
                {confirmDelete === comparison.id ? <>
                  <span>Remove this comparison?</span>
                  <button type="button" disabled={library.busy} onClick={() => remove(comparison.id)}>Yes, remove</button>
                  <button type="button" onClick={() => setConfirmDelete(null)}>Cancel</button>
                </> : <button type="button" onClick={() => setConfirmDelete(comparison.id)}>Remove</button>}
              </details>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
