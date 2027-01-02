"use client";

import { usePathname } from "next/navigation";
import type { Destination } from "./primary-links";
import { SiteHeader } from "./site-frame";

export function MastheadNavigation() {
  const path = usePathname();
  let active: Destination | undefined;
  if (path === "/") active = "home";
  else if (path === "/houses" || path.startsWith("/houses/") || path === "/examples") active = "houses";
  else if (path === "/viewings" || path === "/messages") active = "viewings";
  else if (path === "/pulse") active = "pulse";
  else if (path === "/compare" || path.startsWith("/c/") || path === "/create") active = "compare";
  else if (path === "/community" || path.startsWith("/community/")) active = "community";
  else if (path === "/budget") active = "budget";
  else if (path === "/groups") active = "group";
  else if (path === "/how-it-works") active = "guide";
  else if (path === "/saved") active = "saved";
  else if (path.startsWith("/my-comparisons")) active = "comparisons";
  else if (path === "/my-home") active = "living";
  else if (path.startsWith("/profile") || path === "/relocation") active = "account";
  else if (path === "/notifications") active = "notifications";
  else if (path === "/pricing") active = "pricing";

  return <SiteHeader active={active} />;
}
