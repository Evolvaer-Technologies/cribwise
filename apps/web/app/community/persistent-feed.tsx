"use client";

import { useExperience } from "../account/role";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAccount } from "../account-session";
import { FeedEmpty } from "./feed-empty";
import { FeedHeader, FeedSearch } from "./feed-header";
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
import { MyImpact } from "./contributor";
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
  const role = useExperience();
  const user = profile?.userId ?? null;
  if (!profile) return <p role="status">Loading community…</p>;
  // Reset memberships and the active room synchronously, before rendering a new audience.
  return <AccountCommunity key={JSON.stringify([user, role, scope?.space?.slug, scope?.following])}
    user={user} renter={role === "renter"} scope={scope} />;
}

function AccountCommunity({ user, renter, scope }: {
  user: string | null;
  renter: boolean;
  scope?: FeedScope;
}) {
  const repo = useMemo(() => supabase && communityRepository(supabase, user), [user]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [group, setGroup] = useState<Group>();
  const [error, setError] = useState(false);
  useEffect(() => {
    // Original public previews used numeric demo anchors. Production IDs are UUIDs.
    if (/^#question-\d+$/.test(location.hash)) location.replace("/community?sample=1" + location.hash);
  }, []);
  useEffect(() => {
    if (!renter || !repo || !user || scope) return;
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
  }, [repo, user, scope, renter]);
  if (!repo) return <p role="status">Loading community…</p>;
  return (
    <Feed
      key={JSON.stringify([user, group?.id])}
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
  const renter = useExperience() === "renter";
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
      <FeedHeader scoped={!!scope} context={group ? "Private group · " + group.name : "Public discussions"}>
        <Link href="/community/following">Following</Link>
        {signedIn && !groupId && !scope && <MyImpact repo={repo} />}
        <Link href="/community?sample=1">Try examples</Link>
        {signedIn && !groupId && !scope && <Link href="/notifications">Moderation notices and appeals</Link>}
      </FeedHeader>
      <FeedSearch search={search} onSearch={setSearch} topic={category} onTopic={setCategory} topics={categories} />
      <nav className="feed-tabs" aria-label="Community feeds">
        {tabs.map((tab) =>
          tab === "Moderation" && (!signedIn || !moderator || groupId || scope) ? null : (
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
        <div id="ask">
          {canPost ? (
            <Composer
              {...controls}
              space={scope?.space}
              input={input}
              group={group}
              groupError={props.groupError}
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
        <p className="feed-caution">Renter experiences are unverified. Check claims before deciding.</p>
        <div id="discussions">
          {notice && (
            <p className="community-note" role="status">
              {notice}
            </p>
          )}
          {category && <button onClick={() => setCategory("")}>#{category} ×</button>}
        </div>
        {!signedIn && (filter === "Saved" || filter === "My posts") ? (
          <div className="empty feed-empty">
            <h2>{filter === "Saved" ? "Your saved posts" : "Your posts and drafts"}</h2>
            <Link href="/login">Sign in to see this feed</Link>
            <button type="button" onClick={() => select("Latest")}>See latest posts</button>
          </div>
        ) : (
          <Timeline
            key={JSON.stringify(query)}
            query={query}
            controls={controls}
            onModerator={setModerator}
            empty={<FeedEmpty tab={filter} filtered={!!(query.search || category)}
              clear={() => select(filter)} latest={() => select("Latest")}
              compose={canPost ? () => input.current?.focus() : undefined} />}
          />
        )}
      </div>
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
        {!scope && !signedIn && <Link href="/groups?private=1">My private groups</Link>}
        <details>
          <summary>How posting works</summary>
          <p>
            Everyone can read public discussions.
            {renter && " A group room is visible only to current members. Switching rooms clears unsaved text."}
          </p>
          <p>
            Anonymous hides your public alias. Your account still owns the contribution. Choose a draft
            to keep it private.
          </p>
        </details>
        <ExplanationPanel
          area="community"
          basis="Posts are contributions from renters. Reactions do not establish their accuracy."
        />
      </aside>
    </div>
  );
}
