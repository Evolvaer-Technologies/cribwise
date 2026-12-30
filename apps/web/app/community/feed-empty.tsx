import { Icon } from "./post-media";

const headings: Record<string, string> = {
  Saved: "No saved posts yet",
  "My posts": "You haven’t posted yet",
  Unanswered: "No unanswered questions",
  Moderation: "No posts awaiting review",
  Popular: "No popular posts yet",
};

export function FeedEmpty({ tab, filtered, clear, latest, compose }: {
  tab: string;
  filtered: boolean;
  clear: () => void;
  latest: () => void;
  compose?: () => void;
}) {
  return <div className="empty feed-empty">
    <span aria-hidden="true"><Icon name={filtered ? "Search" : tab === "Saved" ? "Saved" : "Latest"} /></span>
    <div role="status"><h2>{filtered ? "No matching posts" : headings[tab] ?? "No discussions yet"}</h2></div>
    {!filtered && tab === "Saved" && <p>Save a post to find it here.</p>}
    {filtered && tab !== "Latest" && <button type="button" onClick={clear}>Clear search and topic</button>}
    {!filtered && compose && (tab === "Latest" || tab === "My posts") &&
      <button type="button" onClick={compose}>Start a discussion</button>}
    {(tab !== "Latest" || filtered) && <button type="button" onClick={latest}>See latest posts</button>}
  </div>;
}
