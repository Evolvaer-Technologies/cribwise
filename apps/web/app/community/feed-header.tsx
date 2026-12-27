import Link from "next/link";
import type { ReactNode } from "react";

export function FeedHeader({ scoped, context, children }: {
  scoped?: boolean;
  context: string;
  children?: ReactNode;
}) {
  const Heading = scoped ? "h2" : "h1";
  return (
    <div className="timeline-title">
      <Heading>
        <svg aria-hidden="true" width="38" height="38" viewBox="0 0 40 40">
          <path fill="#FFDA51" d="M26 15a12 12 0 0 1 11 17l1 6-7-2a12 12 0 1 1-5-21Z" />
          <path fill="#304FFE" d="M16 2a14 14 0 1 1-6 27l-9 2 2-8A14 14 0 0 1 16 2Z" />
          <path stroke="white" strokeWidth="3" strokeLinecap="round" d="M10 14h12m-12 5h7" />
        </svg>
        {scoped ? "Discussions" : "Community"}
      </Heading>
      <Link className="discover-link" aria-label="Discover communities" href="/community/discover">
        Discover<span className="discover-label"> communities</span> <span aria-hidden="true">↗</span>
      </Link>
      <small>{context}</small>
      {children}
    </div>
  );
}
