"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usableListingUrl } from "../lib/listing-url";
import { useAccount } from "./account-session";

export function ListingEntry({ onStart, houses, search }: { search?: boolean; onStart?: () => void; houses?: boolean }) {
  const router = useRouter();
  const { pendingListing } = useAccount();
  const [error, setError] = useState("");
  return <form className="white cw-entry" noValidate onSubmit={event => {
    event.preventDefault();
    const field = event.currentTarget.querySelector("input")!;
    const url = usableListingUrl(field.value);
    const term = field.value.trim();
    if (search && !url && !/[:/]/.test(term)) {
      router.push(term ? "/houses?q=" + encodeURIComponent(term) : "/houses");
      return;
    }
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
    <input aria-label={search ? "Search by city, area or home, or paste a listing link" : "Public listing link"} type={search ? "search" : "url"} required={!search} maxLength={2000}
      aria-invalid={!!error} autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder={search ? "City, area or listing link" : houses ? "https://" : "https://www.rightmove.co.uk/…"}
      onChange={() => setError("")} />
    {error && <span role="alert">{error}</span>}
    {search ? <button className="hero-submit" aria-label="Search homes or import listing">
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" />
      </svg>
    </button> : <button className={houses ? "yellow" : "blue"}>{houses ? "Compare it" : "Add listing"}</button>}
  </form>;
}
