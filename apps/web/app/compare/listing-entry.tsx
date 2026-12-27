"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { describeHome } from "../../lib/kriby-home";
import { ListingMessage } from "../listing-message";
import type { House } from "../flat-demo";

export function ListingEntry({ onAdd, onClose }: { onAdd: (house: House) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<ReturnType<typeof describeHome>>();
  const [bills, setBills] = useState("");

  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog className="listing-entry" ref={dialog} aria-labelledby="add-heading" onClose={onClose}>
    <div className="listing-heading">
      <h2 id="add-heading">Add a listing</h2>
      <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
    </div>
    {!draft ? <>
      <p className="listing-prompt"><strong>✦ Kriby</strong> Tell me about the home. I’ll pick out the costs for you to check.</p>
      <ListingMessage text={text} setText={setText} onCheck={setDraft}
        onManual={() => setDraft(describeHome(""))} />
      <p>Just for this tab. To import a link or save a home, <Link href="/create">create a comparison</Link>.</p>
    </> : <>
      <p>Check your details before adding.</p>
      <form autoComplete="off" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const field = (key: string) => String(data.get(key) ?? "").trim();
        onAdd({
          origin: "demo", name: field("name"), area: field("area"), rent: Number(field("rent")),
          weeks: Number(field("weeks")), bills: Number(field("bills")),
          deposit: field("deposit") ? Number(field("deposit")) : null, commute: field("commute"),
        });
        dialog.current?.close();
      }}>
        <label>House name<input autoFocus name="name" required pattern=".*\S.*" maxLength={80}
          defaultValue={draft.name.length <= 80 ? draft.name : ""} /></label>
        <label>Contract weeks<input name="weeks" required type="number" inputMode="numeric" min="1" max="104"
          defaultValue={draft.contractWeeks} /></label>
        <label>Weekly rent per person (£)<input name="rent" required type="number" inputMode="decimal"
          min="0" step=".01" max="100000" defaultValue={draft.weeklyRent} /></label>
        <div>
          <label>Weekly bills per person (£)<input name="bills" required type="number" inputMode="decimal"
            min="0" step=".01" max="100000" value={bills} onChange={e => setBills(e.target.value)} /></label>
          <button type="button" className="included-bills" aria-pressed={bills === "0"}
            onClick={() => setBills(bills === "0" ? "" : "0")}>Bills included</button>
        </div>
        <details className="extra-listing" open={!!draft.deposit}>
          <summary>Area, deposit & journey</summary>
          <label>Area<input name="area" maxLength={80} /></label>
          <label>Deposit (£, optional)<input name="deposit" type="number" inputMode="decimal" min="0"
            max="100000" step=".01" defaultValue={draft.deposit} /></label>
          <label>Commute (optional)<input name="commute" maxLength={60} placeholder="15 min walk" /></label>
        </details>
        <div className="compare-actions"><button className="cw-pill blue">Add house</button>
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button></div>
      </form>
    </>}
  </dialog>;
}
