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

const quickFilters = [
  ["city", "Cities"], ["district", "Districts"],
  ["neighbourhood", "Neighbourhoods"], ["topic", "Topics"],
] as const;

function RelatedSpaces({ item, rows }: { item: Space; rows: Space[] }) {
  const topic = item.kind === "topic";
  const parent = rows.find(row => row.slug === item.parent);
  if (!topic && !parent) return null;
  const related = rows.filter(row => row.slug !== item.slug && (topic
    ? row.kind === "topic"
    : row.parent === item.parent && row.kind !== "topic")).slice(0, 3);
  if (!related.length) return null;
  return <section className="space-related">
    <h2 id="related-spaces">{topic ? "More housing topics" : `Also in ${parent?.name}`}</h2>
    <nav aria-labelledby="related-spaces">
      {related.map(row => <Link key={row.slug} href={`/community/${row.slug}`}>
        <span>{row.name}<small>{kinds[row.kind]}</small></span>
        <span aria-hidden="true">→</span>
      </Link>)}
    </nav>
  </section>;
}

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
  const [membership, setMembership] = useState<"all" | "joined" | "following">("all");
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
  const mine = list.filter((s) => s.following || s.joined);
  const searched = discover(list, search, "");
  const matches = kind ? searched.filter(row => row.kind === kind) : searched;
  const results = manage
    ? matches.filter((s) => membership === "all" ? s.following || s.joined : s[membership])
    : matches;
  const followed = list.filter((s) => s.following);
  const children = list.filter((s) => s.parent === route);
  const nested = !!item && children.length > 0;
  return (
    <>
      <main className={directory ? "cw-wrap spaces directory" : manage ? "cw-wrap spaces my-spaces" : "cw-wrap spaces"}>
        <nav aria-label="Community navigation">
          <Link href="/community">Discussions</Link>
          <Link href="/community/discover" aria-current={directory ? "page" : undefined}>
            Discover
          </Link>
          <Link href="/community/following" aria-current={manage ? "page" : undefined}>
            My communities
          </Link>
        </nav>
        {!repo && (
          <p className="kw-caption">
            Preview only · Discussions and joining are off.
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
            {manage ? (
              <header className="my-spaces-banner">
                <h1>My communities</h1>
                <p>Join to post. Follow to see discussions in your feed.</p>
                <p>Your choices are private. Posts are public.</p>
                {followed.length > 0 && <a href="#followed-posts">Go to my feed ↓</a>}
              </header>
            ) : directory || item ? (
              <header className={item ? "directory-banner space-banner" : "directory-banner"}>
                <div>
                  {item && <Path item={item} rows={rows} />}
                  <h1>{item?.name ?? "Discover communities"}</h1>
                  {directory && <p>Find your neighbourhood or explore a housing topic.</p>}
                </div>
                {item?.kind === "topic" ? (
                  <svg viewBox="0 0 174 112" aria-hidden="true">
                    <path fill="#ff79a8" d="M64 35h105v61h-16v15l-24-15H64z"/>
                    <path fill="#ffda51" d="M5 4h112v67H48L21 91V71H5z"/>
                    <path stroke="#12121b" strokeWidth="7" strokeLinecap="round" d="M27 28h68M27 46h42"/>
                  </svg>
                ) : (
                  <svg viewBox="0 0 174 112" aria-hidden="true">
                    <circle cx="126" cy="47" r="35" fill="#ffda51" />
                    <path d="M4 106V63L41 32l37 31v43" fill="#ff79a8" />
                    <path d="M60 106V49L106 9l46 40v57" fill="white" />
                    <path d="M87 106V77a19 19 0 0 1 38 0v29M24 67h16v19H24z" fill="#12121b" />
                    <path d="M139 106V76a16 16 0 0 1 32 0v30" fill="#58dfaa" />
                    <path d="M59 18c0 13-16 28-16 28S27 31 27 18a16 16 0 0 1 32 0" fill="#ffda51" />
                    <circle cx="43" cy="18" r="6" fill="#304ffe" />
                  </svg>
                )}
              </header>
            ) : (
              <h1>Community unavailable</h1>
            )}
            {directory && repo && (
              <p>
                Join to start discussions. Follow to add posts to your feed. Your choices are private,
                and posts in these communities are public.
              </p>
            )}
            <div role="status" className="space-notice">{notice}</div>
            {manage && (!user || !mine.length) ? (
              <section className="my-spaces-empty">
                <h2>{user ? "Find your first community" : "Keep your communities together"}</h2>
                <p>Choose a neighbourhood or housing topic and set alerts for each community.</p>
                {!user && <Link href="/login">Sign in to manage your communities</Link>}
                <Link href="/community/discover">Explore areas and topics</Link>
              </section>
            ) : directory || manage ? (
              <>
                {manage && (
                  <div className="space-shortcuts" role="group" aria-label="Filter my communities">
                    {(["all", "joined", "following"] as const).map((id) => (
                      <button key={id} aria-pressed={membership === id} onClick={() => setMembership(id)}>
                        {id === "all" ? "All" : id === "joined" ? "Joined" : "Following"}{" "}
                        <strong>{id === "all" ? mine.length : mine.filter((s) => s[id]).length}</strong>
                      </button>
                    ))}
                  </div>
                )}
                <div className="space-search">
                  <label>
                    Find a community
                    <input
                      type="search"
                      autoComplete="off"
                      value={search}
                      maxLength={90}
                      placeholder="Try Leeds, M14 or deposits"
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
                  <p className="kw-caption">
                    Search stays on your device. Postcodes match districts only.
                  </p>
                </div>
                {directory && (
                  <div className="space-shortcuts" role="group" aria-label="Quick filters">
                    {quickFilters.map(([id, label]) => (
                      <button key={id} aria-pressed={kind === id}
                        onClick={() => setKind(kind === id ? "" : id)}>
                        {label} <span>{searched.filter(row => row.kind === id).length}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="space-count">
                  <strong role="status">
                    {results.length} {results.length === 1 ? "community" : "communities"}
                  </strong>
                  {(search || kind || membership !== "all") && (
                    <button onClick={() => { setSearch(""); setKind(""); setMembership("all"); }}>Clear filters</button>
                  )}
                </div>
                <div className="kw-grid">
                  {results.map((row) => (
                    <article className="kw-panel kw-stack" key={row.slug}>
                      <div className="space-summary">
                        <h2 className="kw-heading">
                          <Link href={"/community/" + row.slug}>
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                              strokeWidth="1.8" className={row.kind === "topic" ? "topic-icon" : ""}>
                              {row.kind === "topic" ? (
                                <path d="M4 4h16v13H10l-6 4zM8 9h8m-8 4h5" />
                              ) : (
                                <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z" />
                              )}
                            </svg>
                            {row.name}
                          </Link>
                        </h2>
                        <Path item={row} rows={rows} />
                      </div>
                      {manage && (
                        <p className="membership-state">
                          {row.joined && <span>Joined</span>}
                          {row.following && <span>Following</span>}
                        </p>
                      )}
                      {actions(row)}
                    </article>
                  ))}
                </div>
                {!results.length && (
                  <p>
                    No matching communities. {search || kind ? "Try clearing your filters." : ""}{" "}
                    {manage && <Link href="/community/discover">Explore areas and topics</Link>}
                  </p>
                )}
                {manage && followed.length > 0 && <h2 id="followed-posts" tabIndex={-1}>Posts from followed communities</h2>}
              </>
            ) : item ? (
              <>
                {repo && (
                  <section className="space-membership" aria-label="Community membership">
                    {actions(item)}
                    <p className="kw-caption">
                      Join to post. Follow to see posts in your feed. Your choices are private.
                      Posts are public.
                    </p>
                  </section>
                )}
                {!nested && <RelatedSpaces item={item} rows={list} />}
                {nested && (
                  <details className="space-areas" open={!repo}>
                    <summary>Explore {children.length} {children.length === 1 ? "area" : "areas"} in {item.name}</summary>
                    <nav aria-label="Related areas">
                      {children.map((c) => (
                        <Link key={c.slug} href={"/community/" + c.slug}>
                          {c.name} · {kinds[c.kind]}
                        </Link>
                      ))}
                    </nav>
                  </details>
                )}
              </>
            ) : (
              <Link href="/community/discover">Browse the directory</Link>
            )}
            {repo && (nested || (manage && followed.length > 0)) && (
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
