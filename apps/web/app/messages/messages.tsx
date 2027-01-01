"use client";

import Link from "next/link";
import { useAccount } from "../account-session";
import { ViewingInbox } from "../viewings/inbox";
import { previewEnabled } from "../viewings/model";

export function Messages() {
  const { profile } = useAccount();
  if (!profile) return <p role="status">Checking account…</p>;
  if (profile.userId && previewEnabled) return <ViewingInbox messagesFirst />;
  return <div className="cw-wrap viewing-inbox">
    <header className="view-banner">
      <h1>Messages</h1>
      {profile.userId ? <>
        <p>Messaging and viewing requests are unavailable.</p>
        <Link href="/houses">Browse homes →</Link>
      </> : <>
        <p>Log in to access your conversations and viewings.</p>
        <Link href="/login">Log in</Link>
      </>}
    </header>
  </div>;
}
