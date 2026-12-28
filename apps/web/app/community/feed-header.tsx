import { Icon } from "./post-media";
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
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        <span>Discover<span className="discover-label"> communities</span></span>
      </Link>
      <small>{context}</small>
      {children && <div className="community-links">{children}</div>}
    </div>
  );
}

export function FeedSearch({ search, onSearch, topic, onTopic, topics }: {
  search: string;
  onSearch: (value: string) => void;
  topic: string;
  onTopic: (value: string) => void;
  topics: readonly string[];
}) {
  return <div className="feed-search">
    <label>
      <Icon name="Search" />
      <input type="search" aria-label="Search posts" placeholder="Search posts" maxLength={100}
        value={search} onChange={event => onSearch(event.target.value)} />
    </label>
    <select aria-label="Filter posts by topic" value={topic} onChange={event => onTopic(event.target.value)}>
      <option value="">All topics</option>
      {topics.map(item => <option key={item}>{item}</option>)}
    </select>
  </div>;
}
