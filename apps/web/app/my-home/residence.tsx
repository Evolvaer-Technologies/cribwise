"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { privateTenancy, type PrivateResidence } from "@evolvaer/contracts";
import { supabase } from "@/lib/supabase-browser";

const calendar = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function TenancyTimeline({ home }: { home: PrivateResidence }) {
  if (home.role !== "owner" || !home.tenancy) return null;
  const { start, renewal, end } = home.tenancy;
  const milestones = [
    ["Start", start],
    ...(renewal ? [["Renewal date", renewal]] : []),
    ["End", end],
  ];
  return <ol className="tenancy-track" aria-label="Saved tenancy dates">
    {milestones.map(([label, day]) => <li key={label}>
      <span>{label}</span>
      {day ? <time dateTime={day}>{calendar.format(new Date(day))}</time> : <strong>Open-ended</strong>}
    </li>)}
  </ol>;
}

export function TenancyForm({ listing, home, saved }: {
  listing?: { id: string; name: string }; home?: PrivateResidence; saved: (id: string) => void;
}) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const optional = useRef<HTMLDetailsElement>(null);
  return <form className="tenancy-form" onSubmit={async e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    if (!home && !name) return setNotice("Enter a household name.");
    const parsed = privateTenancy.safeParse({ start: data.get("start"), end: data.get("end") || null,
      renewal: data.get("renewal") || null });
    if (!parsed.success) {
      if (optional.current) optional.current.open = true;
      return setNotice("The end must be on or after the start. Keep renewal within those dates.");
    }
    if (!supabase) return setNotice("Sign in to save your home.");
    setBusy(true);
    setNotice("");
    const dates = { p_start: parsed.data.start, p_end: parsed.data.end, p_renewal: parsed.data.renewal };
    try {
      const result = home ? await supabase.rpc("update_cribwise_tenancy", { ...dates, p_home: home.id })
        : await supabase.rpc("create_cribwise_residence", {
          ...dates, p_name: name, p_listing: listing?.id ?? null,
        });
      if (result.error) return setNotice("Could not save. Check your dates and access, then try again.");
      setNotice("Saved privately.");
      saved(home?.id ?? result.data);
    } catch {
      setNotice("Save unconfirmed. Check My Home before trying again.");
    } finally {
      setBusy(false);
    }
  }}>
    <fieldset disabled={busy}>
      {!home && <label>Household name <input name="name" required maxLength={100} placeholder="e.g. Maple House" defaultValue={listing?.name} /></label>}
      <label>Start date <input name="start" type="date" min="1900-01-01" max="2200-12-31" required defaultValue={home?.tenancy?.start} /></label>
      <details ref={optional} open={!!(home?.tenancy?.end || home?.tenancy?.renewal)}>
        <summary>End and renewal dates (optional)</summary>
        <label>End date (optional) <input name="end" type="date" min="1900-01-01" max="2200-12-31" defaultValue={home?.tenancy?.end ?? ""} /></label>
        <label>Renewal date (optional) <input name="renewal" type="date" min="1900-01-01" max="2200-12-31" defaultValue={home?.tenancy?.renewal ?? ""} /></label>
      </details>
      <p>{!home && "Members see the household name. "}Only you can see tenancy dates.</p>
      <button>{busy ? "Saving…" : home ? "Save dates" : "Create private home"}</button>
    </fieldset>
    <p role="status">{notice}</p>
  </form>;
}

export function MoveIn({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="cw-pill" onClick={() => dialog.current?.showModal()}>Set up My Home</button>
    <dialog className="living" aria-label="Create a private home" ref={dialog}>
      <h2>Move into {name}</h2>
      <p>This creates a private workspace. Nothing is published on the listing.</p>
      <TenancyForm listing={{ id, name }} saved={() => { dialog.current?.close(); router.push("/my-home"); }} />
      <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
    </dialog>
  </>;
}
