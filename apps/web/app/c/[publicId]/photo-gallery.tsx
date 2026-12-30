"use client";

import { useRef, useState, type TouchEvent } from "react";

type Photo = { url: string; alt: string; caption?: string };

export function PhotoGallery({ photos }: { photos: Photo[] }) {
  const [selected, setSelected] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  if (photos.length === 0) {
    return <div className="option-media"><div className="media-placeholder"><span aria-hidden="true">⌂</span><strong>No approved photo yet</strong><small>Check the listing source when available</small></div></div>;
  }

  const current = selected < photos.length ? selected : 0;
  const photo = photos[current];
  function move(delta: number) {
    setSelected((current + delta + photos.length) % photos.length);
  }
  const gestures = {
    onPointerDown() { swiped.current = false; },
    onTouchStart(event: TouchEvent) {
      swiped.current = false;
      const touch = event.touches[0];
      start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event: TouchEvent) {
      const origin = start.current;
      start.current = null;
      const touch = event.changedTouches[0];
      if (!origin || !touch || photos.length < 2) return;
      const dx = touch.clientX - origin.x;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(touch.clientY - origin.y)) {
        swiped.current = true;
        move(dx < 0 ? 1 : -1);
      }
    },
  };
  const thumbnails = photos.length > 1 && (
    <div className="gallery-thumbnails" role="group" aria-label="Choose a photo">
      {photos.map((item, index) => (
        <button type="button" key={item.url} aria-label={`Show photo ${index + 1}: ${item.caption ?? item.alt}`}
          aria-pressed={index === current} onClick={() => setSelected(index)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
        </button>
      ))}
    </div>
  );
  return (
    <div className="gallery">
      <figure className="option-media">
        <button type="button" className="gallery-open" {...gestures}
          aria-label={`Open larger view of ${photo.caption ?? photo.alt}`}
          onClick={event => {
            if (!swiped.current || event.detail === 0) dialog.current?.showModal();
            swiped.current = false;
          }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt={photo.alt} referrerPolicy="no-referrer" />
        </button>
        <figcaption>{current + 1} / {photos.length}</figcaption>
      </figure>
      {thumbnails}
      <dialog className="gallery-dialog" ref={dialog} aria-label="Photo gallery" onKeyDown={(event) => {
        if (event.key === "ArrowRight") move(1);
        if (event.key === "ArrowLeft") move(-1);
      }}>
        <div className="gallery-dialog-header">
          <span aria-live="polite">{current + 1} of {photos.length} · {photo.caption ?? "Accommodation photo"}</span>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close photo gallery">Close</button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img {...gestures} src={photo.url} alt={photo.alt} referrerPolicy="no-referrer" />
        {thumbnails}
        {photos.length > 1 && (
          <div className="gallery-dialog-controls">
            <button type="button" onClick={() => move(-1)}>Previous photo</button>
            <button type="button" onClick={() => move(1)}>Next photo</button>
          </div>
        )}
      </dialog>
    </div>
  );
}
