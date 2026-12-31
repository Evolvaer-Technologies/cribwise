"use client";
import { useExperience } from "../account/role";
import Link from "next/link";
import { VoiceInput } from "./voice-input";
import { useEffect, useRef, useState } from "react";
import type { Space } from "../../lib/community-spaces";
import { categories } from "../../lib/community";
import { Icon, PhotoTile, photoTypes, maxPhotos } from "./post-media";
import type { Group, Controls } from "./persistent-feed";
import { PropertyTagger } from "./property-tagger";
import type { TagInput, Target } from "../../lib/property-tags";
import { StructuredContributionForm } from "./structured-contribution";
import type { StructuredContribution } from "../../lib/community";

async function prepare(file: File) {
  if (!photoTypes.includes(file.type) || file.size > 8 * 1024 * 1024) throw Error();
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 800 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6, 0.4]) {
      const content = canvas.toDataURL("image/jpeg", quality).split(",")[1];
      if (content && content.length <= 180000) return content;
    }
    throw Error();
  } finally {
    image.close();
  }
}

export function Composer({
  repo,
  input,
  space,
  group,
  groups,
  groupError,
  selectGroup,
  busy,
  save,
}: Controls & {
  space?: Space;
  input: React.RefObject<HTMLTextAreaElement | null>;
  group?: Group;
  groups: Group[];
  groupError?: boolean;
  selectGroup: (g?: Group) => void;
}) {
  const renter = useExperience() === "renter";
  const [listening, setListening] = useState(false);
  const [draftId, setDraftId] = useState(0);
  const [more, setMore] = useState(false);
  const [body, setBody] = useState("");
  const [category, setCategory] = useState(space?.kind === "topic" ? space.name : "General");
  const [anonymous, setAnonymous] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const [targets, setTargets] = useState<Target[]>([]);
  const [propertyTag, setPropertyTag] = useState<TagInput | null>(null);
  const [structured, setStructured] = useState<StructuredContribution>();
  const [publishPermission, setPublishPermission] = useState(true);
  const [intelligencePermission, setIntelligencePermission] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    repo.targets(group?.id, controller.signal).then((result) => setTargets(result.rows)).catch(() => setTargets([]));
    return () => controller.abort();
  }, [repo, group?.id]);
  const picker = useRef<HTMLInputElement>(null);
  async function submit(draft: boolean) {
    if (listening || (!body.trim() && !files.length) || busy || preparing) return;
    setPreparing(true);
    setError("");
    try {
      const images = [];
      for (const file of files) images.push(await prepare(file));
      if (
        await save({
          op: "create",
          body: body.trim(),
          category,
          anonymous,
          draft,
          propertyTag: propertyTag ?? undefined,
          structured,
          publish:publishPermission,
          intelligence:intelligencePermission,
          purpose:intelligencePermission?"property_intelligence":"community_publication",
          policyVersion:"kw808.1",
          images: images.length ? images : undefined,
        })
      ) {
        setDraftId(id => id + 1);
        setMore(false);
        setIntelligencePermission(false);
        setBody("");
        setFiles([]);
        setPropertyTag(null);
        setStructured(undefined);
      }
    } catch {
      setError("Choose up to four smaller JPEG, PNG, WebP or AVIF photos (8 MB each).");
    } finally {
      setPreparing(false);
    }
  }
  function switchRoom(next?: Group) {
    if (next?.id === group?.id || busy || preparing) return;
    if ((listening || body.trim() || files.length || propertyTag || structured) &&
        !window.confirm("Switch rooms and clear this unsaved post?")) return;
    selectGroup(next);
  }

  return (
    <>
      {renter && !space && (
        <section className="room-switch" aria-label="Group rooms">
          <div className="room-heading">
            <h2>Group rooms</h2>
            <Link href="/groups?private=1">My private groups</Link>
          </div>
          {groupError && <p role="alert">Groups unavailable. You’re in public discussions.</p>}
          {groups.length > 0 && (
            <div className="room-options">
              <button disabled={busy || preparing} aria-pressed={!group}
                onClick={() => switchRoom()}>Everyone</button>
              {groups.map((room) => (
                <button key={room.id} disabled={busy || preparing}
                  aria-pressed={room.id === group?.id} onClick={() => switchRoom(room)}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"
                    fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="5" y="10" width="14" height="11" rx="3" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
                  </svg>
                  {room.name}
                </button>
              ))}
            </div>
          )}
          {!groupError && (
            <small role="status">
              {group ? "Private · Only current members of " + group.name + " can read this room."
                : "Public · Anyone can read these discussions."}
            </small>
          )}
        </section>
      )}
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <span className="initial" data-anonymous={anonymous}>
        <Icon name="My posts" />
      </span>
      <fieldset disabled={busy || preparing}>
        <div className="post-privacy">
          <select
            aria-label="Post as"
            value={anonymous ? "anonymous" : "alias"}
            onChange={(e) => setAnonymous(e.target.value === "anonymous")}
          >
            <option value="anonymous">Anonymous</option>
            <option value="alias">{renter ? "Renter alias" : "Public alias"}</option>
          </select>
          <select
            aria-label="Audience" disabled={listening}
            value={group?.id ?? ""}
            onChange={(e) => switchRoom(groups.find((g) => g.id === e.target.value))}
          >
            <option value="">{space ? space.name + " (public)" : "Everyone"}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} (private group)
              </option>
            ))}
          </select>
        </div>
        <textarea
          aria-label="Your post" readOnly={listening}
          ref={input}
          required={!files.length}
          maxLength={600}
          placeholder="Ask a question or share a tip…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div key={draftId} hidden={!more} className="post-extras" onInvalidCapture={() => setMore(true)}>
          <label>Category
            <select
              disabled={space?.kind === "topic"}
              aria-label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <details>
            <summary>Tag a property</summary>
            <PropertyTagger targets={targets} groupId={group?.id} value={propertyTag} onChange={setPropertyTag} />
          </details>
          <details>
            <summary>Add an observation</summary>
            <StructuredContributionForm value={structured} onChange={setStructured} />
          </details>
          <button type="button" disabled={listening || (!body.trim() && !files.length)} onClick={() => submit(true)}>
            Save draft
          </button>
        </div>
        {propertyTag && <p>Property linked</p>}
        {structured && (
          <fieldset className="property-tagger">
            <legend>Processing permissions</legend>
            <label><input type="checkbox" checked={publishPermission} onChange={(event) => setPublishPermission(event.target.checked)} /> Allow eligible publication to Community</label>
            <label><input type="checkbox" checked={intelligencePermission} onChange={(event) => setIntelligencePermission(event.target.checked)} /> Allow eligible property-intelligence processing</label>
            <p className="kw-caption">Policy kw808.1. You can withdraw these permissions later. Moderation remains separate from publication.</p>
          </fieldset>
        )}
        <input
          hidden
          ref={picker}
          multiple
          type="file"
          accept={photoTypes.join(",")}
          onChange={(e) => {
            const next = [...files, ...Array.from(e.target.files ?? [])];
            e.target.value = "";
            if (next.length > maxPhotos) return setError("Choose up to four photos.");
            setError("");
            setFiles(next);
          }}
        />
        <div className="post-photos">
          {files.map((file, i) => (
            <PhotoTile
              key={i}
              file={file}
              index={i}
              remove={() => setFiles(files.filter((_, j) => i !== j))}
            />
          ))}
        </div>
        {error && <p role="alert">{error}</p>}
        {body.length >= 500 && <small className="post-remaining" role="status">{600 - body.length} characters left</small>}
        <div className="post-options">
          <button
            type="button"
            className="add-photo"
            aria-label="Add photos" disabled={files.length >= maxPhotos}
            onClick={() => picker.current?.click()}
          >
            <Icon name="Photo" />
          </button>
          <VoiceInput value={body} onChange={setBody} listening={listening} setListening={setListening} />
          <button type="button" className="more-options" aria-label={more ? "Less" : "More options"} aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? "Less" : <>More<span> options</span></>}
          </button>
          <button className="cw-pill blue" disabled={listening || (!body.trim() && !files.length)}>
            Post
          </button>
        </div>
      </fieldset>
    </form>
    </>
  );
}
