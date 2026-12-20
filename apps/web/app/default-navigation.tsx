"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// These routes own their layout, even before their streamed content arrives.
export function DefaultNavigation({ children }: { children: ReactNode }) {
  const path = usePathname();
  return path === "/" || path === "/login" || path === "/signup" ? null : children;
}
