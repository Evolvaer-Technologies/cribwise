"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "../account-session";
import { supabase } from "../../lib/supabase-browser";
import { communityRepository } from "../../lib/community";
import {
  ancestors,
  discover,
  kinds,
  space,
  type Space,
  type SpaceChange,
} from "../../lib/community-spaces";
import { PersistentFeed } from "./persistent-feed";
import preview from "./preview.json";

function Path({ item, rows }: { item: Space; rows: Space[] }) {
  return (
    <div className="space-path">
      {ancestors(item, rows).map((parent) => (
        <span key={parent.slug}>
          <Link href={"/community/" + parent.slug}>{parent.name}</Link> /{" "}
        </span>
      ))}
      {kinds[item.kind]}
    </div>
  );
}

export function SpaceDirectory({ route }: { route: string }) {
  const { profile } = useAccount();
  const user = profile?.userId ?? null;
  const repo = useMemo(() => supabase && communityRepository(supabase, user), [user]);
  const [rows, setRows] = useState<Space[]>();
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [descendants, setDescendants] = useState(true);
  const ready = !!profile;
  useEffect(() => {
    if (!ready) return;
    if (!repo) {
      setRows(
        preview.map((item) =>
          space.parse({ ...item, joined: false, following: false, notifications: "off" }),
        ),
      );
      return;
    }
    const controller = new AbortController();
    setFailed(false);
    repo
      .directory(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRows(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [repo, ready, retry]);

  async function update(item: Space, change: SpaceChange) {
    if (!repo || !user || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const next = await repo.changeSpace(item.slug, change);
      setRows((old) => old?.map((s) => (s.slug === item.slug ? { ...s, ...next } : s)));
      setNotice(item.name + " preferences saved.");
    } catch {
      setNotice("Could not confirm your change. Reload to check your preferences.");
    } finally {
      setBusy(false);
    }
  }

  function actions(item: Space) {
    if (!repo) return null;
    if (!user) return <Link href="/login">Sign in to join or follow</Link>;
    return (
      <div className="space-actions">
        <button
          className="kw-action"
          disabled={busy}
          aria-pressed={item.joined}
          onClick={() => update(item, { field: "joined", value: !item.joined })}
        >
          {item.joined ? "Leave" : "Join"}
        </button>
        <button
          className="kw-action"
          disabled={busy}
          aria-pressed={item.following}
          onClick={() => update(item, { field: "following", value: !item.following })}
        >
          {item.following ? "Unfollow" : "Follow"}
        </button>
        {(item.joined || item.following) && (
          <label>
            Notifications
            <select
              disabled={busy}
              value={item.notifications}
              onChange={(e) =>
                update(item, { field: "notifications", value: e.target.value as Space["notifications"] })
              }
            >
              <option value="off">Off</option>
              <option value="digest">Digest</option>
              <option value="all">All posts</option>
            </select>
          </label>
        )}
      </div>
    );
  }
  const manage = route === "following";
  const directory = route === "discover";
  const item = rows?.find((s) => s.slug === route);
  const list = rows ?? [];
  const results = discover(manage ? list.filter((s) => s.following || s.joined) : list, search, kind);
  const followed = list.filter((s) => s.following);
  const children = list.filter((s) => s.parent === route);
  const nested = !!item && children.length > 0;
  return (
    <>
      <main className="cw-wrap spaces">
        <nav aria-label="Community navigation">
          <Link href="/community">All discussions</Link>
          <Link href="/community/discover" aria-current={directory ? "page" : undefined}>
            Discover
          </Link>
          <Link href="/community/following" aria-current={manage ? "page" : undefined}>
            Following &amp; membership
          </Link>
        </nav>
        {!repo && (
          <p className="kw-caption">
            Directory preview · Live feeds and membership require a configured Supabase project.
          </p>
        )}
        {failed ? (
          <p role="alert">
            Communities unavailable.{" "}
            <button className="kw-action" onClick={() => setRetry((n) => n + 1)}>
              Retry
            </button>
          </p>
        ) : !rows ? (
          <p role="status">Loading communities…</p>
        ) : (
          <>
            {item && <Path item={item} rows={rows} />}
            <h1>
              {directory
                ? "Discover communities"
                : manage
                  ? "Your communities"
                  : (item?.name ?? "Community unavailable")}
            </h1>
            <p>
              Join to start discussions. Follow to add posts to your feed. Your choices are private, and
              posts in these communities are public.
            </p>
            <div role="status">{notice}</div>
            {manage && !user ? (
              <Link href="/login">Sign in to manage your communities</Link>
            ) : directory || manage ? (
              <>
                <div className="space-search">
                  <label>
                    Find a community
                    <input
                      type="search"
                      autoComplete="off"
                      value={search}
                      maxLength={90}
                      placeholder="Area, district or housing topic"
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <label>
                    Type
                    <select value={kind} onChange={(e) => setKind(e.target.value)}>
                      <option value="">All types</option>
                      {Object.entries(kinds).map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="kw-caption">
                  Search stays on this device. A UK postcode matches its district only.
                </p>
                <div className="kw-grid">
                  {results.map((row) => (
                    <article className="kw-panel kw-stack" key={row.slug}>
                      <Path item={row} rows={rows} />
                      <h2 className="kw-heading">
                        <Link href={"/community/" + row.slug}>{row.name}</Link>
                      </h2>
                      {actions(row)}
                    </article>
                  ))}
                </div>
                {!results.length && (
                  <p>
                    No matching communities.{" "}
                    {manage && <Link href="/community/discover">Explore areas and topics</Link>}
                  </p>
                )}
                {manage && followed.length > 0 && <h2>Posts from followed communities</h2>}
              </>
            ) : item ? (
              <>
                {actions(item)}
                {children.length > 0 && (
                  <nav aria-label="Related areas">
                    {children.map((c) => (
                      <Link key={c.slug} href={"/community/" + c.slug}>
                        {c.name} · {kinds[c.kind]}
                      </Link>
                    ))}
                  </nav>
                )}
              </>
            ) : (
              <Link href="/community/discover">Browse the directory</Link>
            )}
            {(nested || (manage && followed.length > 0)) && (
              <label className="space-filter">
                <input
                  type="checkbox"
                  checked={descendants}
                  onChange={(e) => setDescendants(e.target.checked)}
                />{" "}
                Include smaller areas in the feed
              </label>
            )}
          </>
        )}
      </main>
      {repo && (item || (manage && user && followed.length > 0)) && (
        <PersistentFeed
          key={manage ? followed.map((row) => row.slug).join(",") : route}
          scope={{ space: item, following: manage, descendants }}
        />
      )}
    </>
  );
}
