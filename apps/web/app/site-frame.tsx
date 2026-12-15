"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ThemeSwitch } from "./theme-switch";

function Brand() {
  return <Link className="cw-brand" href="/">Cribwise</Link>;
}

export function SiteHeader({ active }: { active?: "houses" | "compare" | "group" | "budget" | "community" }) {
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
        <Link href="/houses" aria-current={active === "houses" ? "page" : undefined}>Houses</Link><Link href="/compare" aria-current={active === "compare" ? "page" : undefined}>Compare</Link>
        <Link href="/groups" aria-current={active === "group" ? "page" : undefined}>My group</Link><Link href="/budget" aria-current={active === "budget" ? "page" : undefined}>Budget</Link>
        <Link href="/community" aria-current={active === "community" ? "page" : undefined}>Community</Link>
      <Link className="cw-mobile-login" href="/login">Log in</Link>
      </nav>
      <ThemeSwitch />
      <Link href="/login">Log in</Link><Link className="cw-pill dark" href="/signup">Join free</Link>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer><div className="cw-wrap"><div><Brand /><p>Made for students.</p></div>
      <Link href="/onboarding">Preferences</Link><Link href="/how-it-works">How it works</Link><Link href="/my-comparisons">My comparisons</Link><Link href="/saved">Saved</Link>
    </div></footer>
  );
}
