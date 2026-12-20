"use client";
import Image from "next/image";
import { useState, useRef, useEffect } from "react";

const paths = {
  Photo: "M3 4h18v16H3ZM3 17l6-6 4 4 3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  Latest: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  Popular: "M3 18 10 11l4 4 7-9m-7 0h7v7",
  Unanswered: "M21 11a9 9 0 0 1-12 9l-6 1 1-5a9 9 0 1 1 17-5Z",
  "My posts": "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0Z",
  Saved: "M5 3h14v18l-7-5-7 5Z",
  Like: "M12 21 3 12C-2 5 7 0 12 6c5-6 14-1 9 6Z",
  Search: "M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0Zm-2 5 6 6",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export const photoTypes = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const maxPhotos = 4;

export function PhotoTile({ file, index, remove }: { file: File; index: number; remove?: () => void }) {
  const [url, setUrl] = useState("");
  const viewer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  const label = "Photo " + (index + 1);
  if (!url) return null;
  return (
    <div className="photo-tile">
      <button
        type="button"
        aria-label={`View photo ${index + 1}`}
        onClick={() => viewer.current?.showModal()}
      >
        <Image unoptimized src={url} width={600} height={400} alt={label} />
      </button>
      {remove && (
        <button
          type="button"
          className="photo-close"
          aria-label={`Remove photo ${index + 1}`}
          onClick={remove}
        >
          ×
        </button>
      )}
      <dialog ref={viewer} className="photo-viewer" aria-label={label}>
        <button
          type="button"
          className="photo-close"
          aria-label="Close photo"
          onClick={() => viewer.current?.close()}
        >
          ×
        </button>
        <Image unoptimized src={url} width={1200} height={900} alt={label} />
      </dialog>
    </div>
  );
}
