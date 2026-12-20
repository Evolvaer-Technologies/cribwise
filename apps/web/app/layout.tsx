import { DefaultNavigation } from "./default-navigation";
import { PrimaryLinks } from "./primary-links";
import { MobileNav } from "./mobile-nav";
import { SessionProvider } from "./account-session";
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
import "./intelligence/base.css";

export const metadata: Metadata = {
  applicationName: "Kribwise",
  title: { default: "Kribwise", template: "%s | Kribwise" },
  description: "Compare rental homes side by side.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <DefaultNavigation>
          <header className="shell masthead">
            <Link className="wordmark" href="/">
              <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
                <rect width="36" height="36" rx="11" fill="var(--brand)" />
                <path d="M7 26V15l7-6 7 6v11H7Zm8 0V15l7-6 7 6v11H15Z" fill="none" stroke="var(--on-brand)" strokeWidth="2" strokeLinejoin="round" />
              </svg>
              Kribwise</Link>
            <nav aria-label="Main navigation">
              <Link href="/how-it-works">How it works</Link>
              <PrimaryLinks />
              <Link href="/register">My areas</Link>
              <Link href="/saved">Saved</Link>
              <Link href="/my-comparisons">My comparisons</Link>
            </nav>
            <ThemeSwitch />
          </header>
        </DefaultNavigation>
        <main className="shell" id="main" tabIndex={-1}><SessionProvider>{children}</SessionProvider></main>
        <DefaultNavigation>
          <footer className="shell footer">Kribwise by Evolvaer · <Link href="/privacy">Privacy policy</Link> · <Link href="/terms">Terms of service</Link></footer>
        </DefaultNavigation>
        <MobileNav />
      </body>
    </html>
  );
}
