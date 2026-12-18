"use client";

import { useState } from "react";
import { SaveComparison } from "./save-comparison";

export function ShareComparison({ title, publicId }: { title: string; publicId: string }) {
  const [message, setMessage] = useState("");

  function exampleUrl() {
    return new URL("/c/" + encodeURIComponent(publicId), window.location.origin).href;
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(exampleUrl());
      setMessage("Link copied");
    } catch {
      setMessage("Copy was unavailable. Use your browser’s address bar.");
    }
  }

  async function share() {
    if (typeof navigator.share !== "function") {
      await copyLink();
      return;
    }
    try {
      await navigator.share({ title: `${title} | Kribwise`, url: exampleUrl() });
      setMessage("");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("Sharing was unavailable. You can copy the link instead.");
    }
  }

  return (
    <div className="share-actions">
      <SaveComparison publicId={publicId} />
      <button type="button" onClick={copyLink}>Copy link</button>
      <button type="button" onClick={share}>Share</button>
      <span role="status" aria-live="polite">{message}</span>
    </div>
  );
}
