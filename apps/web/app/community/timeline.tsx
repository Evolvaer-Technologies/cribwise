"use client";
import { ReplyForm, ReplyToggle } from "./reply-form";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { reportCategories } from "@/lib/report-categories";
import type { Query, Entry, Revision } from "../../lib/community";
import type { Controls } from "./persistent-feed";
import { Icon, PhotoTile } from "./post-media";
import { PropertyTagger } from "./property-tagger";
import type { TagInput, Target } from "../../lib/property-tags";

export function Timeline({
  query,
  controls,
  onModerator,
  empty,
}: {
  query: Query;
  controls: Controls;
  empty?: ReactNode;
  onModerator?: (value: boolean) => void;
}) {
  const [items, setItems] = useState<Entry[]>([]);
  const [more, setMore] = useState(false);
  const [pages, setPages] = useState(1);
  const loaded = useRef<{ version: number; key: string; items: Entry[]; pages: number } | undefined>(
    undefined,
  );
  const [attempt, retry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [canModerate, setCanModerate] = useState(false);
  const { repo, version } = controls;
  const key = JSON.stringify(query);
  useEffect(() => {
    const controller = new AbortController();
    const params: Query = JSON.parse(key);
    setLoading(true);
    setFailed(false);
    const timer = setTimeout(
      async () => {
        try {
          // Continue from the actual last row, even if newer posts have arrived.
          // A successful mutation invalidates the previous pages.
          const previous = loaded.current;
          const prior =
            previous && previous.version === version && previous.key === key && previous.pages < pages
              ? previous
              : undefined;
          const rows = new Map((prior?.items ?? []).map((item) => [item.id, item]));
          let last = prior?.items.at(-1);
          let next = false;
          for (let i = prior?.pages ?? 0; i < pages; i++) {
            const result = await repo.list(params, last, controller.signal);
            if (controller.signal.aborted) return;
            result.items.forEach((item) => rows.set(item.id, item));
            last = result.items.at(-1);
            next = result.more;
            setCanModerate(result.moderator);
            onModerator?.(result.moderator);
            if (!next || !last) break;
          }
          const items = [...rows.values()];
          loaded.current = { version, key, items, pages };
          setItems(items);
          setMore(next);
        } catch {
          if (!controller.signal.aborted) {
            loaded.current = undefined;
            setItems([]);
            setMore(false);
            setFailed(true);
          }
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      params.search ? 250 : 0,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, repo, version, pages, attempt, onModerator]);
  const parents = new Map(items
    .filter(entry => query.tab === "Thread" && entry.postId === query.id && !entry.parentId && entry.state === "published")
    .map(entry => [entry.id, entry.author]));
  return (
    <section aria-label={query.tab === "Thread" ? "Replies" : "Questions"}>
      {items.map((item) => (
        <Contribution
          key={item.id}
          item={item}
          parentAuthor={item.parentId ? parents.get(item.parentId) : undefined}
          controls={controls}
          moderator={canModerate && !query.groupId}
        />
      ))}
      {loading ? (
        <p className="community-note feed-loading" role="status">Loading discussions…</p>
      ) : failed ? (
        <p className="empty feed-empty" role="alert">
          Discussions unavailable. <button onClick={() => retry((n) => n + 1)}>Retry</button>
        </p>
      ) : !items.length ? (
        empty ?? <p className="empty">No replies yet.</p>
      ) : more ? (
        <button className="cw-pill blue" onClick={() => setPages((n) => n + 1)}>
          Load more
        </button>
      ) : null}
    </section>
  );
}

function Contribution({
  item,
  parentAuthor,
  controls,
  moderator,
}: {
  item: Entry;
  parentAuthor?: string;
  controls: Controls;
  moderator: boolean;
}) {
  const { repo, groupId, signedIn, busy, save } = controls;
  const { id, revision, state } = item;
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState("");
  const [editing, setEditing] = useState<number>();
  const [body, setBody] = useState(item.body);
  const [history, setHistory] = useState<Revision[]>([]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [retagging, setRetagging] = useState(false);
  const [targets, setTargets] = useState<Target[]>([]);
  useEffect(() => {
    if (!retagging) return;
    const controller = new AbortController();
    repo.targets(groupId, controller.signal).then((result) => setTargets(result.rows)).catch(() => setTargets([]));
    return () => controller.abort();
  }, [retagging, repo, groupId]);
  const published = state === "published";
  const own = item.mine && state !== "hidden";
  async function extra(kind: "history" | "photos") {
    setPending(true);
    setFailed(false);
    try {
      if (kind === "history") {
        const older = await repo.history(id, groupId, history.at(-1)?.revision);
        setHistory([...history, ...older]);
      } else {
        const images = await repo.photos(id, groupId);
        setPhotos(
          images.map(
            (data) =>
              new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], "post.jpg", {
                type: "image/jpeg",
              }),
          ),
        );
      }
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  async function respond(draft: boolean) {
    if (!reply.trim()) return;
    if (
      await save({
        op: "create",
        postId: item.postId ?? id,
        parentId: item.postId ? id : undefined,
        body: reply.trim(),
        anonymous: true,
        draft,
      })
    ) {
      setReply("");
      if (item.postId) setOpen(false);
    }
  }
  return (
    <article className="question" data-nested={!!item.parentId} tabIndex={-1} id={"question-" + id}>
      <span className="initial" data-anonymous={item.author === "Anonymous"}>
        <Icon name="My posts" />
      </span>
      <div>
        <header>
          <strong>
            {item.author}
            {item.mine ? " (you)" : ""}
          </strong>
          {item.contributorRole && item.contributorRole !== "renter" && (
            <span className="contributor-role">
              {item.contributorRole === "landlord" ? "Landlord" : "Agent"}
              {item.contributorVerified ? " · Verified" : ""}
            </span>
          )}
          <small>
            <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("en-GB")}</time>
            {revision > 1 && <> · Updated {new Date(item.updatedAt).toLocaleString("en-GB")}</>}
          </small>
          <small className="scope">
            {item.space && (
              <>
                <Link href={"/community/" + item.space}>{item.spaceName ?? item.space}</Link> ·{" "}
              </>
            )}
            {item.category} · {item.state}
          </small>
        </header>
        {item.parentId && (parentAuthor ? (
          <button type="button" className="reply-parent" onClick={() => {
            document.getElementById("question-" + item.parentId)?.focus();
          }}>
            <span aria-hidden="true">↰</span> Reply to {parentAuthor}
          </button>
        ) : <small>Reply to a comment</small>)}
        {editing ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                body.trim() &&
                (await save({ op: "edit", id, revision: editing, body: body.trim() }))
              ) {
                setEditing(undefined);
                setHistory([]);
              }
            }}
          >
            <textarea
              aria-label="Edit contribution"
              required
              maxLength={item.postId ? 1200 : 600}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <button disabled={busy}>Save changes</button>
            <button type="button" onClick={() => setEditing(undefined)}>
              Cancel
            </button>
          </form>
        ) : (
          <p className="community-body">{item.body}</p>
        )}
        {item.propertyTag && (
          item.propertyTag.unresolved ? (
            <small className="property-association">Private unresolved property: {item.propertyTag.unresolved}</small>
          ) : item.propertyTag.propertyId ? (
            <Link className="property-association" href={"/houses/property-" + item.propertyTag.propertyId}>
              {item.propertyTag.level[0].toUpperCase() + item.propertyTag.level.slice(1)} · Property Passport
            </Link>
          ) : null
        )}
        {item.photos &&
          (!photos.length ? (
            <button disabled={pending} onClick={() => extra("photos")}>
              View photos
            </button>
          ) : (
            <div className="post-photos">
              {photos.map((file, i) => (
                <PhotoTile key={i} file={file} index={i} />
              ))}
            </div>
          ))}
        {published && (
          <div className="question-actions">
            {!item.parentId && (!item.postId || signedIn) && (
              <ReplyToggle
                unsent={!!reply.trim()}
                count={item.postId ? undefined : item.replies}
                open={open}
                toggle={() => setOpen(!open)}
              />
            )}
            <button
              disabled={!signedIn || busy}
              aria-label={`Like, ${item.likes} likes`}
              aria-pressed={item.liked}
              onClick={() => save({ op: "like", id, enabled: !item.liked })}
            >
              <Icon name="Like" /> {item.likes}
            </button>
            <button
              disabled={!signedIn || busy}
              aria-label="Mark helpful"
              onClick={() => save({ op:"helpful", id, enabled:true })}
            >
              Helpful
            </button>
            <button
              disabled={!signedIn || busy}
              aria-label="Save post"
              aria-pressed={item.saved}
              onClick={() => save({ op: "bookmark", id, enabled: !item.saved })}
            >
              <Icon name="Saved" />
            </button>
          </div>
        )}
        <div className="community-controls">
          {signedIn && published && (
            <details>
              <summary>Report</summary>
              <form onSubmit={async event=>{
                event.preventDefault();
                const form=event.currentTarget;
                const data=new FormData(form);
                const category=reportCategories.find(c=>c===data.get("category"));
                if(category && await save({op:"report",id,category,reason:String(data.get("reason"))})) form.reset();
              }}>
                <label>Report category <select name="category" defaultValue="other">
                  {reportCategories.map(c=><option key={c} value={c}>{c.replaceAll("_"," ")}</option>)}
                </select></label>
                <label>Reason for review <input name="reason" required maxLength={600}/></label>
                <button disabled={busy}>Submit report</button>
              </form>
            </details>
          )}
          {own && (
            <>
              <button
                disabled={busy}
                onClick={() => {
                  setBody(item.body);
                  setEditing(revision);
                }}
              >
                Edit
              </button>
              <button disabled={busy} onClick={() => setRetagging((value) => !value)}>
                {retagging ? "Close property association" : "Change property"}
              </button>
              {state === "draft" && (
                <button
                  disabled={busy || !!editing}
                  onClick={() => save({ op: "publish", id, revision })}
                >
                  Publish
                </button>
              )}
              {revision > 1 && history.length < revision - 1 && (
                <button disabled={pending} onClick={() => extra("history")}>
                  Earlier versions
                </button>
              )}
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Delete this contribution? Its replies will also disappear from the feed.",
                    )
                  )
                    void save({ op: "delete", id, revision });
                }}
              >
                Delete
              </button>
            </>
          )}
          {moderator && state !== "draft" && (
            <>
              {item.structured && published && (
                <button disabled={busy} onClick={() => save({ op:"approve", id, revision })}>
                  Approve structured observation
                </button>
              )}
              <button
                disabled={busy}
                onClick={() => save({ op: published ? "hide" : "restore", id, revision })}
              >
                {published ? "Hide" : "Restore"}
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Permanently remove this contribution from the feed?"))
                    void save({ op: "remove", id, revision });
                }}
              >
                Remove
              </button>
            </>
          )}
        </div>
        {retagging && (
          <PropertyTagger
            targets={targets}
            groupId={groupId}
            value={null}
            onChange={(propertyTag: TagInput | null) => {
              void save({ op: "retag", id, revision, propertyTag }).then((saved) => {
                if (saved) setRetagging(false);
              });
            }}
          />
        )}
        {failed && <p role="alert">Details unavailable.</p>}
        {history.map((h) => (
          <p key={h.revision}>
            <b>
              Version {h.revision} · {h.state}
            </b>{" "}
            {h.body}
          </p>
        ))}
        {open && published && (
          <div className="responses">
            {signedIn && (
              <ReplyForm
                value={reply}
                onChange={setReply}
                busy={busy}
                audience={groupId ? "Anonymous reply · Private group" : "Anonymous reply · Public"}
                onReply={() => void respond(false)}
                onDraft={() => void respond(true)}
              />
            )}
            {!item.postId && <Timeline query={{ tab: "Thread", id, groupId }} controls={controls} />}
          </div>
        )}
      </div>
    </article>
  );
}
