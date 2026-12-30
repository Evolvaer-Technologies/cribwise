"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { SaveComparison } from "./save-comparison";

export function ShareComparison({ title, publicId, homes }: {
  title: string; publicId: string; homes: { name: string; photo?: string }[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState("");
  const [nativeShare, setNativeShare] = useState(false);
  const [message, setMessage] = useState("");

  function exampleUrl() {
    return new URL("/c/" + encodeURIComponent(publicId), window.location.origin).href;
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(exampleUrl());
      setMessage("Link copied");
    } catch {
      if (!dialog.current?.open) openSheet();
      setMessage("Copy unavailable. Select the link below to copy it manually.");
    }
  }

  function openSheet() {
    setMessage("");
    setUrl(exampleUrl());
    setNativeShare(typeof navigator.share === "function");
    dialog.current?.showModal();
  }

  async function share() {
    setMessage("");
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
    <>
    <div className="share-actions">
      <SaveComparison publicId={publicId} />
      <button type="button" onClick={copyLink}>Copy link</button>
      <button type="button" onClick={openSheet}>Share</button>
      <span role="status">{!url && message}</span>
    </div>
    <dialog className="sample-share" ref={dialog} aria-labelledby="share-title"
      onClose={() => { setUrl(""); setMessage(""); }}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div>
        <header>
          <h2 id="share-title">Share example</h2>
          <button type="button" aria-label="Close share sheet" onClick={() => dialog.current?.close()}>×</button>
        </header>
        <strong>{title}</strong>
        <div className="share-pair">
          {homes.map(({ name, photo }, index) => <div key={index}>
            {photo && <Image src={photo} width={230} height={145} sizes="220px" alt="" />}
            {name}
          </div>)}
        </div>
        <p>Anyone with the link can see this fictional comparison. Your vote, comment and saved homes stay private.</p>
        <div className="share-actions">
          <button type="button" onClick={copyLink}>Copy link</button>
          {nativeShare && <button type="button" onClick={share}>Share via device…</button>}
        </div>
        <div role="status">{message}</div>
        <input aria-label="Public example link" readOnly value={url} onFocus={event => event.currentTarget.select()} />
      </div>
    </dialog>
    </>
  );
}
