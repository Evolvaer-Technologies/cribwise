"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "../../../lib/supabase-browser";
import "../notifications.css";

export default function UnsubscribePage() {
  const [message, setMessage] = useState(
    "Confirm below to turn off email notifications. In-app notifications will remain available.",
  );
  const [busy, setBusy] = useState(false);

  async function unsubscribe() {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    if (!supabase || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
      setMessage("This unsubscribe link is invalid or unavailable.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("unsubscribe_cribwise_email", { p_token: token });
    setBusy(false);
    setMessage(error
      ? "We couldn’t update email preferences. Please use the notification settings page."
      : "Email notifications have been turned off. In-app notifications are unchanged.");
  }

  return <div className="landing cw-home">
    <section className="cw-wrap notification-page" aria-labelledby="unsubscribe-heading">
      <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
        <circle cx="32" cy="32" r="32" fill="#304ffe" />
        <rect x="12" y="18" width="40" height="28" rx="5" fill="#ffda51" />
        <path d="m14 21 18 13 18-13" fill="none" stroke="#12121b" strokeWidth="3" />
      </svg>
      <p className="cw-kicker">Email preferences</p>
      <h1 id="unsubscribe-heading">Unsubscribe</h1>
      <p role="status">{message}</p>
      <button className="cw-pill blue" type="button" disabled={busy} onClick={() => void unsubscribe()}>
        {busy ? "Updating…" : "Turn off email notifications"}
      </button>
      <Link href="/notifications">Manage notification settings</Link>
    </section>
  </div>;
}
