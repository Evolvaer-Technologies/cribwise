import { FlatDemoProvider } from "./flat-demo";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeSwitch } from "./theme-switch";
import "@fontsource/poppins/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@evolvaer/design-tokens";
import "./styles.css";
import "./type.css";

export const metadata: Metadata = {
  applicationName: "Kribwise",
  title: { default: "Kribwise", template: "%s | Kribwise" },
  description: "Compare student homes side by side.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `
          try {
            const theme = localStorage.getItem("evolvaer-theme");
            if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
          } catch {}
        ` }} />
      </head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="shell masthead">
          <Link className="wordmark" href="/">
            <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
              <rect width="36" height="36" rx="11" fill="var(--brand)" />
              <path d="M7 26V15l7-6 7 6v11H7Zm8 0V15l7-6 7 6v11H15Z" fill="none" stroke="var(--on-brand)" strokeWidth="2" strokeLinejoin="round" />
            </svg>
            Kribwise</Link>
          <nav aria-label="Main navigation">
            <Link href="/how-it-works">How it works</Link>
            <Link href="/register">My areas</Link>
            <Link href="/saved">Saved</Link>
            <Link href="/my-comparisons">My comparisons</Link>
            <Link href="/groups?private=1">Groups</Link>
            <Link href="/community">Community</Link>
          </nav>
          <ThemeSwitch />
        </header>
        <main className="shell" id="main" tabIndex={-1}><FlatDemoProvider>{children}</FlatDemoProvider></main>
        <footer className="shell footer">Kribwise by Evolvaer</footer>
      </body>
    </html>
  );
}
