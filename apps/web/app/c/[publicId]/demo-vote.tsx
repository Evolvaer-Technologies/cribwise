"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { illustrativeCounts } from "../../../lib/sample-poll";

const reasons = [
  ["PRICE", "Price"],
  ["COMMUTE", "Commute"],
  ["LOCATION", "Location"],
  ["ROOM", "Room"],
  ["BILLS", "Bills"],
  ["AMENITIES", "Amenities"],
  ["LIFESTYLE", "Lifestyle"],
  ["OTHER", "Other"],
] as const;

type Vote = { side: "A" | "B"; reason: string; comment?: string };

export function DemoVote({ publicId, names }: { publicId: string; names: Record<"A" | "B", string> }) {

  const [side, setSide] = useState<"A" | "B" | "">("");
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [vote, setVote] = useState<Vote | null>(null);
  const [editing, setEditing] = useState(false);

  const [sampleA, sampleB] = illustrativeCounts(publicId);
  const countA = sampleA + (vote?.side === "A" ? 1 : 0);
  const countB = sampleB + (vote?.side === "B" ? 1 : 0);
  const total = countA + countB;
  const percentA = Math.round((countA / total) * 100);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!side || !reasons.some(([value]) => value === reason)) return;
    const choice = { side, reason, comment: comment.trim().slice(0, 500) };
    setVote(choice);
    setEditing(false);
  }

  return (
    <section id="vote" className="vote-panel" aria-labelledby="vote-title">
      <div>
      <h2 id="vote-title">Cast your vote</h2>
      {vote && !editing ? (
        <>
          <div className="vote-confirmation" role="status">
            <strong>You chose {names[vote.side]}</strong>
            <p>Reason: {reasons.find(([value]) => value === vote.reason)?.[1] ?? "Other"}</p>
            {vote.comment && <blockquote className="vote-comment">{vote.comment}</blockquote>}
            <small>This sample vote is temporary.</small>
          </div>
          <button className="vote-edit" type="button" onClick={() => {
            setSide(vote.side);
            setReason(vote.reason);
            setComment(vote.comment ?? "");
            setEditing(true);
          }}>Change my choice or comment</button>
        </>
      ) : (
        <form onSubmit={submit}>
          <fieldset>
            <legend>Choose an option</legend>
            <div className="vote-options">
              {(["A", "B"] as const).map((value) => (
                <label key={value}><input type="radio" name={`side-${publicId}`} value={value} checked={side === value} onChange={() => setSide(value)} required /> {value} · {names[value]}</label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>What matters most?</legend>
            <div className="sample-reasons">
              {reasons.map(([value, label]) => <label key={value}>
                <input type="radio" name="sample-reason" value={value} required
                  checked={reason === value} onChange={() => setReason(value)} />
                {label}
              </label>)}
            </div>
          </fieldset>
          <label className="vote-reason">Add a comment <span className="optional">(optional)</span>
            <textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={500} rows={2} placeholder="What stood out to you about this option?" />
            <span className="character-count">{comment.length}/500 characters</span>
          </label>
          <div className="vote-form-actions">
            <button className="button" type="submit">{editing ? "Update my choice" : "Record my choice"}</button>
            {editing && <button type="button" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
          <p className="vote-note">Sample interaction. Your vote lasts only on this page.</p>
        </form>
      )}
      </div>
      <div className="poll-results" aria-label="Illustrative poll results">
        <h3>Sample results</h3>
        <p>{sampleA + sampleB} fictional votes{vote ? " plus your choice" : ""}.</p>
        {(["A", "B"] as const).map((option) => {
          const percentage = option === "A" ? percentA : 100 - percentA;
          const count = option === "A" ? countA : countB;
          return (
            <div className="result-row" key={option}>
              <div className="result-label"><span>{names[option]} · {count} votes</span><strong>{percentage}%</strong></div>
              <div className="result-track" role="meter" aria-label={`Option ${option}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}><span style={{ width: `${percentage}%` }} /></div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
