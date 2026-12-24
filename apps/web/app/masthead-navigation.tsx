"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PrimaryLinks } from "./primary-links";
import { ThemeSwitch } from "./theme-switch";

export function MastheadNavigation() {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) return;
        function dismiss(event: PointerEvent | FocusEvent) {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        }
        function escape(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setOpen(false);
                trigger.current?.focus();
            }
        }
        document.addEventListener("pointerdown", dismiss);
        document.addEventListener("focusin", dismiss);
        document.addEventListener("keydown", escape);
        return () => {
            document.removeEventListener("pointerdown", dismiss);
            document.removeEventListener("focusin", dismiss);
            document.removeEventListener("keydown", escape);
        };
    }, [open]);

    return <header className="shell masthead masthead-menu" ref={root}>
        <Link className="wordmark" href="/">
            <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
                <rect width="36" height="36" rx="11" fill="var(--brand)" />
                <path d="M7 26V15l7-6 7 6v11H7Zm8 0V15l7-6 7 6v11H15Z" fill="none" stroke="var(--on-brand)" strokeWidth="2" strokeLinejoin="round" />
            </svg>
            Kribwise
        </Link>
        <button
            className="masthead-menu-trigger"
            ref={trigger}
            type="button"
            aria-label="Main menu"
            aria-controls="masthead-nav"
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
        >
            <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
                <path d={open ? "M5 5L19 19M19 5L5 19" : "M3 5H21M3 12H21M3 19H21"}
                    fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
        </button>
        <nav id="masthead-nav" className="masthead-dropdown" aria-label="Main navigation" onClick={() => setOpen(false)}>
            <Link href="/how-it-works">How it works</Link>
            <PrimaryLinks />
            <Link href="/register">My areas</Link>
            <Link href="/saved">Saved</Link>
            <Link href="/my-comparisons">My comparisons</Link>
        </nav>
        <ThemeSwitch />
    </header>;
}
