"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useAccount } from "./account-session";
import { supabase } from "../lib/supabase-browser";
import { ThemeSwitch } from "./theme-switch";

function Brand() {
  return <Link className="cw-brand" href="/">Kribwise</Link>;
}

export function SiteHeader({ active }: { active?: "houses" | "compare" | "group" | "budget" | "community" }) {
  const { profile } = useAccount();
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
      <nav id="cw-nav" aria-label="Main navigation" onClick={() => setOpen(false)}>
        <Link href="/compare" aria-current={active === "compare" ? "page" : undefined}>Compare</Link>
        <Link href="/community" aria-current={active === "community" ? "page" : undefined}>Community</Link>
        <Link href="/groups" aria-current={active === "group" ? "page" : undefined}>Demo group</Link>
        <Link href="/groups?private=1">Private groups</Link>
        <Link href="/budget" aria-current={active === "budget" ? "page" : undefined}>Budget</Link>
        <Link href="/houses" aria-current={active === "houses" ? "page" : undefined}>Houses</Link>
        {profile?.userId
          ? <button className="cw-mobile-login" disabled={signingOut} onClick={signOut}>Log out</button>
          : <Link className="cw-mobile-login" href="/login">Log in</Link>}
      </nav>
      <ThemeSwitch />
      {profile?.userId ? <>
        <button className="cw-desktop-logout" disabled={signingOut} onClick={signOut}>Log out</button>
        <Link className="cw-pill dark" href="/profile">Profile</Link>
      </> : <><Link href="/login">Log in</Link><Link className="cw-pill dark" href="/signup">Join free</Link></>}
      {failed && <span role="alert">Couldn’t log out. Please retry.</span>}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer><div className="cw-wrap"><div><Brand /><p>Home, figured out.</p></div>
      <Link href="/profile">Preferences</Link><Link href="/how-it-works">How it works</Link><Link href="/my-comparisons">My comparisons</Link><Link href="/saved">Saved</Link>
      <Link href="/privacy">Privacy policy</Link>
      <Link href="/terms">Terms of service</Link>
    </div></footer>
  );
}
