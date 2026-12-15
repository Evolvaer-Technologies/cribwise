"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usableListingUrl } from "../lib/listing-url";
import { useFlatDemo } from "./flat-demo";

export function ListingEntry({ onStart, houses }: { onStart?: () => void; houses?: boolean }) {
  const router = useRouter();
  const { pendingListing } = useFlatDemo();
  const [error, setError] = useState("");
  return <form className="white cw-entry" noValidate onSubmit={event => {
    event.preventDefault();
    const field = event.currentTarget.querySelector("input")!;
    const url = usableListingUrl(field.value);
    if (!url) {
      setError("Paste a public listing link starting with https:// or http://.");
      field.focus();
      return;
    }
    setError("");
    pendingListing.current = url;
    onStart?.();
    router.push("/create");
  }}>
    <input aria-label="Public listing link" type="url" required maxLength={2000}
      aria-invalid={!!error} autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder={houses ? "https://" : "https://www.rightmove.co.uk/…"}
      onChange={() => setError("")} />
    {error && <span role="alert">{error}</span>}
    <button className={houses ? "yellow" : "blue"}>{houses ? "Compare it" : "Add listing"}</button>
  </form>;
}
