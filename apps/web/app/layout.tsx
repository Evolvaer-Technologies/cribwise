import { homesEnabled } from "../lib/server/homes";
import { SiteKriby } from "./kriby";
import { MobileNav } from "./mobile-nav";
import { ExperiencePage, ExperienceProvider } from "./account/experience";
import { SessionProvider } from "./account-session";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MastheadNavigation } from "./masthead-navigation";
import "@fontsource/poppins/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@evolvaer/design-tokens";
import "./styles.css";
import "./type.css";
import "./intelligence/base.css";
import "./landing.css";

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
        <SessionProvider>
          <ExperienceProvider>
            <MastheadNavigation />
            <main className="shell" id="main" tabIndex={-1}><ExperiencePage passports={homesEnabled()}>{children}</ExperiencePage></main>
            <MobileNav />
            <SiteKriby />
          </ExperienceProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
