"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import type { DirectoryEntry } from "../../lib/server/homes";

type Photo = Pick<NonNullable<DirectoryEntry["photos"]>[number], "src" | "alt" | "credit">;
export const examplePhotos: Photo[] = [
  { src: "/demo/bedroom.png", alt: "Illustrative bedroom", credit: "Kribwise · Illustrative image" },
  { src: "/demo/kitchen.png", alt: "Illustrative kitchen", credit: "Kribwise · Illustrative image" },
  {
    src: "/demo/ensuite-v2.png",
    alt: "Illustrative en-suite bathroom",
    credit: "Kribwise · Illustrative image",
  },
];
function PhotoFrame({ photo }: { photo: Photo }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  return (
    <figure>
      <div className="pp-frame">
        {state !== "ready" && (
          <p role="status">{state === "loading" ? "Loading photo…" : "Photo unavailable"}</p>
        )}
        {state !== "error" && (
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            unoptimized
            loading="eager"
            style={{ objectFit: "cover", opacity: state === "ready" ? 1 : 0 }}
            onLoad={() => setState("ready")}
            onError={() => setState("error")}
          />
        )}
      </div>
      <figcaption>{photo.credit}</figcaption>
    </figure>
  );
}
export function HomeGallery({ demo, photos }: { demo: boolean; photos?: DirectoryEntry["photos"] }) {
  const items = demo ? examplePhotos : (photos ?? []);
  const [index, setIndex] = useState(0);
  const viewer = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const photo = items[index];
  if (!photo)
    return (
      <section aria-label="Property gallery" className="kw-panel pp-empty-photo">
        Photos unavailable
      </section>
    );
  function step(n: number) {
    setIndex((current) => (current + n + items.length) % items.length);
  }
  const controls = items.length > 1 && (
    <div className="pp-photo-controls">
      <button aria-label="Previous photo" onClick={() => step(-1)}>
        ←
      </button>
      <span aria-live="polite" aria-atomic="true">
        {index + 1} / {items.length}
        <span className="pp-sr"> · {photo.alt}</span>
      </span>
      <button aria-label="Next photo" onClick={() => step(1)}>
        →
      </button>
    </div>
  );
  return (
    <section
      className="pp-gallery"
      aria-label="Property gallery"
      onTouchStart={event => {
        const touch = event.touches[0];
        start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { start.current = null; }}
      onTouchEnd={event => {
        const from = start.current;
        start.current = null;
        if (!from || items.length < 2) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - from.x;
        const dy = touch.clientY - from.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          step(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <PhotoFrame key={index} photo={photo} />
      <button type="button" className="pp-expand" aria-haspopup="dialog" onClick={() => {
        setExpanded(true);
        viewer.current?.showModal();
      }}>View larger</button>
      {controls}
      <dialog ref={viewer} className="pp-viewer" aria-label="Enlarged property photos"
        onClose={() => setExpanded(false)}>
        <button type="button" className="pp-close" onClick={() => viewer.current?.close()}>Close</button>
        {expanded && <PhotoFrame key={index} photo={photo} />}
        {expanded && controls}
        {expanded && items.length > 1 && (
          <div className="pp-thumbs">
            {items.map((item, i) => (
              <button key={item.src + i} type="button" aria-label={`Show photo ${i + 1} · ${item.alt} · ${item.credit}`}
                aria-pressed={index === i} onClick={() => setIndex(i)}>
                <Image src={item.src} alt="" unoptimized fill />
              </button>
            ))}
          </div>
        )}
      </dialog>
    </section>
  );
}
