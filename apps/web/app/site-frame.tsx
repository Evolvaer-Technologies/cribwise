"use client";

import { useExperience } from "./account/role";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAccount } from "./account-session";
import { supabase } from "../lib/supabase-browser";
import { PrimaryLinks, type Destination } from "./primary-links";
import { ThemeSwitch } from "./theme-switch";
import { useInboxUnread } from "./viewings/preview";

function Brand() {
  return <Link className="cw-brand" href="/" aria-label="Kribwise home">
    <img src="/kribwise-logo.png" alt="" width="40" height="40" />
    <span>Kribwise</span>
  </Link>;
}

export function SiteHeader({ active }: { active?: Destination }) {
  const { profile } = useAccount();
  const unread = useInboxUnread();
  const count = profile?.userId ? unread : 0;
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signOut() {
    if (!supabase || signingOut) return;
    setSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      window.location.assign("/");
    } catch {
      setFailed(true);
      setSigningOut(false);
    }
  }
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !toggle.current?.contains(target) && !navigation.current?.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [open]);

  return (
    <header className="cw-wrap cw-header" onKeyDown={event => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
      <Brand />
      <button className="cw-menu" ref={toggle} aria-label="Menu" aria-controls="cw-nav"
        aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path d={open ? "M5 5L19 19M19 5L5 19" : "M3 5H21M3 12H21M3 19H21"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <nav ref={navigation} id="cw-nav" aria-label="Main navigation" onClick={event => {
        if (event.target instanceof Element && event.target.closest("a, button")) setOpen(false);
      }}>
        <PrimaryLinks active={active} signedIn={!!profile?.userId} />
        {profile?.userId
          ? <button className="cw-mobile-login" disabled={signingOut} onClick={signOut}>Log out</button>
          : <Link className="cw-mobile-login" href="/login">Log in</Link>}
      </nav>
      <Link className={`cw-messages${profile?.userId ? "" : " cw-messages-guest"}`} href="/messages"
        aria-label={"Messages" + (count ? ` · ${count} unread` : "")} aria-current={active === "viewings" ? "page" : undefined}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M3 4h18v13H9l-6 4zM7 9h10M7 13h6"/>
        </svg>
        <span>Messages</span>
        {count > 0 && <b className="inbox-count" aria-hidden="true">{count > 99 ? "99+" : count}</b>}
      </Link>
      <ThemeSwitch />
      {profile?.userId ? <>
        <button className="cw-desktop-logout" disabled={signingOut} onClick={signOut}>Log out</button>
      </> : <><Link href="/login">Log in</Link><Link className="cw-pill dark" href="/signup">Join free</Link></>}
      {failed && <span role="alert">Couldn’t log out. Please retry.</span>}
    </header>
  );
}

export function SiteFooter() {
  const renter = useExperience() === "renter";
  const { profile } = useAccount();
  return (
    <footer><div className="cw-wrap"><div><Brand /><p>Home, figured out.</p></div>
      <Link href="/how-it-works">How it works</Link>
      {profile?.userId && <>
        <Link href="/profile">Preferences</Link>
        {renter && <><Link href="/my-comparisons">My comparisons</Link><Link href="/saved">Saved</Link></>}
      </>}
      <Link href="/privacy">Privacy policy</Link>
      <Link href="/terms">Terms of service</Link>
    </div></footer>
  );
}
