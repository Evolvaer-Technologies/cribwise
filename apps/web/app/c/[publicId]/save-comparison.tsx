"use client";

import { useLibrary } from "../../library";

import { useState } from "react";


export function SaveComparison({ publicId }: { publicId: string }) {
  const library = useLibrary();
  const saved = library.example.includes(publicId);
  const [error, setError] = useState("");
  async function toggle() {
    try {
      await library.toggle("example", publicId);
      setError("");
    } catch {
      setError("Couldn’t update your saved examples.");
    }
  }

  return (
    <>
      <button type="button" onClick={toggle} disabled={!library.ready || library.busy} aria-pressed={saved}>
        {saved ? library.signedIn ? "Saved ✓" : "Kept for this visit ✓" : "Save comparison"}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
