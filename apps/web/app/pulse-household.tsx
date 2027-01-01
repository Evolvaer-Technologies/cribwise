"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { PulseIcon } from "./pulse-icon";
import { usePropertyWatching } from "./property-watching";

type PreviewProps = { account: string | null; home: string; pause: () => void };

export function PulseWatch({ account, home, pause }: PreviewProps) {
  const { watch, save, unwatch, error } = usePropertyWatching(account, home, home);
  return <>
    <button type="button" aria-pressed={!!watch} onClick={() => {
      pause();
      if (watch) unwatch();
      else save(home, null);
    }}><PulseIcon name={watch ? "added" : "bell"} label={watch ? "Unwatch · preview" : "Watch · preview"}/></button>
    {error && <span role="alert">{error}</span>}
  </>;
}

const households = ["Shared household", "Housemates"] as const;
const shares = z.array(z.object({
  household: z.enum(households),
  propertyKey: z.string(),
  statusId: z.string(),
  listingId: z.string(),
  createdAt: z.string(),
}));

export function PulseHousehold({ account, home, pause, statusId, expiresAt }: PreviewProps & {
  statusId: string;
  expiresAt: string;
}) {
  const key = "kw.pulse.group-shares.v1." + process.env.NODE_ENV + "." + account;
  const [rows, setRows] = useState<z.infer<typeof shares>>([]);
  const [error, setError] = useState("");
  const matches = (row: typeof rows[number]) => row.propertyKey === home && row.statusId === statusId;

  useEffect(() => {
    try {
      setRows(shares.parse(JSON.parse(sessionStorage.getItem(key) ?? "[]")));
    } catch {
      setError("Household preview unavailable.");
    }
  }, [key]);

  function toggle(household: typeof households[number]) {
    if (!(Date.parse(expiresAt) > Date.now())) {
      setError("This update has expired.");
      return;
    }
    try {
      const current = shares.parse(JSON.parse(sessionStorage.getItem(key) ?? "[]"));
      const next = current.filter(row => !(matches(row) && row.household === household));
      if (current.length === next.length) {
        next.push({ household, propertyKey: home, statusId, listingId: home, createdAt: new Date().toISOString() });
      }
      sessionStorage.setItem(key, JSON.stringify(next));
      setRows(next);
    } catch {
      setError("Could not update this preview. Reopen to retry.");
    }
  }

  return <details onToggle={event => { if (event.currentTarget.open) pause(); }}>
    <summary>Share with household · preview</summary>
    <p className="kw-caption">Only in this tab. Nobody receives a message.</p>
    {error ? <p role="alert">{error}</p> : <div className="pulse-direct" role="group" aria-label="Example households">
      {households.map(name => {
        const checked = rows.some(row => matches(row) && row.household === name);
        return <button type="button" key={name} aria-pressed={checked} onClick={() => toggle(name)}>
          {checked && <span aria-hidden="true">✓ </span>}{name}
        </button>;
      })}
    </div>}
  </details>;
}
