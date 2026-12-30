import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "./site-frame";
import "./landing.css";
import "./legal.css";

export const operator = "Evolvaer team";
const email = "info@evolvaer.com";

export function Contact() {
  return <a href={`mailto:${email}`}>{email}</a>;
}

export function LegalPage({ privacy = false, summary, sections }: {
  privacy?: boolean;
  summary: string;
  sections: [string, string, ReactNode][];
}) {
  const contents = <ol>
    {sections.map(([id, label], index) => <li key={id}>
      <a href={"#" + id}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{label}</a>
    </li>)}
  </ol>;
  return <div className="landing cw-home cw-legal">
    <header className="cw-wrap legal-intro">
      <div>
        <p className="cw-kicker">Kribwise · Updated 16 December 2026</p>
        <h1>{privacy ? "Privacy policy" : "Terms of service"}</h1>
        <p>{summary}</p>
      </div>
      <svg viewBox="0 0 200 160" aria-hidden="true" fill="none">
        <circle cx="106" cy="80" r="75" fill="#7589ff"/>
        <rect x="43" y="25" width="101" height="124" rx="12" fill="#ff79a8" transform="rotate(-10 43 25)"/>
        <rect x="53" y="15" width="100" height="127" rx="12" fill="white"/>
        <path d="M73 39h34M73 61h60M73 78h60M73 95h29" stroke="#12121b" strokeWidth="7" strokeLinecap="round"/>
        {privacy ? <>
          <path d="M125 104V87a18 18 0 0 1 36 0v17" stroke="#12121b" strokeWidth="9"/>
          <rect x="109" y="96" width="68" height="51" rx="10" fill="#ffda51"/>
          <path d="M143 117v10" stroke="#12121b" strokeWidth="9" strokeLinecap="round"/>
        </> : <>
          <circle cx="143" cy="112" r="35" fill="#ffda51"/>
          <path d="m127 112 11 11 21-22" stroke="#12121b" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
        </>}
      </svg>
    </header>
    <div className="cw-wrap legal-grid">
      <nav aria-label="On this page" id="contents" tabIndex={-1}>
        <strong>On this page</strong>
        {contents}
        <details>
          <summary>On this page · {sections.length} sections</summary>
          {contents}
        </details>
        <Link className="legal-switch" href={privacy ? "/terms" : "/privacy"}>
          {privacy ? "Terms of service" : "Privacy policy"} →
        </Link>
      </nav>
      <article>
        {sections.map(([id, label, content], index) => <section key={id} aria-labelledby={id}>
          <h2 id={id} tabIndex={-1}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{label}</h2>
          {content}
          <a className="legal-back" href="#contents">Back to contents ↑</a>
        </section>)}
      </article>
    </div>
    <SiteFooter />
  </div>;
}
