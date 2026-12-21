"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { privateTenancy, type PrivateResidence } from "@evolvaer/contracts";
import { supabase } from "@/lib/supabase-browser";

export function TenancyForm({ listing, home, saved }: {
  listing?: { id: string; name: string }; home?: PrivateResidence; saved: (id: string) => void;
}) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  return <form onSubmit={async e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const parsed = privateTenancy.safeParse({ start: data.get("start"), end: data.get("end") || null,
      renewal: data.get("renewal") || null });
    if (!parsed.success) return setNotice("Check the start, end and renewal dates.");
    if (!supabase) return setNotice("Sign in to save your home.");
    setBusy(true);
    const dates = { p_start: parsed.data.start, p_end: parsed.data.end, p_renewal: parsed.data.renewal };
    const result = home ? await supabase.rpc("update_cribwise_tenancy", { ...dates, p_home: home.id })
      : await supabase.rpc("create_cribwise_residence", {
        ...dates, p_name: String(data.get("name")), p_listing: listing?.id ?? null,
      });
    setBusy(false);
    if (result.error) return setNotice("Could not save. Check whether this listing is already in My Home.");
    setNotice("Saved privately.");
    saved(home?.id ?? result.data);
  }}>
    {!home && <label>Household name <input name="name" required maxLength={100} defaultValue={listing?.name} /></label>}
    <p>Only invited members see the household name. Your tenancy dates stay private.</p>
    <label>Start date <input name="start" type="date" required defaultValue={home?.tenancy?.start} /></label>
    <label>End date (optional) <input name="end" type="date" defaultValue={home?.tenancy?.end ?? ""} /></label>
    <label>Renewal date (optional) <input name="renewal" type="date" defaultValue={home?.tenancy?.renewal ?? ""} /></label>
    <button disabled={busy}>{home ? "Save dates" : "Create private home"}</button>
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
