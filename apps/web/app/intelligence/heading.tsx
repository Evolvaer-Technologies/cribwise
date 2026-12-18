import type { ReactNode } from "react";

export type Level = 2 | 3 | 4 | 5 | 6;

export function Heading({ level, children }: { level: Level; children: ReactNode }) {
  const Tag = `h${level}` as const;
  return <Tag className="kw-heading">{children}</Tag>;
}
