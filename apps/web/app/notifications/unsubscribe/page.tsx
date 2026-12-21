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

  return <section className="notification-page">
    <p className="notification-kicker">Email preferences</p>
    <h1>Unsubscribe</h1>
    <p role="status">{message}</p>
    <button className="button" type="button" disabled={busy} onClick={() => void unsubscribe()}>
      {busy ? "Updating…" : "Turn off email notifications"}
    </button>
    <Link href="/notifications">Manage notification settings</Link>
  </section>;
}
