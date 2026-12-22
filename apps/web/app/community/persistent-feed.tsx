"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAccount } from "../account-session";
import { ExplanationPanel } from "../intelligence/explanation-panel";
import { supabase } from "../../lib/supabase-browser";
import {
  categories,
  communityRepository,
  tabs,
  type CommunityRepository,
  type Query,
  type Action,
} from "../../lib/community";
import type { FeedScope } from "../../lib/community-spaces";
import { Icon } from "./post-media";
import { Composer } from "./composer";
import { Timeline } from "./timeline";

export type Group = { id: string; name: string };
type Scope = { repo: CommunityRepository; groupId?: string; signedIn: boolean };
export type Controls = Scope & {
  version: number;
  busy: boolean;
  save: (action: Action) => Promise<boolean>;
};

export function PersistentFeed({ scope }: { scope?: FeedScope } = {}) {
  const { profile } = useAccount();
  const user = profile?.userId ?? null;
  const repo = useMemo(() => supabase && communityRepository(supabase, user), [user]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [group, setGroup] = useState<Group>();
  const [error, setError] = useState(false);
  useEffect(() => {
    // Original public previews used numeric demo anchors. Production IDs are UUIDs.
    if (/^#question-\d+$/.test(location.hash)) location.replace("/community?sample=1" + location.hash);
  }, []);
  useEffect(() => {
    if (!repo || !user || scope) return;
    let active = true;
    repo
      .groups()
      .then((list) => {
        if (active) setGroups(list);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [repo, user, scope]);
  if (!profile || !repo) return <p role="status">Loading community…</p>;
  return (
    <Feed
      key={group?.id ?? "public"}
      scope={scope}
      repo={repo}
      signedIn={!!user}
      groupId={group?.id}
      groups={groups}
      selectGroup={setGroup}
      groupError={error}
    />
  );
}

// Each scope has a separate composer. Never carry group text into a public post.
function Feed(
  props: Scope & {
    scope?: FeedScope;
    groups: Group[];
    selectGroup: (g?: Group) => void;
    groupError: boolean;
  },
) {
  const { repo, groupId, signedIn, groups, selectGroup, scope } = props;
  const canPost = signedIn && (!scope || !!scope.space?.joined);

  const [filter, setFilter] = useState<Query["tab"]>("Latest");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [version, refresh] = useState(0);
  const [moderator, setModerator] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const group = groups.find((g) => g.id === groupId);
  function select(tab: Query["tab"]) {
    setFilter(tab);
    setSearch("");
    setCategory("");
  }
  async function save(action: Action) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setNotice("");
    try {
      const payload =
        action.op === "create" && !action.postId && scope?.space
          ? { ...action, space: scope.space.slug }
          : action;
      await repo.write(payload, groupId);
      if (action.op === "create" && !action.postId) select(action.draft ? "My posts" : "Latest");
      if (action.op === "create" && action.draft) setNotice("Draft saved in My posts.");
      else if (action.op === "report") setNotice("Report submitted for review.");
      else if (action.op === "delete") setNotice("Contribution deleted.");
      refresh((n) => n + 1);
      return true;
    } catch {
      setNotice("Change unconfirmed. Check your access and refresh before retrying.");
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const controls = { repo, groupId, signedIn, version, busy, save };
  const query = {
    tab: filter,
    space: scope?.space?.slug,
    following: scope?.following,
    descendants: scope?.descendants,
    groupId,
    category: category || undefined,
    search: search.trim().slice(0, 100),
  };
  return (
    <div className="community-grid live-feed">
      {signedIn && !groupId && !scope && <Link href="/notifications">Moderation notices and appeals</Link>}
      <nav className="feed-tabs" aria-label="Community feeds">
        {tabs.map((tab) =>
          tab === "Moderation" && (!moderator || groupId || scope) ? null : (
            <button key={tab} aria-pressed={tab === filter} onClick={() => select(tab)}>
              {tab !== "Moderation" && <Icon name={tab} />}
              {tab}
            </button>
          ),
        )}
        {(!scope || canPost) && (
          <button
            className="cw-pill blue"
            onClick={() =>
              signedIn ? input.current?.focus() : document.getElementById("community-login")?.focus()
            }
          >
            Post
          </button>
        )}
      </nav>
      <div className="timeline">
        <div className="timeline-title">
          {scope ? <h2>Discussions</h2> : <h1>Community</h1>}
          <Link href="/community/discover">Discover communities</Link>
          <Link href="/community/following">Following</Link>
          <small>{group ? "Private group · " + group.name : "Public discussions"}</small>
          <Link href="/community?sample=1">Try examples</Link>
        </div>
        <ExplanationPanel
          area="community"
          basis="Posts are contributions from renters. Reactions do not establish their accuracy."
        />
        <div id="ask">
          {canPost ? (
            <Composer
              {...controls}
              space={scope?.space}
              input={input}
              group={group}
              groups={groups}
              selectGroup={selectGroup}
            />
          ) : signedIn ? (
            <p className="community-note">
              {scope?.following
                ? "Open a community to start a discussion."
                : "Join this community to start a discussion."}
            </p>
          ) : (
            <p className="community-note">
              <Link id="community-login" href="/login">
                Sign in
              </Link>{" "}
              to post, reply, react or save discussions.
            </p>
          )}
        </div>
        <div id="discussions">
          {notice && (
            <p className="community-note" role="status">
              {notice}
            </p>
          )}
          {category && <button onClick={() => setCategory("")}>#{category} ×</button>}
        </div>
        {!signedIn && (filter === "Saved" || filter === "My posts") ? (
          <p className="empty">Sign in to see this feed.</p>
        ) : (
          <Timeline
            key={JSON.stringify(query)}
            query={query}
            controls={controls}
            onModerator={setModerator}
          />
        )}
      </div>
      <label className="feed-search">
        <Icon name="Search" />
        <input
          type="search"
          aria-label="Search posts"
          placeholder="Search posts"
          maxLength={100}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <aside>
        <section className="trending">
          <h2>Topics</h2>
          {categories.map((label) => (
            <button
              key={label}
              aria-pressed={category === label}
              onClick={() => setCategory(label === category ? "" : label)}
            >
              #{label}
            </button>
          ))}
        </section>
        {!scope && (
          <section className="rooms">
            <h2>Group rooms</h2>
            <button disabled={busy} aria-pressed={!groupId} onClick={() => selectGroup()}>
              Everyone
            </button>
            {groups.map((g) => (
              <button
                key={g.id}
                disabled={busy}
                aria-pressed={g.id === groupId}
                onClick={() => selectGroup(g)}
              >
                {g.name}
              </button>
            ))}
            {props.groupError && <p>Groups unavailable.</p>}
            <Link href="/groups?private=1">My private groups</Link>
          </section>
        )}
        <details>
          <summary>How posting works</summary>
          <p>
            Everyone can read public discussions. A group room is visible only to current members.
            Switching rooms clears unsaved text.
          </p>
          <p>
            Anonymous hides your public alias. Your account still owns the contribution. Choose a draft
            to keep it private.
          </p>
        </details>
      </aside>
    </div>
  );
}
