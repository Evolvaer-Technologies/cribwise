"use client";

import { useId, useRef, type ReactNode } from "react";
import "./drawer.css";

export type DrawerProps = { trigger: string; title: string; children: ReactNode };

export function Drawer({ trigger, title, children }: DrawerProps) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className="kw-action" ref={opener} aria-haspopup="dialog"
      aria-controls={id} onClick={() => dialog.current?.showModal()}>{trigger}</button>
    <dialog id={id} ref={dialog} aria-labelledby={id + "-title"} className="kw-panel kw-drawer"
      onClose={() => opener.current?.focus()}>
      <div className="kw-stack">
        <button type="button" className="kw-action" onClick={() => dialog.current?.close()}>Close</button>
        <h2 id={id + "-title"} className="kw-heading">{title}</h2>
        {children}
      </div>
    </dialog>
  </>;
}
