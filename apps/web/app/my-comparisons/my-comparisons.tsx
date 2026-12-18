"use client";

import { useLibrary } from "../library";

import { useRef, useState, type ChangeEvent } from "react";
import { ComparisonTable } from "./comparison-table";
import Link from "next/link";
import { privateInput } from "../../lib/data-origin";
import { normalizeLocalComparisons, optionSide, type LocalComparison } from "../../lib/local-comparisons";

export function MyComparisons() {
  const library = useLibrary();
  const { comparisons, ready, signedIn } = library;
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
  const visibleComparisons = comparisons.filter((comparison) => {
    if (decisionFilter === "open" && comparison.decision) return false;
    if (decisionFilter === "decided" && !comparison.decision) return false;
    const reviewed = comparison.options.filter((option) => option.reviewedByUser).length;
    if (reviewFilter === "needs-review" && reviewed === comparison.options.length) return false;
    if (reviewFilter === "reviewed" && reviewed !== comparison.options.length) return false;
    return !search || [comparison.title, ...comparison.options.flatMap((option) => [option.name, option.area])]
      .some((value) => value.toLocaleLowerCase("en-GB").includes(search));
  });
  const decidedCount = comparisons.filter((comparison) => comparison.decision).length;

  const needsReview = comparisons.filter(item => item.options.some(option => !option.reviewedByUser)).length;

  function resetFilters() {
    setQuery("");
    setDecisionFilter("all");
    setReviewFilter("all");
  }

  return (
    <section className="content dashboard">
      <header className="dashboard-heading">
        <div>
          <p className="eyebrow">{signedIn ? "Private to your account" : "Guest session"}</p>
          <h1>My comparisons</h1>
        </div>
        <Link className="button" href="/create">{library.work.draft ? "Resume comparison" : "+ New comparison"}</Link>
      </header>
      {ready && !signedIn && <p>Closing or refreshing this tab clears completed guest comparisons. Only signed-in users can save or export comparisons. <Link href="/login">Log in</Link> or <Link href="/signup">create an account</Link> before starting.</p>}
      {!ready && !library.failed && <p role="status">Loading comparisons…</p>}
      {ready && comparisons.length === 0 && <div className="welcome">
        <h2>Start with two or more places</h2>
        <p>Paste the listing links or type in the names. Add rent, bills and journey times to compare the homes.</p>
        <Link href="/c/demo">See a worked example →</Link>
      </div>}
      {comparisons.length > 0 && <div className="dashboard-counts" aria-label="Quick filters">
        {([
          ["All comparisons", comparisons.length, "all", "all"],
          ["Still deciding", comparisons.length - decidedCount, "open", "all"],
          ["Needs review", needsReview, "all", "needs-review"],
          ["Decided", decidedCount, "decided", "all"],
        ] as const).map(([label, count, decision, review]) => (
          <button key={label} type="button"
            aria-pressed={!search && decisionFilter === decision && reviewFilter === review}
            onClick={() => { setQuery(""); setDecisionFilter(decision); setReviewFilter(review); }}>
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
            <option value="all">All comparisons</option>
            <option value="open">Decision open</option>
            <option value="decided">Decided</option>
          </select>
        </label>
        <label>Detail review
          <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value as typeof reviewFilter)}>
            <option value="all">All reviews</option>
            <option value="needs-review">Needs review</option>
            <option value="reviewed">All places reviewed</option>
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
          <li key={comparison.id}>
            <div className="draft-status">
              <span>{comparison.decision ? `Chosen · ${comparison.options.find((_, i) => optionSide(i) === comparison.decision?.side)?.name}` : "Still deciding"}</span>
              <span>{comparison.options.filter(option => option.reviewedByUser).length} of {comparison.options.length} reviewed</span>
            </div>
            <h2><Link href={`/my-comparisons/${comparison.id}`}>{comparison.title} →</Link></h2>
            <ComparisonTable comparison={comparison} compact />
            <div className="draft-actions">
              <Link href={`/my-comparisons/${comparison.id}/edit`}>Edit</Link>
              <button type="button" onClick={() => duplicate(comparison)}>Make a copy</button>
              {confirmDelete === comparison.id ? <>
                <span>Remove this comparison?</span>
                <button type="button" onClick={() => remove(comparison.id)}>Yes, remove</button>
                <button type="button" onClick={() => setConfirmDelete(null)}>Cancel</button>
              </> : <button type="button" onClick={() => setConfirmDelete(comparison.id)}>Remove</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
