"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

type Theme = "system" | "light" | "dark";

function currentTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return value === "light" || value === "dark" ? value : "system";
}

function subscribe(update: () => void) {
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const labels = { light: "Light", dark: "Dark", system: "System" };

function ThemeIcon({ mode }: { mode: Theme }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none"
      stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {mode === "light" && <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5" />
      </>}
      {mode === "dark" && <path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z" />}
      {mode === "system" && <>
        <rect x="2" y="4" width="20" height="13" rx="2" />
        <path d="M12 17v3m-4 0h8" />
      </>}
    </svg>
  );
}

export function ThemeSwitch() {
  const theme = useSyncExternalStore<Theme>(subscribe, currentTheme, () => "system");

  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function changeTheme(next: Theme) {
    close();
    if (next === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", next);
    try {
      if (next === "system") localStorage.removeItem("evolvaer-theme");
      else localStorage.setItem("evolvaer-theme", next);
    } catch {
      // The selected theme still works for this visit.
    }
  }

  return (
    <div className="theme-control" ref={root}
      onKeyDown={event => { if (open && event.key === "Escape") close(); }}>
      <button className="theme-trigger" ref={trigger} type="button" aria-expanded={open}
        aria-label={`Appearance, currently ${labels[theme]}`} title="Change appearance"
        onClick={() => setOpen(!open)}>
        <span className="theme-sun"><ThemeIcon mode="light" /></span>
        <span className="theme-moon"><ThemeIcon mode="dark" /></span>
      </button>
      {open && <div role="group" aria-label="Appearance" className="theme-options">
        {(["light", "dark", "system"] as const).map(mode =>
          <button key={mode} type="button" aria-pressed={theme === mode} onClick={() => changeTheme(mode)}>
            <ThemeIcon mode={mode} />{labels[mode]}
            {theme === mode && <span aria-hidden="true">✓</span>}
          </button>
        )}
      </div>}
    </div>
  );
}
