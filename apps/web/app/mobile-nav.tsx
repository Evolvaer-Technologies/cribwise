"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const destinations = [
  ["/", "Home", "M3 10 12 3l9 7v11h-7v-7h-4v7H3z"],
  ["/compare", "Compare", "M3 4h7v16H3zM14 4h7v16h-7z"],
  ["/community", "Community", "M5 4h14q2 0 2 2v10q0 2-2 2h-9l-6 4v-4q-1 0-1-2V6q0-2 2-2M8 9h8m-8 4h5"],
  ["/groups", "Group", "M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21v-2q0-4 7-4t7 4v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 5"],
  ["/notifications", "Alerts", "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"],
  // ["/account", "Account", "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"],
  // ["/pricing", "Plans", "M12 2v20m5-15H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H6"],
  // ["/saved", "Saved", "M6 3h12v18l-6-4-6 4z"],
];

export function MobileNav() {
  const path = usePathname();
  if (["/login", "/signup", "/auth/return", "/onboarding"].includes(path)) return null;
  return <nav className="mobile-nav" aria-label="Quick navigation">
    {destinations.map(([href, label, icon]) =>
      <Link key={href} href={href} aria-current={path === href && path !== "/groups" ? "page" : undefined}>
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
        {label}
      </Link>)}
  </nav>;
}
