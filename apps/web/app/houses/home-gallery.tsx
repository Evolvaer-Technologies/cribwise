"use client";
import Image from "next/image";
import { useState } from "react";
import type { DirectoryEntry } from "../../lib/server/homes";

type Photo = Pick<NonNullable<DirectoryEntry["photos"]>[number], "src" | "alt" | "credit">;
const examples: Photo[] = [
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
  const items = demo ? examples : (photos ?? []);
  const [index, setIndex] = useState(0);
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
  return (
    <section
      className="pp-gallery"
      aria-label="Property gallery"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          step(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <PhotoFrame key={index} photo={photo} />
      {items.length > 1 && (
        <div>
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
      )}
    </section>
  );
}
