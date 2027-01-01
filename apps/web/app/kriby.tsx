"use client";

import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import type { Focus } from "./compare/comparison-insight";
import type { House } from "./flat-demo";
import "./kriby.css";

const loading = () => <p role="status">Loading Kriby…</p>;
const KribyGuide = dynamic(() => import("./kriby-guide").then(m => m.KribyGuide), { loading });
const ComparisonInsight = dynamic(
  () => import("./compare/comparison-insight").then(m => m.ProfileComparisonInsight),
  { loading },
);

// The homepage supplies the active pair from its cost preview.
export function SiteKriby() {
  const path = usePathname();
  return path === "/" ? null : <Kriby key={path} />;
}

export function Kriby({ houses, sample, enabled, breakdown }: Partial<{
  houses: House[];
  sample: boolean;
  enabled: boolean;
  breakdown: string;
}>) {
  const [guided, setGuided] = useState(!houses);
  const panel = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<Focus>("contract");
  const [weekly, setWeekly] = useState(false);

  function select(topic: Focus) {
    if (topic === "weekly" || topic === "contract") setWeekly(topic === "weekly");
    setFocus(topic);
  }

  return <div className="kriby-host">
    <button type="button" className="kriby-launch" aria-haspopup="dialog" aria-controls="kriby"
      onClick={() => { setOpen(true); panel.current?.showModal(); }}>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 28 28" fill="currentColor">
        <path d="M13 3C14 11 16 13 24 14C16 15 14 17 13 25C12 17 10 15 2 14C10 13 12 11 13 3Z" />
        <path fill="#ffda51" d="M22 0Q22 5 28 6Q22 6 22 12Q21 6 16 6Q21 5 22 0Z" />
      </svg>
      Ask Kriby
    </button>
    <dialog id="kriby" ref={panel} aria-label="Kriby comparison assistant" onClose={() => { setOpen(false); setGuided(!houses); select("contract"); }}>
      <div className="kriby-top">
        {guided || !houses ? <span>✦ Kriby</span> : <span>{sample ? "Example homes" : "Comparing"} · {houses.map(h => h.name).join(" & ")}</span>}
        <button type="button" aria-label="Close Kriby" onClick={() => panel.current?.close()}>×</button>
      </div>
      {open && (guided || !houses ? <KribyGuide close={() => panel.current?.close()} /> : <>
        <button type="button" className="kriby-start" onClick={() => setGuided(true)}>Describe my own homes →</button>
        <ComparisonInsight houses={houses} enabled={!!enabled && !sample}
          weekly={weekly} focus={focus} onSelect={select} breakdown={breakdown} />
      </>)}
    </dialog>
  </div>;
}
