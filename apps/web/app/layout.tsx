import { DefaultNavigation } from "./default-navigation";
import { MobileNav } from "./mobile-nav";
import { SessionProvider } from "./account-session";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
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
          <MastheadNavigation />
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
