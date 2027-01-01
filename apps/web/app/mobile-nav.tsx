"use client";

import { previewEnabled as viewingPreview } from "./viewings/model";
import { pulseDiscoveryEnabled } from "./pulse-flags";
import { useExperience } from "./account/role";
import { useInboxUnread } from "./viewings/preview";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useAccount } from "./account-session";

const links = {
  pulse: ["/pulse", "Pulse", "M2 12h5l3-9 4 18 3-9h5"],
  homes: ["/houses", "Homes", "M3 21V6l10-3v18M13 9h8v12H2M7 9h2m-2 4h2m8 0h1M7 21v-4h2v4"],
  home: ["/", "Home", "M3 10 12 3l9 7v11h-7v-7h-4v7H3z"],
  compare: ["/compare", "Compare", "M3 4h7v16H3zM14 4h7v16h-7z"],
  community: ["/community", "Community", "M5 4h14q2 0 2 2v10q0 2-2 2h-9l-6 4v-4q-1 0-1-2V6q0-2 2-2M8 9h8m-8 4h5"],
  budget: ["/budget", "Budget", "M4 5h14v4M4 5a2 2 0 0 0 0 4h17v12H4a2 2 0 0 1-2-2V7m19 6h-6v4h6"],
  living: ["/my-home", "My Home", "M3 10 12 3l9 7v11H3zM9 21v-8h6v8"],
  inbox: ["/viewings", "Inbox", "M3 5h18v14H3zM3 6l9 7 9-7"],
  alerts: ["/notifications", "Alerts", "M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20h4"],
  profile: ["/profile", "Profile", "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0"],
} as const;

export function MobileNav() {
  const path = usePathname();
  const { profile } = useAccount();
  const { home, homes, compare, community, budget, living } = links;
  const role = useExperience();
  const count = useInboxUnread();
  const badge = count > 0 && <b className="inbox-count" aria-hidden="true">{count>99 ? "99+" : count}</b>;
  const personal = process.env.NEXT_PUBLIC_LIVING_ENABLED === "true" ? living : budget;
  const destinations = profile?.userId && role !== "renter"
    ? [home, homes, pulseDiscoveryEnabled ? links.pulse : community, viewingPreview ? links.inbox : links.alerts, links.profile]
    : profile?.userId
    ? [homes, ...(pulseDiscoveryEnabled ? [links.pulse, compare, community] : [compare, community, personal]), viewingPreview ? links.inbox : links.profile]
    : [home, homes, ...(pulseDiscoveryEnabled ? [links.pulse, compare, community] : [compare, community, budget])];
  if (["/login", "/signup", "/auth/return", "/onboarding"].includes(path)) return null;
  return <nav className="mobile-nav" aria-label="Quick navigation">
    {destinations.map(([href, label, icon]) =>
      <Link key={href} href={href} aria-label={href === "/viewings" ? "Inbox · Messages & viewings preview" + (count ? " · "+count+" unread" : "") : undefined} aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}>
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
        <span>{label}</span>{href==="/viewings" && badge}
      </Link>)}
  </nav>;
}
