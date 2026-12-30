"use client";

import type { ReactNode } from "react";

export function RelatedStrip({ children }: { children: ReactNode }) {
  return <div onFocus={event => {
    if (event.target.matches(":focus-visible")) {
      event.target.scrollIntoView({ inline: "nearest", block: "nearest" });
    }
  }}>{children}</div>;
}
